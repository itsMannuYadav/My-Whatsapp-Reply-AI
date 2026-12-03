/**
 * Parser for WhatsApp's own "Export chat → Without media" .txt files (Android and iPhone, 12/24h,
 * day-first or month-first dates). Parsing happens entirely in the settings page; nothing is
 * uploaded. The result becomes (their message → my reply) examples for style learning.
 */
import { makeExample } from './learning.ts';
import type { Example } from './types.ts';

export interface ExportMessage {
  sender: string;
  text: string;
  ts: number;
}

export interface ParsedExport {
  messages: ExportMessage[];
  participants: { name: string; count: number }[];
  /** The contact named in the file name ("WhatsApp Chat with Rahul.txt"), if any. */
  contactHint: string | null;
  /** Lines skipped as media, deleted messages or system notices. */
  skipped: number;
}

const HEADER =
  /^[\u200E\u200F\uFEFF]*\[?(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:[-–]\s*)?(.*)$/;
const SENDER = /^([^:\n]{1,60}?):\s?([\s\S]*)$/;
const IGNORED =
  /^(?:<media omitted>|<attached: [^>]*>|[\w\s]*omitted|this message was deleted|you deleted this message|null|missed (?:voice|video|group voice|group video) call.*|waiting for this message.*|live location shared|location: https?:\/\/\S+|\(file attached\).*)$/i;

interface RawEntry {
  a: number;
  b: number;
  y: number;
  h: number;
  min: number;
  s: number;
  ampm: string | undefined;
  rest: string;
}

function toTs(e: RawEntry, dayFirst: boolean): number {
  let year = e.y;
  let first = e.a;
  let second = e.b;
  // ISO-like exports put the year first (2026-12-03).
  if (e.a > 31) {
    year = e.a;
    first = e.y;
    second = e.b;
    dayFirst = true;
  }
  if (year < 100) year += 2000;
  const day = dayFirst ? first : second;
  const month = dayFirst ? second : first;
  let hour = e.h;
  if (e.ampm) {
    const pm = /^p/i.test(e.ampm);
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  const d = new Date(year, month - 1, day, hour, e.min, e.s);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

export function parseChatExport(raw: string, fileName?: string): ParsedExport {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const entries: RawEntry[] = [];
  for (const line of lines) {
    const m = HEADER.exec(line);
    if (m) {
      entries.push({
        a: Number(m[1]),
        b: Number(m[2]),
        y: Number(m[3]),
        h: Number(m[4]),
        min: Number(m[5]),
        s: Number(m[6] ?? 0),
        ampm: m[7],
        rest: m[8] ?? '',
      });
    } else if (entries.length > 0) {
      const last = entries[entries.length - 1] as RawEntry;
      last.rest += `\n${line}`;
    }
  }

  // Decide the date order for the whole file: a first component above 12 means day-first.
  let dayFirst = true;
  if (entries.some((e) => e.b > 12 && e.a <= 12)) dayFirst = false;
  if (entries.some((e) => e.a > 12 && e.a <= 31)) dayFirst = true;

  const messages: ExportMessage[] = [];
  const counts = new Map<string, number>();
  let skipped = 0;
  for (const e of entries) {
    const sm = SENDER.exec(e.rest);
    if (!sm) {
      skipped++; // system notice ("Messages and calls are end-to-end encrypted…")
      continue;
    }
    const sender = (sm[1] ?? '').replace(/[\u200E\u200F\u202A-\u202E]/g, '').trim();
    let text = (sm[2] ?? '').replace(/[\u200E\u200F]/g, '').replace(/\s*<This message was edited>\s*$/i, '').trim();
    if (!sender || !text || IGNORED.test(text)) {
      skipped++;
      continue;
    }
    if (text.length > 1200) text = text.slice(0, 1200);
    messages.push({ sender, text, ts: toTs(e, dayFirst) });
    counts.set(sender, (counts.get(sender) ?? 0) + 1);
  }

  const participants = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((x, y) => y.count - x.count);
  const hint = fileName ? /WhatsApp Chat (?:with|-)\s*(.+?)(?:\s*\(\d+\))?(?:\.txt)?$/i.exec(fileName)?.[1]?.trim() ?? null : null;
  return { messages, participants, contactHint: hint, skipped };
}

/** Best guess at which participant is the user: anyone who is not the contact in the file name. */
export function guessMe(parsed: ParsedExport): string | null {
  const { participants, contactHint } = parsed;
  if (participants.length === 0) return null;
  if (contactHint) {
    const other = participants.find((p) => p.name.toLowerCase() !== contactHint.toLowerCase());
    if (other && participants.some((p) => p.name.toLowerCase() === contactHint.toLowerCase())) return other.name;
  }
  return null;
}

/** Turns an export into examples of how `me` replies. */
export function exportToExamples(parsed: ParsedExport, me: string, chatKey: string): Example[] {
  const out: Example[] = [];
  const msgs = parsed.messages;
  msgs.forEach((m, i) => {
    if (m.sender !== me) return;
    const ctx: string[] = [];
    for (let j = i - 1; j >= 0 && ctx.length < 2; j--) {
      const prev = msgs[j];
      if (prev === undefined || prev.sender === me) break;
      ctx.unshift(prev.text);
    }
    out.push(makeExample(chatKey, ctx.join('\n'), m.text, 'import', `import:${m.ts}:${m.text}`, m.ts || Date.now()));
  });
  return out;
}
