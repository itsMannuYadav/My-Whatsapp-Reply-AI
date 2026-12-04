/**
 * Turning model output into clean suggestions. Models occasionally wrap JSON in prose or code
 * fences, return two options instead of three, or prefix replies with "Me:" — all handled here.
 */
import type { StyleGuideParts } from './prompt.ts';
import type { Suggestion } from './types.ts';
import { canonical, hash } from './text.ts';

/** Extracts the first balanced JSON object from text that may contain other prose. */
export function extractJson(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to scanning
  }
  const start = trimmed.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(trimmed.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** Strips artefacts models add around a reply. */
export function cleanReply(text: string): string {
  let t = text.trim();
  t = t.replace(/^(?:option\s*\d+\s*[:.)-]\s*|\d+\s*[.)]\s+|[-•*]\s+)/i, '');
  t = t.replace(/^(?:me|reply|you)\s*:\s*/i, '');
  // Matching wrapping quotes only (keep quotes that are part of the message).
  const pairs: [string, string][] = [['"', '"'], ['“', '”'], ["'", "'"]];
  for (const [open, close] of pairs) {
    if (t.length > 1 && t.startsWith(open) && t.endsWith(close) && !t.slice(1, -1).includes(open)) {
      t = t.slice(1, -1).trim();
    }
  }
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

function cleanLabel(label: unknown, index: number): string {
  const l = typeof label === 'string' ? label.trim().replace(/^["']|["']$/g, '') : '';
  if (!l) return `Option ${index + 1}`;
  return l.length > 24 ? `${l.slice(0, 23).trimEnd()}…` : l;
}

export interface ParsedReplies {
  understanding: string;
  suggestions: Suggestion[];
}

/** Parses the model's answer. Returns null when no usable reply can be recovered. */
export function parseReplies(content: string, requestId = ''): ParsedReplies | null {
  const json = extractJson(content);
  let understanding = '';
  let raw: { label?: unknown; text?: unknown }[];

  if (json && typeof json === 'object') {
    const obj = json as Record<string, unknown>;
    if (typeof obj.understanding === 'string') understanding = obj.understanding.trim();
    const list = Array.isArray(obj.replies) ? obj.replies : Array.isArray(obj.suggestions) ? obj.suggestions : [];
    raw = list.map((item) =>
      typeof item === 'string' ? { text: item } : item && typeof item === 'object' ? (item as { label?: unknown; text?: unknown }) : {},
    );
  } else {
    // Plain-text fallback: numbered or bulleted lines.
    raw = content
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => /^(?:\d+[.)]|[-•*]|option\s*\d)/i.test(l))
      .map((l) => ({ text: l }));
  }

  const seen = new Set<string>();
  const suggestions: Suggestion[] = [];
  raw.forEach((item, i) => {
    if (typeof item.text !== 'string') return;
    const text = cleanReply(item.text);
    const key = canonical(text).toLowerCase();
    if (!text || seen.has(key) || text.length > 1500) return;
    seen.add(key);
    suggestions.push({ id: hash(`${requestId}|${i}|${text}`), label: cleanLabel(item.label, suggestions.length), text });
  });
  if (suggestions.length === 0) return null;
  return {
    understanding: understanding.length > 120 ? `${understanding.slice(0, 119)}…` : understanding,
    suggestions: suggestions.slice(0, 3),
  };
}

export function parseStyleGuide(content: string): StyleGuideParts | null {
  const json = extractJson(content);
  if (!json || typeof json !== 'object') return null;
  const obj = json as Record<string, unknown>;
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const parts: StyleGuideParts = {
    summary: typeof obj.summary === 'string' ? obj.summary : '',
    traits: strings(obj.traits),
    phrases: strings(obj.phrases),
    avoid: strings(obj.avoid),
  };
  if (!parts.summary && parts.traits.length === 0) return null;
  return parts;
}

export interface SummaryParts {
  gist: string[];
  forYou: string[];
  todo: string[];
}

/** Parses a "Catch me up" answer; null when it has nothing usable. */
export function parseSummary(content: string): SummaryParts | null {
  const json = extractJson(content);
  if (!json || typeof json !== 'object') return null;
  const obj = json as Record<string, unknown>;
  const list = (v: unknown, max: number): string[] =>
    (Array.isArray(v) ? v : [])
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.replace(/\s+/g, ' ').trim())
      .filter((x) => x.length > 0 && !/^(none|nothing|n\/a|-)\.?$/i.test(x))
      .map((x) => (x.length > 220 ? `${x.slice(0, 219)}…` : x))
      .slice(0, max);
  const parts = { gist: list(obj.gist, 5), forYou: list(obj.forYou, 6), todo: list(obj.todo, 5) };
  return parts.gist.length + parts.forYou.length + parts.todo.length > 0 ? parts : null;
}
