/**
 * The extension's brain, running in the service worker: generates suggestions, learns from what
 * the user sends, and keeps the style profile up to date.
 */
import { LIMITS, OVERFLOW_ORDER } from '../shared/constants.ts';
import { applyEdit, diffEdit, examplesFromMessages, makeExample, mergeExamples } from '../shared/learning.ts';
import { BusError } from '../shared/messages.ts';
import { parseReplies, parseStyleGuide, parseSummary } from '../shared/parse.ts';
import { buildStyleAnalysisPrompt, buildSummaryPrompt, formatGuide, forReader, replyTargets, STYLE_SCHEMA, summaryForReader, SUMMARY_SCHEMA } from '../shared/prompt.ts';
import { replyRequest } from '../shared/reply-request.ts';
import { sampleForAnalysis } from '../shared/retrieval.ts';
import { computeStyleStats, describeStats, styleStrength } from '../shared/style.ts';
import { estimateTokens, hash, settleSelfGender } from '../shared/text.ts';
import type {
  AppState,
  ChatSnapshot,
  ChatSummary,
  ContactProfile,
  Example,
  ReplyTarget,
  Settings,
  SuggestionResult,
  Tone,
} from '../shared/types.ts';
import { chat, type ChatRequest, type ChatResponse } from './groq.ts';
import { block, planModels, recordHeaders, type ModelQuota, type QuotaMap } from './quota.ts';
import * as store from './store.ts';

const VERSION = chrome.runtime.getManifest().version;

/** Typical answer size for 3 replies (measured: ~150–300 tokens including short reasoning). */
const EXPECTED_REPLY_TOKENS = 350;

/** When the user last asked for replies; background style analysis waits for a quiet moment. */
let lastSuggestAt = 0;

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
  const hasSelf = self.language !== 'auto' || self.gender !== 'auto' || self.vibes.length > 0 || self.notes.trim().length > 0;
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

// ---------------------------------------------------------------------------------------------
// Model routing on the free tier

/**
 * Models a request may use, in order. Groq's free limits are per model, so when one model's minute
 * is used up the request goes to the next instead of failing. Replies: the user's model, then the
 * free models best at Indian chats, then the user's backup. Style analysis starts from the backup
 * and uses the user's model last, so it never eats the quota their replies come from.
 */
export function modelOrder(settings: Pick<Settings, 'model' | 'fallbackModel'>, purpose: 'reply' | 'analysis'): string[] {
  const order =
    purpose === 'reply'
      ? [settings.model, ...OVERFLOW_ORDER, settings.fallbackModel]
      : [settings.fallbackModel, ...OVERFLOW_ORDER.filter((m) => m !== settings.model), settings.model];
  return [...new Set(order.filter(Boolean))];
}

async function getQuotas(): Promise<QuotaMap> {
  const got = await chrome.storage.session.get('quota');
  return (got.quota ?? {}) as QuotaMap;
}

async function saveQuota(model: string, q: ModelQuota): Promise<void> {
  const quotas = await getQuotas();
  quotas[model] = q;
  await chrome.storage.session.set({ quota: quotas });
}

const MODEL_GONE_SECONDS = 6 * 60 * 60;

function limitError(waitMs: number, daily: boolean): BusError {
  return new BusError({
    code: 'RATE_LIMIT',
    message: daily
      ? "You've used today's free Groq limit on every model. It resets within a day."
      : 'Groq’s free per-minute limit is cooling down.',
    retryAfter: Math.max(1, Math.ceil(waitMs / 1000)),
    ...(daily ? { daily } : {}),
  });
}

/**
 * Runs a chat request on the first model with room for it. `need` is the expected size in tokens
 * (prompt plus answer), compared with what Groq said was left on each model's per-minute budget.
 */
async function routedChat(
  key: string,
  settings: Settings,
  req: Omit<ChatRequest, 'model'>,
  need: number,
  purpose: 'reply' | 'analysis',
): Promise<ChatResponse> {
  const order = modelOrder(settings, purpose);
  const quotas = await getQuotas();
  const plan = planModels(order, quotas, need, Date.now());
  if (plan.ready.length === 0) throw limitError(plan.waitMs, plan.daily);

  let lastError: BusError | null = null;
  let chosenGone = false;
  for (const model of plan.ready) {
    try {
      const res = await chat(key, { ...req, model });
      await saveQuota(model, recordHeaders(quotas[model], res.rateLimit));
      if (chosenGone && purpose === 'reply') {
        // Groq retired the user's model: remember a working one so the next request does not fail first.
        await store.updateSettings({ model });
      }
      return res;
    } catch (err) {
      if (!(err instanceof BusError)) throw err;
      if (err.code === 'RATE_LIMIT') {
        quotas[model] = block(quotas[model], err.retryAfter ?? 20, err.daily, Date.now());
        await saveQuota(model, quotas[model]);
        lastError = err;
        continue;
      }
      if (err.code === 'MODEL') {
        quotas[model] = block(quotas[model], MODEL_GONE_SECONDS, false, Date.now());
        await saveQuota(model, quotas[model]);
        if (model === settings.model) chosenGone = true;
        lastError = err;
        continue;
      }
      throw err;
    }
  }
  if (lastError?.code === 'RATE_LIMIT') {
    const again = planModels(order, quotas, need, Date.now());
    throw limitError(again.waitMs, again.daily);
  }
  throw new BusError({ code: 'MODEL', message: `${lastError?.message ?? 'No available model.'} Pick another model in settings.` });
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

function validTarget(t: ReplyTarget | undefined): ReplyTarget | null {
  if (!t || typeof t.text !== 'string' || !t.text.trim()) return null;
  return {
    fromMe: Boolean(t.fromMe),
    text: t.text.slice(0, 2000),
    ...(t.id ? { id: String(t.id).slice(0, 200) } : {}),
    ...(t.sender ? { sender: String(t.sender).slice(0, 60) } : {}),
  };
}

function validSnapshot(s: ChatSnapshot, maxMessages: number = LIMITS.readMessages): ChatSnapshot {
  if (!s || typeof s.chatKey !== 'string' || !Array.isArray(s.messages)) {
    throw new BusError({ code: 'INVALID', message: 'Could not read this chat.' });
  }
  const replyTo = validTarget(s.replyTo);
  const picked = Array.isArray(s.picked)
    ? s.picked
        .slice(0, LIMITS.pickedMessages)
        .map(validTarget)
        .filter((t): t is ReplyTarget => t !== null)
    : [];
  return {
    chatKey: s.chatKey.slice(0, 64),
    nameKey: String(s.nameKey ?? '').slice(0, 64),
    chatName: String(s.chatName ?? '').slice(0, 120),
    isGroup: Boolean(s.isGroup),
    messages: s.messages
      .filter((m) => m && typeof m.text === 'string')
      .slice(-maxMessages)
      .map((m) => ({
        id: String(m.id ?? '').slice(0, 200),
        fromMe: Boolean(m.fromMe),
        text: m.text.slice(0, 2000),
        ...(m.sender ? { sender: String(m.sender).slice(0, 60) } : {}),
        ...(m.time ? { time: String(m.time).slice(0, 24) } : {}),
        ...(m.quote && typeof m.quote.text === 'string' && m.quote.text.trim()
          ? {
              quote: {
                fromMe: Boolean(m.quote.fromMe),
                text: m.quote.text.slice(0, 600),
                ...(m.quote.sender ? { sender: String(m.quote.sender).slice(0, 60) } : {}),
              },
            }
          : {}),
      })),
    ...(typeof s.unreadFrom === 'string' && s.unreadFrom ? { unreadFrom: s.unreadFrom.slice(0, 200) } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(picked.length > 0 ? { picked } : {}),
  };
}

export async function suggest(raw: ChatSnapshot, tone: Tone, guidance: string, force: boolean): Promise<SuggestionResult> {
  const snapshot = validSnapshot(raw);
  const settings = await store.getSettings();
  if (!settings.enabled) throw new BusError({ code: 'DISABLED', message: 'Reply suggestions are turned off.' });
  const key = await requireKey();
  const contact = await touchContact(snapshot);
  if (contact.excluded) throw new BusError({ code: 'EXCLUDED', message: 'Replies are paused for this chat.' });

  const summary = await getSummary(snapshot.chatKey);
  const recent = snapshot.messages.slice(-6).map((m) => `${m.fromMe ? 1 : 0}${m.id}${m.text}`);
  const cacheKey = hash(
    JSON.stringify([snapshot.chatKey, recent, replyTargets(snapshot).map((t) => t.id ?? t.text), summary?.at ?? 0, tone, guidance.trim(), settings.model, settings.language, settings.replyLength]),
  );
  if (!force) {
    const hit = await cacheGet(cacheKey);
    if (hit) return { ...hit, cached: true, latencyMs: 0 };
  }

  const [profile, editPrefs, corpus] = await Promise.all([store.getProfile(), store.getEditPrefs(), store.getCorpus()]);
  const { request, estimatedTokens, gender } = replyRequest({ snapshot, tone, guidance, settings, profile, editPrefs, contact, corpus, summary });
  lastSuggestAt = Date.now();

  const requestId = crypto.randomUUID();
  const started = performance.now();
  let tokens = 0;
  let parsed = null;
  let model = settings.model;
  let rateLimit;
  // A second attempt at a lower temperature if the first answer could not be parsed.
  for (const temperature of [settings.temperature, Math.min(0.5, settings.temperature)]) {
    const res = await routedChat(key, settings, { ...request, temperature }, estimatedTokens + EXPECTED_REPLY_TOKENS, 'reply');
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
    understanding: forReader(parsed.understanding, snapshot),
    suggestions: parsed.suggestions.map((s) => ({ ...s, text: settleSelfGender(s.text, gender) })),
    model,
    latencyMs: Math.round(performance.now() - started),
    cached: false,
  };
  await cacheSet(cacheKey, result);
  return result;
}

// ---------------------------------------------------------------------------------------------
// Catch me up

/** Summaries live in session storage (cleared when the browser closes), a few hours each. */
async function getSummaries(): Promise<Record<string, ChatSummary>> {
  const got = await chrome.storage.session.get('summaries');
  return (got.summaries ?? {}) as Record<string, ChatSummary>;
}

async function getSummary(chatKey: string): Promise<ChatSummary | null> {
  const s = (await getSummaries())[chatKey];
  return s && Date.now() - s.at < LIMITS.summaryTtlMs ? s : null;
}

async function saveSummary(summary: ChatSummary): Promise<void> {
  const all = await getSummaries();
  all[summary.chatKey] = summary;
  const kept = Object.entries(all)
    .filter(([, v]) => Date.now() - v.at < LIMITS.summaryTtlMs)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, 20);
  await chrome.storage.session.set({ summaries: Object.fromEntries(kept) });
}

/** "Catch me up": what a busy chat is about and what is being asked of the user. */
export async function summarize(raw: ChatSnapshot): Promise<ChatSummary> {
  const snapshot = validSnapshot(raw, LIMITS.summaryMessages);
  const settings = await store.getSettings();
  if (!settings.enabled) throw new BusError({ code: 'DISABLED', message: 'Reply suggestions are turned off.' });
  const key = await requireKey();
  const contact = await touchContact(snapshot);
  if (contact.excluded) throw new BusError({ code: 'EXCLUDED', message: 'Replies are paused for this chat.' });
  if (snapshot.messages.length === 0) throw new BusError({ code: 'INVALID', message: 'There is nothing to catch up on in this chat yet.' });

  const profile = await store.getProfile();
  const prompt = buildSummaryPrompt({ snapshot, names: profile.self.names ?? [], maskPII: settings.maskPII });
  lastSuggestAt = Date.now();
  const res = await routedChat(
    key,
    settings,
    { messages: prompt.messages, temperature: 0.3, maxTokens: LIMITS.summaryMaxTokens, schema: SUMMARY_SCHEMA },
    prompt.estimatedTokens + 450,
    'reply',
  );
  await store.recordUsage({ requests: 1, tokens: res.totalTokens, rateLimit: res.rateLimit });
  const parts = parseSummary(res.content);
  if (!parts) throw new BusError({ code: 'BAD_OUTPUT', message: 'The summary came back empty. Try again.' });
  const summary: ChatSummary = {
    chatKey: snapshot.chatKey,
    ...summaryForReader(parts, snapshot),
    messages: prompt.count,
    upTo: snapshot.messages[snapshot.messages.length - 1]?.id ?? '',
    at: Date.now(),
    model: res.model,
  };
  await saveSummary(summary);
  return summary;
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
      const samples = sampleForAnalysis(corpus, LIMITS.analysisSamples, LIMITS.analysisTokens);
      const messages = buildStyleAnalysisPrompt(samples, stats ? describeStats(stats) : [], settings.maskPII);
      const need = messages.reduce((s, m) => s + estimateTokens(m.content), 0) + LIMITS.analysisMaxTokens;
      const res = await routedChat(
        key,
        settings,
        { messages, temperature: 0.4, maxTokens: LIMITS.analysisMaxTokens, schema: STYLE_SCHEMA },
        need,
        'analysis',
      );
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
    // Never while the user is asking for replies: wait for a quiet moment (the next learned message retries).
    if (Date.now() - lastSuggestAt < LIMITS.refreshQuietMs) return;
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
        gender: self.gender === 'female' || self.gender === 'male' || self.gender === 'neutral' ? self.gender : 'auto',
        names: (Array.isArray(self.names) ? self.names : (profile.self.names ?? []))
          .map((n) => String(n).replace(/[\r\n,@]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30))
          .filter((n) => n.length >= 2)
          .slice(0, 6),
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
