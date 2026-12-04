/**
 * Free-tier quota planning. Groq gives every model its own limits (on a free key: 8,000 tokens a
 * minute and 1,000 requests a day for GPT-OSS 120B, GPT-OSS 20B and Qwen), so when the chosen
 * model's minute is used up the request can go to another model instead of failing. What Groq
 * reported after each request is kept per model, and the token bucket is assumed to refill evenly
 * over the minute.
 */
import type { RateLimitInfo } from '../shared/types.ts';

export interface ModelQuota {
  remainingTokens?: number;
  limitTokens?: number;
  remainingRequests?: number;
  requestsResetAt?: number;
  /** Set after a 429 or an unavailable model: don't try before this time. */
  blockedUntil?: number;
  /** True when the block is Groq's daily limit rather than the per-minute one. */
  daily?: boolean;
  updatedAt: number;
}

export type QuotaMap = Record<string, ModelQuota>;

/** Free-tier tokens per minute, used until Groq has told us the real figure. */
const DEFAULT_TPM = 8000;

/** Estimated tokens available on a model right now. */
export function availableTokens(q: ModelQuota | undefined, now: number): number {
  if (!q || q.remainingTokens === undefined) return Infinity;
  const limit = q.limitTokens ?? DEFAULT_TPM;
  const refill = ((now - q.updatedAt) / 60_000) * limit;
  return Math.min(limit, q.remainingTokens + Math.max(0, refill));
}

/** Milliseconds until `model` can take a request of `need` tokens (0 = now). */
export function waitFor(q: ModelQuota | undefined, need: number, now: number): number {
  if (!q) return 0;
  if (q.blockedUntil && q.blockedUntil > now) return q.blockedUntil - now;
  if (q.remainingRequests === 0 && q.requestsResetAt && q.requestsResetAt > now) return q.requestsResetAt - now;
  const have = availableTokens(q, now);
  if (have >= need) return 0;
  const limit = q.limitTokens ?? DEFAULT_TPM;
  // A request bigger than a whole minute's budget can never wait its way in; let Groq decide.
  if (need > limit) return 0;
  return Math.ceil(((need - have) / limit) * 60_000);
}

export interface ModelPlan {
  /** Models to try now, in order of preference. */
  ready: string[];
  /** When nothing is ready: how long until the first one is. */
  waitMs: number;
  /** When nothing is ready because of daily limits only. */
  daily: boolean;
}

export function planModels(candidates: readonly string[], quotas: QuotaMap, need: number, now: number): ModelPlan {
  const ready = candidates.filter((m) => waitFor(quotas[m], need, now) === 0);
  if (ready.length > 0) return { ready, waitMs: 0, daily: false };
  const waits = candidates.map((m) => waitFor(quotas[m], need, now));
  return {
    ready: [],
    waitMs: Math.max(1000, Math.min(...waits)),
    daily: candidates.every((m) => quotas[m]?.daily === true),
  };
}

/** Folds a response's rate-limit headers into the model's quota. */
export function recordHeaders(q: ModelQuota | undefined, info: RateLimitInfo): ModelQuota {
  const next: ModelQuota = { updatedAt: info.updatedAt };
  const remainingTokens = info.remainingTokens ?? q?.remainingTokens;
  const limitTokens = info.limitTokens ?? q?.limitTokens;
  const remainingRequests = info.remainingRequests ?? q?.remainingRequests;
  const requestsResetAt = info.requestsResetAt ?? q?.requestsResetAt;
  if (remainingTokens !== undefined) next.remainingTokens = remainingTokens;
  if (limitTokens !== undefined) next.limitTokens = limitTokens;
  if (remainingRequests !== undefined) next.remainingRequests = remainingRequests;
  if (requestsResetAt !== undefined) next.requestsResetAt = requestsResetAt;
  return next;
}

/** Marks a model as unusable for `seconds` (after a 429, or an unavailable model). */
export function block(q: ModelQuota | undefined, seconds: number, daily: boolean, now: number): ModelQuota {
  return { ...(q ?? {}), blockedUntil: now + seconds * 1000, daily, updatedAt: q?.updatedAt ?? now };
}
