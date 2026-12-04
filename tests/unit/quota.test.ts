import { describe, expect, it } from 'vitest';
import { availableTokens, block, planModels, recordHeaders, waitFor, type QuotaMap } from '../../src/background/quota.ts';

const A = 'openai/gpt-oss-120b';
const B = 'openai/gpt-oss-20b';
const C = 'qwen/qwen3.8-27b';
const NOW = 1_000_000;

describe('per-model quota', () => {
  it('treats an unknown model as ready', () => {
    expect(availableTokens(undefined, NOW)).toBe(Infinity);
    expect(waitFor(undefined, 3000, NOW)).toBe(0);
  });

  it('refills the minute budget over time', () => {
    const q = recordHeaders(undefined, { updatedAt: NOW, remainingTokens: 1000, limitTokens: 8000 });
    expect(availableTokens(q, NOW)).toBe(1000);
    expect(availableTokens(q, NOW + 30_000)).toBe(5000);
    expect(availableTokens(q, NOW + 120_000)).toBe(8000);
    expect(waitFor(q, 3000, NOW)).toBe(15_000);
    expect(waitFor(q, 3000, NOW + 15_000)).toBe(0);
  });

  it('lets a request bigger than a whole minute through to Groq', () => {
    const q = recordHeaders(undefined, { updatedAt: NOW, remainingTokens: 0, limitTokens: 6000 });
    expect(waitFor(q, 7000, NOW)).toBe(0);
  });

  it('waits for the daily request window when it is used up', () => {
    const q = recordHeaders(undefined, { updatedAt: NOW, remainingTokens: 8000, remainingRequests: 0, requestsResetAt: NOW + 600_000 });
    expect(waitFor(q, 1000, NOW)).toBe(600_000);
  });

  it('keeps earlier figures when a response lacks headers', () => {
    const q = recordHeaders(recordHeaders(undefined, { updatedAt: NOW, remainingTokens: 4000, limitTokens: 8000 }), { updatedAt: NOW + 1000 });
    expect(q.limitTokens).toBe(8000);
    expect(q.remainingTokens).toBe(4000);
  });
});

describe('planModels', () => {
  it('keeps the preferred order and skips models without room', () => {
    const quotas: QuotaMap = {
      [A]: recordHeaders(undefined, { updatedAt: NOW, remainingTokens: 500, limitTokens: 8000 }),
      [B]: recordHeaders(undefined, { updatedAt: NOW, remainingTokens: 7000, limitTokens: 8000 }),
    };
    expect(planModels([A, B, C], quotas, 2500, NOW).ready).toEqual([B, C]);
  });

  it('skips a model blocked by a 429 until the block ends', () => {
    const quotas: QuotaMap = { [A]: block(undefined, 20, false, NOW) };
    expect(planModels([A, B], quotas, 2000, NOW).ready).toEqual([B]);
    expect(planModels([A, B], quotas, 2000, NOW + 21_000).ready).toEqual([A, B]);
  });

  it('reports the shortest wait when every model is busy', () => {
    const quotas: QuotaMap = { [A]: block(undefined, 30, false, NOW), [B]: block(undefined, 12, false, NOW) };
    const plan = planModels([A, B], quotas, 2000, NOW);
    expect(plan.ready).toEqual([]);
    expect(plan.waitMs).toBe(12_000);
    expect(plan.daily).toBe(false);
  });

  it('says when only daily limits are left', () => {
    const quotas: QuotaMap = { [A]: block(undefined, 3600, true, NOW), [B]: block(undefined, 7200, true, NOW) };
    const plan = planModels([A, B], quotas, 2000, NOW);
    expect(plan.daily).toBe(true);
    expect(plan.waitMs).toBe(3_600_000);
  });
});
