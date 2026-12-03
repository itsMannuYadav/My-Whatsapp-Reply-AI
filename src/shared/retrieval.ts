/**
 * Picks the few-shot examples for one request: replies the user wrote to similar messages,
 * preferring the same chat and replies they explicitly accepted or corrected, with enough
 * variety that the model learns the voice rather than copying one message.
 */
import type { Example } from './types.ts';
import { jaccard, normalizedTokens, trigrams } from './text.ts';

export interface RetrievalQuery {
  chatKeys: readonly string[];
  /** The latest incoming message(s) being answered. */
  incoming: string;
  limit: number;
  /** Character budget for all chosen examples. */
  maxChars: number;
  now?: number;
}

interface Scored {
  ex: Example;
  score: number;
  tokens: Set<string>;
}

const DAY = 24 * 60 * 60 * 1000;

export function selectExamples(corpus: readonly Example[], q: RetrievalQuery): Example[] {
  if (corpus.length === 0 || q.limit <= 0) return [];
  const now = q.now ?? Date.now();
  const sameChat = new Set(q.chatKeys);
  const qTokens = new Set(normalizedTokens(q.incoming));
  const qTri = trigrams(q.incoming);
  const hasQuery = qTokens.size > 0;

  const scored: Scored[] = corpus.map((ex) => {
    const ctx = ex.context;
    const lexical = hasQuery && ctx ? 0.55 * jaccard(qTokens, new Set(normalizedTokens(ctx))) + 0.45 * jaccard(qTri, trigrams(ctx)) : 0;
    const chatBonus = sameChat.has(ex.chatKey) ? 0.22 : 0;
    const weightBonus = (ex.weight - 1) * 0.25;
    const ageDays = Math.max(0, (now - ex.ts) / DAY);
    const recency = 0.08 * Math.exp(-ageDays / 30);
    const lengthPenalty = ex.reply.length > 220 ? 0.05 : 0;
    return {
      ex,
      score: lexical * 1.4 + chatBonus + weightBonus + recency - lengthPenalty,
      tokens: new Set(normalizedTokens(ex.reply)),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const chosen: Scored[] = [];
  let chars = 0;
  for (const s of scored) {
    if (chosen.length >= q.limit) break;
    const size = s.ex.reply.length + s.ex.context.length + 16;
    if (chars + size > q.maxChars) continue;
    // Variety: skip replies nearly identical to one already chosen.
    if (chosen.some((c) => jaccard(c.tokens, s.tokens) > 0.75)) continue;
    chosen.push(s);
    chars += size;
  }
  // Oldest first reads more naturally as "how Me has replied before".
  return chosen.map((c) => c.ex).sort((a, b) => a.ts - b.ts);
}

/** Random-but-deterministic sample of the user's own messages for style analysis. */
export function sampleForAnalysis(corpus: readonly Example[], count: number, maxChars: number): string[] {
  if (corpus.length === 0) return [];
  // Spread across the corpus (and therefore across chats and time) rather than taking the newest.
  const step = Math.max(1, corpus.length / count);
  const picked: string[] = [];
  const seen = new Set<string>();
  let chars = 0;
  for (let i = 0; i < corpus.length && picked.length < count; i += step) {
    const ex = corpus[Math.floor(i)];
    if (ex === undefined) continue;
    const reply = ex.reply.trim();
    const key = reply.toLowerCase();
    if (reply.length < 2 || seen.has(key)) continue;
    if (chars + reply.length > maxChars) break;
    seen.add(key);
    picked.push(reply);
    chars += reply.length + 1;
  }
  return picked;
}
