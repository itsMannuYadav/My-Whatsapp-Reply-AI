import { afterEach, describe, expect, it } from 'vitest';
import { chat, listModels, looksLikeGroqKey, parseDuration, readRateLimit, setFetch } from '../../src/background/groq.ts';
import { BusError } from '../../src/shared/messages.ts';

type Call = { url: string; body: Record<string, unknown> | null };

function mockFetch(responses: (() => Response)[]): Call[] {
  const calls: Call[] = [];
  let i = 0;
  setFetch(async (input, init) => {
    calls.push({ url: String(input), body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
    const next = responses[Math.min(i++, responses.length - 1)];
    if (!next) throw new Error('no response');
    return next();
  });
  return calls;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): (() => Response) => () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const ok = (content: string, headers: Record<string, string> = {}): (() => Response) =>
  json(200, { model: 'openai/gpt-oss-120b', choices: [{ message: { content } }], usage: { total_tokens: 321 } }, headers);

const REQ = { model: 'openai/gpt-oss-120b', messages: [{ role: 'user' as const, content: 'hi' }], temperature: 0.8, maxTokens: 100, schema: { name: 's', strict: true, schema: {} } };

afterEach(() => setFetch((...args) => fetch(...args)));

describe('parsing helpers', () => {
  it('parses Groq durations', () => {
    expect(parseDuration('7.66s')).toBeCloseTo(7.66);
    expect(parseDuration('2m59.56s')).toBeCloseTo(179.56);
    expect(parseDuration('120ms')).toBeCloseTo(0.12);
    expect(parseDuration('12')).toBe(12);
    expect(parseDuration(null)).toBeUndefined();
  });

  it('reads rate-limit headers', () => {
    const info = readRateLimit(
      new Headers({ 'x-ratelimit-remaining-requests': '998', 'x-ratelimit-limit-requests': '1000', 'x-ratelimit-reset-tokens': '6s' }),
      1000,
    );
    expect(info).toMatchObject({ remainingRequests: 998, limitRequests: 1000, tokensResetAt: 7000 });
  });

  it('recognises Groq keys', () => {
    expect(looksLikeGroqKey('gsk_abcdefghijklmnopqrstuvwxyz123456')).toBe(true);
    expect(looksLikeGroqKey('sk-abc')).toBe(false);
  });
});

describe('chat', () => {
  it('sends strict JSON schema and low reasoning effort to GPT-OSS', async () => {
    const calls = mockFetch([ok('{"replies":[]}', { 'x-ratelimit-remaining-requests': '50' })]);
    const res = await chat('gsk_x', REQ);
    expect(res.totalTokens).toBe(321);
    expect(res.rateLimit.remainingRequests).toBe(50);
    expect(calls[0]?.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(calls[0]?.body).toMatchObject({ response_format: { type: 'json_schema' }, reasoning_effort: 'low', include_reasoning: false });
  });

  it('falls back from json_schema to json_object when the output fails validation', async () => {
    const calls = mockFetch([json(400, { error: { code: 'json_validate_failed', message: 'Failed to validate JSON' } }), ok('{"replies":[]}')]);
    await chat('gsk_x', REQ);
    expect((calls[1]?.body?.response_format as { type: string }).type).toBe('json_object');
  });

  it('drops unsupported reasoning parameters and retries', async () => {
    const calls = mockFetch([json(400, { error: { message: 'property include_reasoning is unsupported' } }), ok('{}')]);
    await chat('gsk_x', { ...REQ, model: 'some/new-model', schema: undefined } as never);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.body).not.toHaveProperty('include_reasoning');
  });

  it('reports rate limits with a retry time', async () => {
    mockFetch([json(429, { error: { message: 'Rate limit reached on tokens per minute (TPM). Please try again in 7.5s.' } }, { 'retry-after': '8' })]);
    const err = await chat('gsk_x', REQ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BusError);
    expect((err as BusError).code).toBe('RATE_LIMIT');
    expect((err as BusError).retryAfter).toBe(8);
    expect((err as BusError).daily).toBe(false);
  });

  it('flags the daily limit so the model can be skipped for longer', async () => {
    mockFetch([json(429, { error: { message: 'Rate limit reached on requests per day (RPD): Limit 1000, Used 1000. Please try again in 1m26.4s.' } })]);
    const err = (await chat('gsk_x', REQ).catch((e: unknown) => e)) as BusError;
    expect(err.code).toBe('RATE_LIMIT');
    expect(err.daily).toBe(true);
    expect(err.retryAfter).toBe(87);
    expect(err.toJSON().daily).toBe(true);
  });

  it('maps auth and retired-model errors', async () => {
    mockFetch([json(401, { error: { message: 'Invalid API Key' } })]);
    expect(((await chat('gsk_x', REQ).catch((e: unknown) => e)) as BusError).code).toBe('INVALID_KEY');
    mockFetch([json(404, { error: { code: 'model_decommissioned', message: 'The model has been decommissioned' } })]);
    expect(((await chat('gsk_x', REQ).catch((e: unknown) => e)) as BusError).code).toBe('MODEL');
  });

  it('retries once on a server error', async () => {
    const calls = mockFetch([json(503, { error: { message: 'unavailable' } }), ok('{}')]);
    await chat('gsk_x', REQ);
    expect(calls).toHaveLength(2);
  });
});

describe('listModels', () => {
  it('keeps chat models, recommended first', async () => {
    mockFetch([
      json(200, {
        data: [
          { id: 'whisper-large-v3', active: true },
          { id: 'zeta/other-model', active: true },
          { id: 'openai/gpt-oss-20b', active: true },
          { id: 'openai/gpt-oss-120b', active: true },
          { id: 'openai/gpt-oss-safeguard-20b', active: true },
          { id: 'old/model', active: false },
          { id: 'allam-2-7b', active: true, context_window: 4096 },
        ],
      }),
    ]);
    const { models } = await listModels('gsk_x');
    expect(models.map((m) => m.id)).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'zeta/other-model']);
  });
});
