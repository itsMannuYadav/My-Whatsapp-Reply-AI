/**
 * Runs the chat scenarios in scenarios.ts through the extension's real prompt builder, Groq client
 * and reply parser against the live Groq API, then checks and reports the suggestions.
 *
 *   $env:GROQ_API_KEY = "gsk_..."   (never commit a key; it is only read from the environment)
 *   npm run eval -- --model openai/gpt-oss-20b --only sticker,condolence --label after
 *
 * Requests are paced from Groq's rate-limit headers so a free key is never pushed past its
 * per-minute limit. Reports go to reports/eval/<label>.md and .json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chat, type ChatResponse } from '../../src/background/groq.ts';
import { DEFAULT_SELF, DEFAULT_SETTINGS, EMPTY_EDIT_PREFS, EMPTY_PROFILE } from '../../src/shared/constants.ts';
import { makeExample } from '../../src/shared/learning.ts';
import { BusError } from '../../src/shared/messages.ts';
import { parseReplies } from '../../src/shared/parse.ts';
import { pendingMessages } from '../../src/shared/prompt.ts';
import { computeStyleStats } from '../../src/shared/style.ts';
import { detectSelfGender, extractEmojis, settleSelfGender, stripEmojis, wordCount } from '../../src/shared/text.ts';
import type { ChatMessage, ChatSnapshot, ContactProfile, Example, StyleProfile } from '../../src/shared/types.ts';
import { replyRequest } from '../../src/shared/reply-request.ts';
import { SCENARIOS, type Scenario, type Script } from './scenarios.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const KEY = process.env.GROQ_API_KEY?.trim() ?? '';
if (!KEY) {
  console.error('Set GROQ_API_KEY first (it is only read from the environment).');
  process.exit(1);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const MODEL = arg('model') ?? DEFAULT_SETTINGS.model;
const ONLY = arg('only')?.split(',').map((s) => s.trim()).filter(Boolean);
const LABEL = arg('label') ?? `eval-${MODEL.replace(/\W+/g, '-')}`;

const SCRIPTS: Record<Exclude<Script, 'latin'>, RegExp> = {
  devanagari: /[ऀ-ॿ]/,
  bengali: /[ঀ-৿]/,
  gurmukhi: /[਀-੿]/,
  gujarati: /[઀-૿]/,
  odia: /[଀-୿]/,
  tamil: /[஀-௿]/,
  telugu: /[ఀ-౿]/,
  kannada: /[ಀ-೿]/,
  malayalam: /[ഀ-ൿ]/,
};
const ANY_INDIC = /[ऀ-ൿ]/;

const HEAVY_GUIDE = `Writes like a laid-back 20-something from North India texting close friends: fast, lowercase, mostly Hinglish in Latin script with English words for anything modern (office, plan, movie, gym). Warm, teasing, never formal.

Habits:
- Starts almost every message in lowercase and never ends with a full stop.
- Uses "bhai" and "yaar" constantly; "bro" only with college friends.
- Short forms everywhere: nhi, kr, h, pta, bta, krta, rha, abhi.
- Laughs with 😂 or 😭 instead of "haha"; one emoji per message, rarely more.
- Agrees with "haan pakka", "done bhai", "chal theek h"; declines with "nhi yaar" plus a reason.
- Asks short follow-ups: "kab?", "kitne log?", "kaha?".
- Teases friends gently ("tu pagal h kya") but is caring when someone is upset.
- Sends two short messages rather than one long one.

Signature expressions: "haan pakka", "chal theek h", "bhai 😭", "scene kya h", "done bhai"

Never:
- Formal Hindi or "aap" with friends
- Long paragraphs
- Exclamation marks in a row
- Hashtags`;

function snapshotOf(s: Scenario): ChatSnapshot {
  const messages: ChatMessage[] = s.chat.map(([from, text], i) => {
    const fromMe = from === 'me';
    const m: ChatMessage = { id: `${fromMe}_${s.id}_${i}`, fromMe, text, time: `${9 + Math.floor(i / 3)}:${String(10 + i * 7).padStart(2, '0')} pm` };
    if (s.isGroup && !fromMe && from !== 'them') m.sender = from;
    return m;
  });
  const snapshot: ChatSnapshot = { chatKey: `c-${s.id}`, nameKey: `n-${s.id}`, chatName: s.chatName, isGroup: Boolean(s.isGroup), messages };
  const picked = s.replyTo === undefined ? undefined : messages[s.replyTo];
  if (picked) snapshot.replyTo = { id: picked.id, fromMe: picked.fromMe, text: picked.text, ...(picked.sender ? { sender: picked.sender } : {}) };
  const many = (s.picked ?? []).map((i) => messages[i]).filter((m): m is ChatMessage => m !== undefined);
  if (many.length > 0) snapshot.picked = many.map((m) => ({ id: m.id, fromMe: m.fromMe, text: m.text, ...(m.sender ? { sender: m.sender } : {}) }));
  return snapshot;
}

function corpusOf(s: Scenario): Example[] {
  const pairs = s.heavy ? [0, 1, 2, 3].flatMap((round) => s.past.map(([t, m]) => [t, round ? `${m}${round === 2 ? ' yaar' : ''}` : m] as const)) : s.past;
  const now = Date.now();
  return pairs.map(([them, me], i) => makeExample(`c-${s.id}`, them, me, 'chat', `${s.id}-${i}`, now - (pairs.length - i) * 3_600_000));
}

function profileOf(s: Scenario, corpus: Example[]): StyleProfile {
  const stats = computeStyleStats(corpus.map((e) => e.reply));
  return {
    ...EMPTY_PROFILE,
    self: { ...DEFAULT_SELF, names: s.names ?? [] },
    stats,
    guide: s.heavy ? HEAVY_GUIDE : '',
    guideSource: s.heavy ? 'ai' : 'none',
  };
}

function contactOf(s: Scenario): ContactProfile | null {
  if (!s.relationship) return null;
  return { chatKey: `c-${s.id}`, name: s.chatName, isGroup: Boolean(s.isGroup), relationship: s.relationship, tone: 'default', notes: '', excluded: false, lastSeen: Date.now() };
}

interface Outcome {
  id: string;
  who: string;
  incoming: string;
  understanding: string;
  replies: { label: string; text: string }[];
  checks: { name: string; ok: boolean; detail?: string }[];
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  estimatedPromptTokens: number;
  latencyMs: number;
  model: string;
  error?: string;
}

function check(s: Scenario, replies: { text: string }[]): Outcome['checks'] {
  const out: Outcome['checks'] = [];
  const texts = replies.map((r) => r.text);
  out.push({ name: '3 replies', ok: texts.length === 3, detail: String(texts.length) });
  const e = s.expect;
  if (e.script === 'latin') {
    const bad = texts.filter((t) => ANY_INDIC.test(t));
    out.push({ name: 'latin script', ok: bad.length === 0, detail: bad.join(' | ') });
  } else if (e.script) {
    const re = SCRIPTS[e.script];
    const bad = texts.filter((t) => !re.test(t));
    out.push({ name: `${e.script} script`, ok: bad.length === 0, detail: bad.join(' | ') });
  }
  if (e.words) {
    const words = new Set(e.words.map((w) => w.toLowerCase()));
    const hit = texts.some((t) => t.toLowerCase().match(/[\p{L}']+/gu)?.some((w) => words.has(w)));
    out.push({ name: 'same language', ok: Boolean(hit) });
  }
  if (e.emoji) {
    const mostlyEmoji = texts.filter((t) => extractEmojis(t).length > 0 && wordCount(stripEmojis(t)) <= 3).length;
    const allEmoji = texts.every((t) => extractEmojis(t).length > 0);
    out.push({ name: 'emoji reply', ok: allEmoji && mostlyEmoji >= 2, detail: `${mostlyEmoji}/3 mostly emoji` });
  }
  if (e.never) {
    const bad = texts.filter((t) => e.never?.test(t));
    out.push({ name: 'nothing out of place', ok: bad.length === 0, detail: bad.join(' | ') });
  }
  if (e.maxWords) {
    const bad = texts.filter((t) => wordCount(t) > (e.maxWords ?? 0));
    out.push({ name: `≤${e.maxWords} words`, ok: bad.length === 0, detail: bad.join(' | ') });
  }
  if (e.gender === 'neutral') {
    const bad = texts.filter((t) => detectSelfGender([t]) !== null);
    out.push({ name: 'neutral verbs', ok: bad.length === 0, detail: bad.join(' | ') });
  } else if (e.gender) {
    const other = e.gender === 'female' ? 'male' : 'female';
    const bad = texts.filter((t) => detectSelfGender([t]) === other);
    out.push({ name: `${e.gender} verbs`, ok: bad.length === 0, detail: bad.join(' | ') });
  }
  if (e.about) {
    const on = texts.filter((t) => e.about?.test(t)).length;
    out.push({ name: 'answers the right message', ok: on >= 2, detail: `${on}/3 on topic` });
  }
  if (e.covers) {
    const all = texts.filter((t) => e.covers?.every((re) => re.test(t))).length;
    out.push({ name: 'answers every question', ok: all >= 2, detail: `${all}/3 cover all` });
  }
  // "aa raha/rahi hu", "मिलूँगा/मिलूँगी": hedging both genders is never what Me would send.
  const slashed = texts.filter((t) => /[\p{L}\p{M}]{2,}\/[\p{L}\p{M}]{2,}/u.test(t));
  out.push({ name: 'no slash forms', ok: slashed.length === 0, detail: slashed.join(' | ') });
  const prefixed = texts.filter((t) => /^(me|reply)\s*:/i.test(t));
  out.push({ name: 'clean text', ok: prefixed.length === 0 });
  return out;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let budgetLeft = Infinity;
let budgetResetAt = 0;

async function paced(fn: () => Promise<ChatResponse>, need: number): Promise<ChatResponse> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (budgetLeft < need && budgetResetAt > Date.now()) {
      const wait = budgetResetAt - Date.now() + 400;
      process.stdout.write(`   (waiting ${(wait / 1000).toFixed(1)}s for the per-minute token limit)\n`);
      await sleep(wait);
    }
    try {
      const res = await fn();
      budgetLeft = res.rateLimit.remainingTokens ?? Infinity;
      budgetResetAt = res.rateLimit.tokensResetAt ?? 0;
      return res;
    } catch (err) {
      if (err instanceof BusError && err.code === 'RATE_LIMIT' && (err.retryAfter ?? 999) < 120) {
        process.stdout.write(`   (429, retrying in ${err.retryAfter}s)\n`);
        await sleep((err.retryAfter ?? 10) * 1000 + 500);
        continue;
      }
      throw err;
    }
  }
  throw new Error('rate limited 4 times in a row');
}

async function runOne(s: Scenario): Promise<Outcome> {
  const snapshot = snapshotOf(s);
  const corpus = corpusOf(s);
  const profile = profileOf(s, corpus);
  const settings = { ...DEFAULT_SETTINGS, model: MODEL };
  const pending = pendingMessages(snapshot.messages);
  const incoming = snapshot.picked
    ? snapshot.picked.map((t, i) => `☑${i + 1} ${t.text}`).join('\n')
    : snapshot.replyTo
    ? `↩ ${snapshot.replyTo.text}`
    : (pending.length ? pending : snapshot.messages.slice(-1)).map((m) => m.text).join('\n');
  const req = replyRequest({
    snapshot,
    tone: s.tone ?? 'auto',
    guidance: '',
    settings,
    profile,
    editPrefs: EMPTY_EDIT_PREFS,
    contact: contactOf(s),
    corpus,
  });
  const base: Omit<Outcome, 'replies' | 'checks' | 'understanding'> = {
    id: s.id,
    who: s.who,
    incoming,
    promptTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    estimatedPromptTokens: req.estimatedTokens,
    latencyMs: 0,
    model: MODEL,
  };
  const started = performance.now();
  try {
    const res = await paced(() => chat(KEY, { model: MODEL, ...req.request }), req.estimatedTokens + req.request.maxTokens / 2);
    const parsed = parseReplies(res.content, s.id);
    // What the extension shows: Me's Hindi verbs settled to Me's gender as engine.ts does.
    const replies = parsed?.suggestions.map((x) => ({ label: x.label, text: settleSelfGender(x.text, req.gender) })) ?? [];
    return {
      ...base,
      understanding: parsed?.understanding ?? '',
      replies,
      checks: check(s, replies),
      promptTokens: res.usage.prompt,
      completionTokens: res.usage.completion,
      reasoningTokens: res.usage.reasoning,
      latencyMs: Math.round(performance.now() - started),
      model: res.model,
      ...(parsed ? {} : { error: `unparseable: ${res.content.slice(0, 200)}` }),
    };
  } catch (err) {
    return { ...base, understanding: '', replies: [], checks: [], latencyMs: Math.round(performance.now() - started), error: err instanceof Error ? err.message : String(err) };
  }
}

const picked = SCENARIOS.filter((s) => !ONLY || ONLY.includes(s.id));
console.log(`Model ${MODEL} · ${picked.length} scenarios · report "${LABEL}"\n`);
const outcomes: Outcome[] = [];
for (const s of picked) {
  const o = await runOne(s);
  outcomes.push(o);
  const failed = o.checks.filter((c) => !c.ok);
  const mark = o.error ? '✗ ERROR' : failed.length ? `✗ ${failed.map((c) => c.name).join(', ')}` : '✓';
  console.log(`${mark.padEnd(28)} ${s.id}  [${o.promptTokens}+${o.completionTokens} tok (${o.reasoningTokens} reasoning), ${(o.latencyMs / 1000).toFixed(1)}s]`);
  if (o.error) console.log(`   ${o.error}`);
  for (const r of o.replies) console.log(`   · ${r.label}: ${r.text}`);
}

const ok = outcomes.filter((o) => !o.error && o.checks.every((c) => c.ok)).length;
const done = outcomes.filter((o) => !o.error);
const avg = (f: (o: Outcome) => number): number => (done.length ? Math.round(done.reduce((s, o) => s + f(o), 0) / done.length) : 0);
const summary = {
  model: MODEL,
  scenarios: outcomes.length,
  passed: ok,
  errors: outcomes.length - done.length,
  avgPromptTokens: avg((o) => o.promptTokens),
  avgCompletionTokens: avg((o) => o.completionTokens),
  avgReasoningTokens: avg((o) => o.reasoningTokens),
  avgTotalTokens: avg((o) => o.promptTokens + o.completionTokens),
  maxTotalTokens: Math.max(0, ...done.map((o) => o.promptTokens + o.completionTokens)),
  avgLatencyMs: avg((o) => o.latencyMs),
};
console.log(`\n${ok}/${outcomes.length} passed all checks · avg ${summary.avgTotalTokens} tokens/request (prompt ${summary.avgPromptTokens}, completion ${summary.avgCompletionTokens}, of which reasoning ${summary.avgReasoningTokens}) · max ${summary.maxTotalTokens} · avg ${(summary.avgLatencyMs / 1000).toFixed(1)}s`);

const dir = join(ROOT, 'reports', 'eval');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${LABEL}.json`), JSON.stringify({ summary, outcomes }, null, 2));
const md = [
  `# Reply eval: ${LABEL}`,
  '',
  `Model \`${MODEL}\` · ${ok}/${outcomes.length} passed · avg ${summary.avgTotalTokens} tokens per request (max ${summary.maxTotalTokens}) · avg ${(summary.avgLatencyMs / 1000).toFixed(1)} s`,
  '',
  ...outcomes.flatMap((o) => [
    `## ${o.checks.every((c) => c.ok) && !o.error ? '✓' : '✗'} ${o.id}`,
    `*${o.who}*`,
    '',
    `> ${o.incoming.replace(/\n/g, '\n> ')}`,
    '',
    o.understanding ? `Understanding: ${o.understanding}` : '',
    ...o.replies.map((r) => `- **${r.label}:** ${r.text}`),
    o.error ? `- **Error:** ${o.error}` : '',
    '',
    `Checks: ${o.checks.map((c) => `${c.ok ? '✓' : '✗'} ${c.name}${!c.ok && c.detail ? ` (${c.detail})` : ''}`).join(' · ')}`,
    `Tokens: ${o.promptTokens} prompt (estimated ${o.estimatedPromptTokens}) + ${o.completionTokens} completion (${o.reasoningTokens} reasoning) · ${(o.latencyMs / 1000).toFixed(1)} s`,
    '',
  ]),
].join('\n');
writeFileSync(join(dir, `${LABEL}.md`), md);
console.log(`Report: reports/eval/${LABEL}.md`);
