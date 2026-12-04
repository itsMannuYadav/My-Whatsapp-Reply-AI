/**
 * Minimal Groq client (OpenAI-compatible REST API) for the service worker.
 *
 * Robustness, in order of how often it matters on the free tier:
 *   - 429: reads retry-after / x-ratelimit-reset-* and reports when to retry.
 *   - Rate-limit headers are surfaced so the UI can show remaining quota.
 *   - Unsupported optional parameters (strict JSON schema, reasoning controls) are dropped and the
 *     request retried, so a model Groq adds or changes later still works.
 *   - Retired/unknown models raise MODEL so the caller can fall back to another model.
 *   - 5xx and network blips get one quick retry; every request has a timeout.
 */
import { GROQ_API_BASE, LIMITS, NON_CHAT_MODEL, RECOMMENDED_MODELS, STRICT_JSON_MODELS } from '../shared/constants.ts';
import { BusError } from '../shared/messages.ts';
import type { ChatTurn } from '../shared/prompt.ts';
import type { ModelInfo, RateLimitInfo } from '../shared/types.ts';

export interface ChatRequest {
  model: string;
  messages: ChatTurn[];
  temperature: number;
  maxTokens: number;
  /** JSON schema for strict structured output; JSON-object mode is used when the model lacks it. */
  schema?: { name: string; strict: boolean; schema: unknown };
}

export interface ChatResponse {
  content: string;
  model: string;
  totalTokens: number;
  /** Token breakdown as Groq reports it (reasoning tokens are part of completion tokens). */
  usage: { prompt: number; completion: number; reasoning: number };
  rateLimit: RateLimitInfo;
}

type JsonMode = 'schema' | 'object' | 'none';

/** "2m59.56s", "7.66s", "120ms" → seconds. */
export function parseDuration(value: string | null): number | undefined {
  if (!value) return undefined;
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let total = 0;
  let matched = false;
  for (const m of value.matchAll(re)) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === 'h' ? n * 3600 : m[2] === 'm' ? n * 60 : m[2] === 'ms' ? n / 1000 : n;
  }
  if (!matched) {
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return total;
}

function num(v: string | null): number | undefined {
  if (v === null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function readRateLimit(headers: Headers, now = Date.now()): RateLimitInfo {
  const info: RateLimitInfo = { updatedAt: now };
  const rr = num(headers.get('x-ratelimit-remaining-requests'));
  const lr = num(headers.get('x-ratelimit-limit-requests'));
  const rt = num(headers.get('x-ratelimit-remaining-tokens'));
  const lt = num(headers.get('x-ratelimit-limit-tokens'));
  const reset = parseDuration(headers.get('x-ratelimit-reset-tokens'));
  const resetRequests = parseDuration(headers.get('x-ratelimit-reset-requests'));
  if (rr !== undefined) info.remainingRequests = rr;
  if (lr !== undefined) info.limitRequests = lr;
  if (rt !== undefined) info.remainingTokens = rt;
  if (lt !== undefined) info.limitTokens = lt;
  if (reset !== undefined) info.tokensResetAt = now + reset * 1000;
  if (resetRequests !== undefined) info.requestsResetAt = now + resetRequests * 1000;
  return info;
}

interface GroqErrorBody {
  error?: { message?: string; type?: string; code?: string; failed_generation?: string };
}

async function errorBody(res: Response): Promise<GroqErrorBody> {
  try {
    return (await res.json()) as GroqErrorBody;
  } catch {
    return {};
  }
}

export function isDailyLimit(message: string): boolean {
  return /per day|\bRPD\b|\bTPD\b|requests per day|tokens per day/i.test(message);
}

function friendlyRateLimit(seconds: number | undefined, message: string): BusError {
  const daily = isDailyLimit(message);
  const wait = seconds !== undefined ? Math.max(1, Math.ceil(seconds)) : daily ? 3600 : 20;
  return new BusError({
    code: 'RATE_LIMIT',
    message: daily
      ? "You've reached Groq's free daily limit for this model. Try again later, or pick another model in settings."
      : 'Groq’s free per-minute limit is cooling down.',
    retryAfter: wait,
    ...(daily ? { daily } : {}),
  });
}

let fetchImpl: typeof fetch = (...args) => fetch(...args);
/** Test hook. */
export function setFetch(impl: typeof fetch): void {
  fetchImpl = impl;
}

async function request(path: string, key: string, init: RequestInit & { timeoutMs?: number }): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? LIMITS.requestTimeoutMs);
  try {
    return await fetchImpl(`${GROQ_API_BASE}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new BusError({ code: 'TIMEOUT', message: 'Groq took too long to answer. Try again.' });
    }
    throw new BusError({ code: 'NETWORK', message: "Couldn't reach Groq. Check your internet connection." });
  } finally {
    clearTimeout(timer);
  }
}

function modelName(id: string): string {
  const known = RECOMMENDED_MODELS.find((m) => m.id === id);
  if (known) return known.name;
  const base = id.split('/').pop() ?? id;
  return base
    .replace(/[-_]/g, ' ')
    .replace(/\b(\w)/g, (c) => c.toUpperCase())
    .replace(/\bOss\b/, 'OSS')
    .replace(/\bGpt\b/, 'GPT');
}

/** Lists chat models available to this key, recommended ones first. Also validates the key. */
export async function listModels(key: string): Promise<{ models: ModelInfo[]; latencyMs: number }> {
  const started = performance.now();
  const res = await request('/models', key, { method: 'GET', timeoutMs: 12_000 });
  const latencyMs = Math.round(performance.now() - started);
  if (res.status === 401 || res.status === 403) {
    throw new BusError({ code: 'INVALID_KEY', message: 'Groq rejected this API key. Check that you copied the whole key.' });
  }
  if (res.status === 429) throw friendlyRateLimit(parseDuration(res.headers.get('retry-after')), '');
  if (!res.ok) throw new BusError({ code: 'SERVER', message: `Groq returned an error (${res.status}). Try again in a moment.` });
  const body = (await res.json()) as { data?: { id: string; active?: boolean; context_window?: number }[] };
  // Models with a small context window (e.g. Allam's 4K) can't fit a reply prompt plus its answer.
  const live = (body.data ?? []).filter(
    (m) => m.active !== false && !NON_CHAT_MODEL.test(m.id) && (m.context_window === undefined || m.context_window >= 8192),
  );
  const liveIds = new Set(live.map((m) => m.id));
  const recommended = RECOMMENDED_MODELS.filter((m) => liveIds.has(m.id));
  const others: ModelInfo[] = live
    .filter((m) => !RECOMMENDED_MODELS.some((r) => r.id === m.id))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((m) => ({
      id: m.id,
      name: modelName(m.id),
      recommended: false,
      ...(m.context_window ? { contextWindow: m.context_window } : {}),
    }));
  return { models: [...recommended, ...others], latencyMs };
}

function body(req: ChatRequest, mode: JsonMode, extras: boolean): Record<string, unknown> {
  const b: Record<string, unknown> = {
    model: req.model,
    messages: req.messages,
    temperature: req.temperature,
    max_completion_tokens: req.maxTokens,
    stream: false,
  };
  if (mode === 'schema' && req.schema) b.response_format = { type: 'json_schema', json_schema: req.schema };
  else if (mode === 'object') b.response_format = { type: 'json_object' };
  if (extras) {
    // Reasoning models: keep thinking short (fast, cheap on quota) and out of the answer.
    if (/gpt-oss/i.test(req.model)) {
      b.reasoning_effort = 'low';
      b.include_reasoning = false;
    } else if (/qwen/i.test(req.model)) {
      b.reasoning_format = 'hidden';
    }
  }
  return b;
}

function nextMode(mode: JsonMode): JsonMode {
  return mode === 'schema' ? 'object' : 'none';
}

/** One chat completion with automatic downgrades for unsupported options. */
export async function chat(key: string, req: ChatRequest): Promise<ChatResponse> {
  let mode: JsonMode = req.schema && STRICT_JSON_MODELS.has(req.model) ? 'schema' : 'object';
  let extras = true;
  let serverRetries = 1;

  for (let attempt = 0; attempt < 6; attempt++) {
    let res: Response;
    try {
      res = await request('/chat/completions', key, { method: 'POST', body: JSON.stringify(body(req, mode, extras)) });
    } catch (err) {
      if (err instanceof BusError && err.code === 'NETWORK' && serverRetries-- > 0) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw err;
    }
    const rateLimit = readRateLimit(res.headers);

    if (res.ok) {
      const data = (await res.json()) as {
        model?: string;
        choices?: { message?: { content?: string | null } }[];
        usage?: {
          total_tokens?: number;
          prompt_tokens?: number;
          completion_tokens?: number;
          completion_tokens_details?: { reasoning_tokens?: number };
        };
      };
      const usage = {
        prompt: data.usage?.prompt_tokens ?? 0,
        completion: data.usage?.completion_tokens ?? 0,
        reasoning: data.usage?.completion_tokens_details?.reasoning_tokens ?? 0,
      };
      const content = data.choices?.[0]?.message?.content ?? '';
      if (!content.trim()) {
        // Reasoning used the whole budget or the model returned nothing: retry once without JSON constraints.
        if (mode !== 'none') {
          mode = nextMode(mode);
          continue;
        }
        throw new BusError({ code: 'BAD_OUTPUT', message: 'The model returned an empty answer. Try again.' });
      }
      return { content, model: data.model ?? req.model, totalTokens: data.usage?.total_tokens ?? 0, usage, rateLimit };
    }

    const err = await errorBody(res);
    const message = err.error?.message ?? '';
    const code = err.error?.code ?? '';

    if (res.status === 401 || res.status === 403) {
      throw new BusError({ code: 'INVALID_KEY', message: 'Groq rejected your API key. Update it in settings.' });
    }
    if (res.status === 429) {
      const after = parseDuration(res.headers.get('retry-after')) ?? parseDuration(/try again in ([\dhms.]+)/i.exec(message)?.[1] ?? null);
      throw friendlyRateLimit(after, message);
    }
    if (res.status === 404 || code === 'model_not_found' || code === 'model_decommissioned' || /decommissioned|does not exist|not found/i.test(message)) {
      throw new BusError({ code: 'MODEL', message: `The model "${req.model}" is not available on Groq any more.` });
    }
    if (res.status === 413 || code === 'context_length_exceeded' || /too large|reduce the length|context length/i.test(message)) {
      throw new BusError({ code: 'INVALID', message: 'This conversation is too long for one request. Lower "Messages of context" in settings.' });
    }
    if (res.status === 400) {
      // Model produced invalid JSON for the schema: relax the constraint and try again.
      if (code === 'json_validate_failed' || /json|schema|response_format/i.test(message)) {
        if (mode !== 'none') {
          mode = nextMode(mode);
          continue;
        }
        if (err.error?.failed_generation) {
          return {
            content: err.error.failed_generation,
            model: req.model,
            totalTokens: 0,
            usage: { prompt: 0, completion: 0, reasoning: 0 },
            rateLimit,
          };
        }
      }
      if (extras && /reasoning|include_reasoning|unsupported|not supported|unknown parameter|property/i.test(message)) {
        extras = false;
        continue;
      }
      if (extras) {
        extras = false;
        continue;
      }
      throw new BusError({ code: 'SERVER', message: message || 'Groq could not process this request.' });
    }
    if (res.status >= 500 && serverRetries-- > 0) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    throw new BusError({ code: 'SERVER', message: `Groq is having trouble right now (${res.status}). Try again shortly.` });
  }
  throw new BusError({ code: 'SERVER', message: 'Groq could not process this request.' });
}

/** Cheap structural check before a network round-trip. */
export function looksLikeGroqKey(key: string): boolean {
  return /^gsk_[A-Za-z0-9]{20,}$/.test(key.trim());
}
