/**
 * Continuous learning: turning chats into (context → my reply) examples, keeping the local corpus
 * bounded, and learning from how the user edits a suggestion before sending it.
 */
import { EMPTY_EDIT_PREFS, LIMITS } from './constants.ts';
import type { ChatMessage, EditPrefs, Example, ExampleSource } from './types.ts';
import { canonical, extractEmojis, hash, similarity, stripEmojis, tokenize, truncate, wordCount } from './text.ts';

/** Stable key for a chat known by its WhatsApp id (the id itself is never stored). */
export function jidKeyOf(jid: string): string {
  return `c${hash(`jid:${jid}`)}`;
}

/** Stable key for a chat known only by its display name (new chats, imported exports). */
export function nameKeyOf(name: string): string {
  return `n${hash(`name:${name.trim().toLowerCase()}`)}`;
}

/** Placeholder texts the WhatsApp reader uses for media ("[photo]", "[voice message]"). */
export function isPlaceholder(text: string): boolean {
  return /^\[[a-z ]+\]$/i.test(text.trim());
}

function usableReply(text: string): boolean {
  const t = text.trim();
  if (t.length === 0 || isPlaceholder(t)) return false;
  // Something Me forwarded was written by someone else: it says nothing about Me's style.
  if (t.startsWith('[forwarded]')) return false;
  if (/^https?:\/\/\S+$/i.test(t)) return false;
  return true;
}

const SOURCE_WEIGHT: Record<ExampleSource, number> = {
  chat: 1,
  import: 1,
  sent: 1.1,
  accepted: 1.4,
  edited: 1.6,
};

export function makeExample(
  chatKey: string,
  context: string,
  reply: string,
  source: ExampleSource,
  idSeed: string,
  ts = Date.now(),
): Example {
  return {
    id: hash(`${chatKey}|${idSeed}`),
    chatKey,
    context: truncate(canonical(context), LIMITS.exampleChars),
    reply: truncate(reply.trim(), LIMITS.exampleChars),
    ts,
    source,
    weight: SOURCE_WEIGHT[source],
  };
}

/**
 * The incoming messages the user was answering: the run of messages from others right before
 * `index`, newest last, at most two of them.
 */
export function contextBefore(messages: readonly ChatMessage[], index: number): string {
  const parts: string[] = [];
  for (let i = index - 1; i >= 0 && parts.length < 2; i--) {
    const m = messages[i];
    if (m === undefined || m.fromMe) break;
    parts.unshift(m.text);
  }
  return parts.join('\n');
}

/** Builds examples from every message the user sent in a chat snapshot. */
export function examplesFromMessages(
  messages: readonly ChatMessage[],
  chatKey: string,
  source: ExampleSource,
  now = Date.now(),
): Example[] {
  const out: Example[] = [];
  messages.forEach((m, i) => {
    if (!m.fromMe || !usableReply(m.text)) return;
    // Older messages get slightly older timestamps so recency ordering stays meaningful.
    const ts = now - (messages.length - i) * 1000;
    // A message sent with Reply answers the quoted one, not whatever came just before it.
    const context = m.quote && !m.quote.fromMe ? m.quote.text : contextBefore(messages, i);
    out.push(makeExample(chatKey, context, m.text, source, `msg:${m.id || m.text}`, ts));
  });
  return out;
}

/**
 * Adds examples to the corpus: new ids are appended, an existing id is upgraded when the new
 * copy carries more weight, and the corpus is trimmed to `max` by dropping the oldest,
 * lowest-weight examples first.
 */
export function mergeExamples(
  corpus: readonly Example[],
  incoming: readonly Example[],
  max: number = LIMITS.corpusMax,
): { corpus: Example[]; added: number } {
  const byId = new Map(corpus.map((e) => [e.id, e]));
  let added = 0;
  for (const ex of incoming) {
    const existing = byId.get(ex.id);
    if (existing === undefined) {
      byId.set(ex.id, ex);
      added++;
    } else if (ex.weight > existing.weight) {
      byId.set(ex.id, { ...existing, ...ex, ts: Math.max(existing.ts, ex.ts) });
    }
  }
  let all = [...byId.values()];
  if (all.length > max) {
    all.sort((a, b) => a.weight - b.weight || a.ts - b.ts);
    all = all.slice(all.length - max);
  }
  all.sort((a, b) => a.ts - b.ts);
  return { corpus: all, added };
}

export interface EditDiff {
  kind: 'identical' | 'edited' | 'unrelated';
  similarity: number;
  lengthRatio: number;
  periodRemoved: boolean;
  periodAdded: boolean;
  emojiAdded: boolean;
  emojiRemoved: boolean;
  lowercased: boolean;
  capitalized: boolean;
  substitutions: [string, string][];
}

function endsWithPeriod(text: string): boolean {
  const t = stripEmojis(text).trim();
  return /[^.]\.$/.test(t);
}

function firstLetter(text: string): string | undefined {
  return stripEmojis(text).match(/\p{L}/u)?.[0];
}

type Op = { op: 'same' | 'del' | 'ins'; token: string };

/** Token-level diff via longest common subsequence (inputs are short chat messages). */
function diffTokens(a: readonly string[], b: readonly string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const row = dp[i] as number[];
      row[j] = a[i] === b[j] ? (dp[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(dp[i + 1]?.[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ op: 'same', token: a[i] as string });
      i++;
      j++;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      ops.push({ op: 'del', token: a[i] as string });
      i++;
    } else {
      ops.push({ op: 'ins', token: b[j] as string });
      j++;
    }
  }
  while (i < n) ops.push({ op: 'del', token: a[i++] as string });
  while (j < m) ops.push({ op: 'ins', token: b[j++] as string });
  return ops;
}

/** One-word-for-one-word replacements, e.g. "okay" → "ok", "kar" → "kr". */
function substitutions(ops: readonly Op[]): [string, string][] {
  const out: [string, string][] = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k]?.op === 'same') {
      k++;
      continue;
    }
    const dels: string[] = [];
    const ins: string[] = [];
    while (k < ops.length && ops[k]?.op !== 'same') {
      const o = ops[k] as Op;
      (o.op === 'del' ? dels : ins).push(o.token);
      k++;
    }
    if (dels.length === 1 && ins.length === 1) {
      const [from, to] = [dels[0] as string, ins[0] as string];
      if (/^\p{L}+$/u.test(from) && /^\p{L}+$/u.test(to) && from !== to && from.length <= 20 && to.length <= 20) {
        out.push([from, to]);
      }
    }
  }
  return out;
}

/** Compares the suggestion the user inserted with what they actually sent. */
export function diffEdit(suggested: string, sent: string): EditDiff {
  const a = canonical(suggested);
  const b = canonical(sent);
  const sim = a === b ? 1 : similarity(a, b);
  const base: EditDiff = {
    kind: a === b ? 'identical' : sim < 0.3 ? 'unrelated' : 'edited',
    similarity: Number(sim.toFixed(3)),
    lengthRatio: Math.max(1, wordCount(b)) / Math.max(1, wordCount(a)),
    periodRemoved: false,
    periodAdded: false,
    emojiAdded: false,
    emojiRemoved: false,
    lowercased: false,
    capitalized: false,
    substitutions: [],
  };
  if (base.kind !== 'edited') return base;

  base.periodRemoved = endsWithPeriod(a) && !endsWithPeriod(b);
  base.periodAdded = !endsWithPeriod(a) && endsWithPeriod(b);
  const ea = extractEmojis(a).length;
  const eb = extractEmojis(b).length;
  base.emojiAdded = eb > ea;
  base.emojiRemoved = eb < ea;
  const fa = firstLetter(a);
  const fb = firstLetter(b);
  if (fa !== undefined && fb !== undefined && fa.toLowerCase() === fb.toLowerCase()) {
    base.lowercased = fa !== fa.toLowerCase() && fb === fb.toLowerCase();
    base.capitalized = fa === fa.toLowerCase() && fb !== fb.toLowerCase();
  }
  base.substitutions = substitutions(diffTokens(tokenize(a), tokenize(b)));
  return base;
}

/** Folds one edit into the running preferences. */
export function applyEdit(prefs: EditPrefs, diff: EditDiff, now = Date.now()): EditPrefs {
  if (diff.kind === 'unrelated') return prefs;
  if (diff.kind === 'identical') return { ...prefs, acceptedAsIs: prefs.acceptedAsIs + 1, updatedAt: now };
  const edits = prefs.edits + 1;
  const alpha = 0.3;
  const ratio = Math.min(3, Math.max(0.2, diff.lengthRatio));
  const subs = { ...prefs.substitutions };
  for (const [from, to] of diff.substitutions) {
    const key = `${from}→${to}`;
    subs[key] = (subs[key] ?? 0) + 1;
  }
  // Keep the 60 most frequent substitutions.
  const trimmed = Object.fromEntries(
    Object.entries(subs)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 60),
  );
  return {
    edits,
    acceptedAsIs: prefs.acceptedAsIs,
    lengthRatio: Number((prefs.edits === 0 ? ratio : prefs.lengthRatio * (1 - alpha) + ratio * alpha).toFixed(3)),
    periodRemoved: prefs.periodRemoved + (diff.periodRemoved ? 1 : 0),
    periodAdded: prefs.periodAdded + (diff.periodAdded ? 1 : 0),
    emojiAdded: prefs.emojiAdded + (diff.emojiAdded ? 1 : 0),
    emojiRemoved: prefs.emojiRemoved + (diff.emojiRemoved ? 1 : 0),
    lowercased: prefs.lowercased + (diff.lowercased ? 1 : 0),
    capitalized: prefs.capitalized + (diff.capitalized ? 1 : 0),
    substitutions: trimmed,
    updatedAt: now,
  };
}

export function resetEditPrefs(): EditPrefs {
  return { ...EMPTY_EDIT_PREFS, substitutions: {} };
}
