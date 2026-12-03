/**
 * The extension's brain, running in the service worker: generates suggestions, learns from what
 * the user sends, and keeps the style profile up to date.
 */
import { LIMITS } from '../shared/constants.ts';
import { applyEdit, diffEdit, examplesFromMessages, makeExample, mergeExamples } from '../shared/learning.ts';
import { BusError } from '../shared/messages.ts';
import { parseReplies, parseStyleGuide } from '../shared/parse.ts';
import { buildReplyPrompt, buildStyleAnalysisPrompt, formatGuide, pendingMessages, REPLY_SCHEMA, STYLE_SCHEMA } from '../shared/prompt.ts';
import { sampleForAnalysis, selectExamples } from '../shared/retrieval.ts';
import { computeStyleStats, describeStats, styleStrength } from '../shared/style.ts';
import { hash } from '../shared/text.ts';
import type {
  AppState,
  ChatSnapshot,
  ContactProfile,
  Example,
  Settings,
  SuggestionResult,
  Tone,
} from '../shared/types.ts';
import { chat, type ChatRequest, type ChatResponse } from './groq.ts';
import * as store from './store.ts';

const VERSION = chrome.runtime.getManifest().version;

export async function getState(): Promise<AppState> {
  const [settings, key, profile, editPrefs, corpus, contacts, usage] = await Promise.all([
    store.getSettings(),
    store.getKeyHint(),
    store.getProfile(),
    store.getEditPrefs(),
    store.getCorpus(),
    store.getContacts(),
    store.getUsage(),
  ]);
  const self = profile.self;
  const hasSelf = self.language !== 'auto' || self.vibes.length > 0 || self.notes.trim().length > 0;
  return {
    version: VERSION,
    hasKey: key.has,
    keyHint: key.hint,
    settings,
    profile,
    editPrefs,
    corpusSize: corpus.length,
    contactsCount: Object.keys(contacts).length,
    usage,
    styleStrength: styleStrength(corpus.length, profile.guide.trim().length > 0, editPrefs.edits + editPrefs.acceptedAsIs, hasSelf),
  };
}

async function requireKey(): Promise<string> {
  const key = await store.getApiKey();
  if (!key) throw new BusError({ code: 'NO_KEY', message: 'Add your free Groq API key to start getting replies.' });
  return key;
}

/** Runs a chat request on the chosen model, falling back to the backup model if Groq retired it. */
async function chatWithFallback(key: string, settings: Settings, req: Omit<ChatRequest, 'model'>): Promise<ChatResponse> {
  const models = [...new Set([settings.model, settings.fallbackModel].filter(Boolean))];
  let lastError: unknown = null;
  for (const model of models) {
    try {
      const res = await chat(key, { ...req, model });
      if (model !== settings.model) {
        // Remember the working model so the next request does not fail first.
        await store.updateSettings({ model });
      }
      return res;
    } catch (err) {
      lastError = err;
      if (err instanceof BusError && err.code === 'MODEL') continue;
      throw err;
    }
  }
  throw lastError instanceof BusError
    ? new BusError({ code: 'MODEL', message: `${lastError.message} Pick another model in settings.` })
    : new BusError({ code: 'MODEL', message: 'No available model. Pick one in settings.' });
}

// ---------------------------------------------------------------------------------------------
// Contacts

async function touchContact(snapshot: Pick<ChatSnapshot, 'chatKey' | 'chatName' | 'isGroup'>): Promise<ContactProfile> {
  return store.withLock(async () => {
    const contacts = await store.getContacts();
    const existing = contacts[snapshot.chatKey];
    const next: ContactProfile = {
      chatKey: snapshot.chatKey,
      name: snapshot.chatName || existing?.name || 'Chat',
      isGroup: snapshot.isGroup,
      relationship: existing?.relationship ?? '',
      tone: existing?.tone ?? 'default',
      notes: existing?.notes ?? '',
      excluded: existing?.excluded ?? false,
      lastSeen: Date.now(),
    };
    // Only write when something visible changed (avoids a storage write per chat switch).
    if (!existing || existing.name !== next.name || Date.now() - existing.lastSeen > 60 * 60 * 1000) {
      contacts[snapshot.chatKey] = next;
      await store.saveContacts(contacts);
    }
    return next;
  });
}

export async function updateContact(chatKey: string, name: string, isGroup: boolean, patch: Partial<ContactProfile>): Promise<ContactProfile> {
  return store.withLock(async () => {
    const contacts = await store.getContacts();
    const base: ContactProfile = contacts[chatKey] ?? {
      chatKey,
      name,
      isGroup,
      relationship: '',
      tone: 'default',
      notes: '',
      excluded: false,
      lastSeen: Date.now(),
    };
    const next: ContactProfile = {
      ...base,
      ...patch,
      chatKey,
      relationship: String(patch.relationship ?? base.relationship).slice(0, 80),
      notes: String(patch.notes ?? base.notes).slice(0, 400),
    };
    contacts[chatKey] = next;
    await store.saveContacts(contacts);
    return next;
  });
}

export async function deleteContact(chatKey: string): Promise<void> {
  await store.withLock(async () => {
    const contacts = await store.getContacts();
    await store.saveContacts(Object.fromEntries(Object.entries(contacts).filter(([k]) => k !== chatKey)));
    const corpus = await store.getCorpus();
    await store.saveCorpus(corpus.filter((e) => e.chatKey !== chatKey));
  });
  await refreshStats();
}

export async function listContacts(): Promise<(ContactProfile & { samples: number })[]> {
  const [contacts, corpus] = await Promise.all([store.getContacts(), store.getCorpus()]);
  const counts = new Map<string, number>();
  for (const e of corpus) counts.set(e.chatKey, (counts.get(e.chatKey) ?? 0) + 1);
  return Object.values(contacts)
    .map((c) => ({ ...c, samples: counts.get(c.chatKey) ?? 0 }))
    .sort((a, b) => b.lastSeen - a.lastSeen);
}

// ---------------------------------------------------------------------------------------------
// Suggestions

interface CacheEntry {
  at: number;
  result: SuggestionResult;
}

async function cacheGet(key: string): Promise<SuggestionResult | null> {
  const got = await chrome.storage.session.get('cache');
  const cache = (got.cache ?? {}) as Record<string, CacheEntry>;
  const hit = cache[key];
  if (!hit || Date.now() - hit.at > LIMITS.cacheMs) return null;
  return hit.result;
}

async function cacheSet(key: string, result: SuggestionResult): Promise<void> {
  const got = await chrome.storage.session.get('cache');
  const cache = (got.cache ?? {}) as Record<string, CacheEntry>;
  cache[key] = { at: Date.now(), result };
  const entries = Object.entries(cache)
    .filter(([, v]) => Date.now() - v.at <= LIMITS.cacheMs)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 30);
  await chrome.storage.session.set({ cache: Object.fromEntries(entries) });
}

function validSnapshot(s: ChatSnapshot): ChatSnapshot {
  if (!s || typeof s.chatKey !== 'string' || !Array.isArray(s.messages)) {
    throw new BusError({ code: 'INVALID', message: 'Could not read this chat.' });
  }
  return {
    chatKey: s.chatKey.slice(0, 64),
    nameKey: String(s.nameKey ?? '').slice(0, 64),
    chatName: String(s.chatName ?? '').slice(0, 120),
    isGroup: Boolean(s.isGroup),
    messages: s.messages
      .filter((m) => m && typeof m.text === 'string')
      .slice(-60)
      .map((m) => ({
        id: String(m.id ?? '').slice(0, 200),
        fromMe: Boolean(m.fromMe),
        text: m.text.slice(0, 2000),
        ...(m.sender ? { sender: String(m.sender).slice(0, 60) } : {}),
        ...(m.time ? { time: String(m.time).slice(0, 24) } : {}),
      })),
  };
}

export async function suggest(raw: ChatSnapshot, tone: Tone, guidance: string, force: boolean): Promise<SuggestionResult> {
  const snapshot = validSnapshot(raw);
  const settings = await store.getSettings();
  if (!settings.enabled) throw new BusError({ code: 'DISABLED', message: 'Reply suggestions are turned off.' });
  const key = await requireKey();
  const contact = await touchContact(snapshot);
  if (contact.excluded) throw new BusError({ code: 'EXCLUDED', message: 'Replies are paused for this chat.' });

  const recent = snapshot.messages.slice(-6).map((m) => `${m.fromMe ? 1 : 0}${m.id}${m.text}`);
  const cacheKey = hash(JSON.stringify([snapshot.chatKey, recent, tone, guidance.trim(), settings.model, settings.language, settings.replyLength]));
  if (!force) {
    const hit = await cacheGet(cacheKey);
    if (hit) return { ...hit, cached: true, latencyMs: 0 };
  }

  const [profile, editPrefs, corpus] = await Promise.all([store.getProfile(), store.getEditPrefs(), store.getCorpus()]);
  const pending = pendingMessages(snapshot.messages);
  const incoming = (pending.length > 0 ? pending : snapshot.messages.slice(-1)).map((m) => m.text).join('\n');
  const examples = selectExamples(corpus, {
    chatKeys: [snapshot.chatKey, snapshot.nameKey].filter(Boolean),
    incoming,
    limit: LIMITS.fewShot,
    maxChars: 2600,
  });

  const prompt = buildReplyPrompt({
    snapshot,
    tone,
    guidance,
    language: settings.language,
    replyLength: settings.replyLength,
    contextMessages: settings.contextMessages,
    maskPII: settings.maskPII,
    profile,
    editPrefs,
    contact,
    examples,
  });

  const requestId = crypto.randomUUID();
  const started = performance.now();
  let tokens = 0;
  let parsed = null;
  let model = settings.model;
  let rateLimit;
  // A second attempt at a lower temperature if the first answer could not be parsed.
  for (const temperature of [settings.temperature, Math.min(0.5, settings.temperature)]) {
    const res = await chatWithFallback(key, settings, {
      messages: prompt.messages,
      temperature,
      maxTokens: 1100,
      schema: REPLY_SCHEMA,
    });
    tokens += res.totalTokens;
    model = res.model;
    rateLimit = res.rateLimit;
    parsed = parseReplies(res.content, requestId);
    if (parsed) break;
  }
  await store.recordUsage({ requests: 1, tokens, ...(rateLimit ? { rateLimit } : {}) });
  if (!parsed) throw new BusError({ code: 'BAD_OUTPUT', message: 'The model gave an unusable answer. Try again or pick another model.' });

  const result: SuggestionResult = {
    requestId,
    understanding: parsed.understanding,
    suggestions: parsed.suggestions,
    model,
    latencyMs: Math.round(performance.now() - started),
    cached: false,
  };
  await cacheSet(cacheKey, result);
  return result;
}

// ---------------------------------------------------------------------------------------------
// Learning

/** Recomputes the measured style statistics from the user's own messages. */
export async function refreshStats(): Promise<void> {
  await store.withLock(async () => {
    const [corpus, profile] = await Promise.all([store.getCorpus(), store.getProfile()]);
    await store.saveProfile({ ...profile, stats: computeStyleStats(corpus.map((e) => e.reply)) });
  });
}

async function addExamples(examples: Example[]): Promise<{ added: number; corpusSize: number }> {
  const result = await store.withLock(async () => {
    const corpus = await store.getCorpus();
    const merged = mergeExamples(corpus, examples);
    if (merged.added > 0 || examples.length > 0) await store.saveCorpus(merged.corpus);
    return { added: merged.added, corpusSize: merged.corpus.length };
  });
  if (result.added > 0) {
    await refreshStats();
    void maybeAutoRefresh();
  }
  return result;
}

export async function ingest(raw: ChatSnapshot): Promise<{ added: number; corpusSize: number }> {
  const snapshot = validSnapshot(raw);
  const settings = await store.getSettings();
  const contact = await touchContact(snapshot);
  if (!settings.learnFromChats || !settings.learningConsent || contact.excluded) {
    return { added: 0, corpusSize: (await store.getCorpus()).length };
  }
  return addExamples(examplesFromMessages(snapshot.messages, snapshot.chatKey, 'chat'));
}

export async function importExamples(examples: Example[], contact: { chatKey: string; name: string } | null): Promise<{ added: number; corpusSize: number }> {
  const clean = examples
    .filter((e) => e && typeof e.reply === 'string' && typeof e.id === 'string')
    .slice(0, 20000)
    .map((e) => makeExample(String(e.chatKey), String(e.context ?? ''), e.reply, 'import', `id:${e.id}`, Number(e.ts) || Date.now()));
  if (contact) await updateContact(contact.chatKey, contact.name, false, {});
  return addExamples(clean);
}

export async function recordInserted(): Promise<void> {
  await store.recordUsage({ insertions: 1 });
}

export async function recordSent(
  chatKey: string,
  text: string,
  context: string,
  inserted: string | null,
  messageId: string,
): Promise<'accepted' | 'edited' | 'sent' | 'ignored'> {
  const settings = await store.getSettings();
  const contacts = await store.getContacts();
  if (!settings.learningConsent || contacts[chatKey]?.excluded || !text.trim()) return 'ignored';
  const seed = messageId ? `msg:${messageId}` : `sent:${text}:${Math.floor(Date.now() / 60000)}`;

  if (inserted && settings.learnFromEdits) {
    const diff = diffEdit(inserted, text);
    if (diff.kind !== 'unrelated') {
      await store.withLock(async () => {
        await store.saveEditPrefs(applyEdit(await store.getEditPrefs(), diff));
      });
      const source = diff.kind === 'identical' ? 'accepted' : 'edited';
      await addExamples([makeExample(chatKey, context, text, source, seed)]);
      return source;
    }
  }
  if (settings.learnFromSent) {
    await addExamples([makeExample(chatKey, context, text, 'sent', seed)]);
    return 'sent';
  }
  return 'ignored';
}

// ---------------------------------------------------------------------------------------------
// Style analysis

let analysing: Promise<AppState> | null = null;

export function analyzeStyle(): Promise<AppState> {
  analysing ??= (async () => {
    try {
      const key = await requireKey();
      const [settings, corpus] = await Promise.all([store.getSettings(), store.getCorpus()]);
      if (corpus.length < 15) {
        throw new BusError({
          code: 'INVALID',
          message: `I need at least 15 of your messages to analyse your style (I have ${corpus.length}). Open a few chats or import a chat export first.`,
        });
      }
      const stats = computeStyleStats(corpus.map((e) => e.reply));
      const samples = sampleForAnalysis(corpus, LIMITS.analysisSamples, Math.round(LIMITS.analysisTokens * 3.5) - 2500);
      const messages = buildStyleAnalysisPrompt(samples, stats ? describeStats(stats) : [], settings.maskPII);
      const res = await chatWithFallback(key, settings, { messages, temperature: 0.4, maxTokens: 1500, schema: STYLE_SCHEMA });
      await store.recordUsage({ requests: 1, tokens: res.totalTokens, rateLimit: res.rateLimit });
      const parts = parseStyleGuide(res.content);
      if (!parts) throw new BusError({ code: 'BAD_OUTPUT', message: 'The style analysis came back empty. Try again.' });
      await store.withLock(async () => {
        const profile = await store.getProfile();
        await store.saveProfile({
          ...profile,
          stats,
          guide: formatGuide(parts),
          guideSource: 'ai',
          analyzedAt: Date.now(),
          analyzedCorpusSize: corpus.length,
        });
      });
      return await getState();
    } finally {
      analysing = null;
    }
  })();
  return analysing;
}

/** Refreshes the AI style guide in the background as the corpus grows (at most once a day). */
async function maybeAutoRefresh(): Promise<void> {
  try {
    const [settings, profile, corpus, key] = await Promise.all([
      store.getSettings(),
      store.getProfile(),
      store.getCorpus(),
      store.getKeyHint(),
    ]);
    if (!settings.autoRefreshStyle || !key.has || profile.guideSource === 'user' || analysing) return;
    const first = profile.guideSource === 'none' && corpus.length >= 40;
    const grown =
      corpus.length - profile.analyzedCorpusSize >= LIMITS.refreshGrowth && Date.now() - profile.analyzedAt >= LIMITS.refreshIntervalMs;
    if (first || grown) await analyzeStyle();
  } catch {
    // Background refresh is best effort (rate limits, offline); the user can refresh manually.
  }
}

export async function updateStyle(guide: string | undefined, self: AppState['profile']['self'] | undefined): Promise<AppState> {
  await store.withLock(async () => {
    const profile = await store.getProfile();
    const next = { ...profile };
    if (guide !== undefined) {
      next.guide = guide.slice(0, 4000);
      next.guideSource = guide.trim() ? 'user' : 'none';
    }
    if (self !== undefined) {
      next.self = {
        language: self.language,
        emoji: self.emoji,
        length: self.length,
        vibes: self.vibes.slice(0, 8).map((v) => String(v).slice(0, 24)),
        notes: String(self.notes ?? '').slice(0, 400),
      };
    }
    await store.saveProfile(next);
  });
  return getState();
}

export async function listExamples(query: string, offset: number, limit: number): Promise<{ total: number; items: Example[] }> {
  const corpus = await store.getCorpus();
  const q = query.trim().toLowerCase();
  const filtered = (q ? corpus.filter((e) => e.reply.toLowerCase().includes(q) || e.context.toLowerCase().includes(q)) : corpus)
    .slice()
    .sort((a, b) => b.ts - a.ts);
  return { total: filtered.length, items: filtered.slice(offset, offset + Math.min(100, limit)) };
}

export async function deleteExamples(ids: string[]): Promise<{ corpusSize: number }> {
  const remove = new Set(ids);
  const size = await store.withLock(async () => {
    const corpus = (await store.getCorpus()).filter((e) => !remove.has(e.id));
    await store.saveCorpus(corpus);
    return corpus.length;
  });
  await refreshStats();
  return { corpusSize: size };
}
