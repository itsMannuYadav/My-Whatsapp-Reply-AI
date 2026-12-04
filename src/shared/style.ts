/**
 * Local, deterministic analysis of how the user texts. Runs on-device over the user's own
 * messages; the numbers feed the prompt ("Me usually writes ~6 words, 60% Hinglish, rarely
 * ends with a full stop") and the style dashboard in settings.
 */
import type { EditPrefs, SelfDescription, StyleStats } from './types.ts';
import {
  classifyLanguage,
  detectSelfGender,
  extractEmojis,
  HINDI_WORDS,
  SHORT_FORMS,
  stripEmojis,
  tokenize,
  wordCount,
} from './text.ts';

const STOPWORDS = new Set(
  `a an the and or but if then so to of in on at by for with from up down out over is am are was were be been
  being have has had do does did i me my mine you your yours he him his she her it its we us our they them their
  this that these those what which who whom when where why how all any both each few more most other some such no
  not only own same than too very can will just should now there here also about into as get got im i'm it's dont
  don't its ok okay yes yeah hi hey hello hai ka ki ke ko se pe hu ho tha thi na bhi toh aur ye wo yeh woh kya
  mai main mein mera meri mere tu tum aap hum h hn haan nahi nhi`
    .split(/\s+/)
    .filter(Boolean),
);

const LAUGHS: readonly [string, RegExp][] = [
  ['hahaha', /\b(?:ha){2,}h?\b/gi],
  ['hehe', /\b(?:he){2,}\b/gi],
  ['lol', /\blo+l\b/gi],
  ['lmao', /\blma+o+\b/gi],
  ['😂', /😂/gu],
  ['🤣', /🤣/gu],
  ['xD', /\bxd+\b/gi],
];

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] ?? 0;
  const b = sorted[hi] ?? a;
  return a + (b - a) * (pos - lo);
}

function topN<T>(counts: Map<T, number>, n: number, min = 1): T[] {
  return [...counts.entries()]
    .filter(([, c]) => c >= min)
    .sort((x, y) => y[1] - x[1])
    .slice(0, n)
    .map(([k]) => k);
}

function bump<T>(map: Map<T, number>, key: T, by = 1): void {
  map.set(key, (map.get(key) ?? 0) + by);
}

const round = (n: number, digits = 2): number => Number(n.toFixed(digits));

/** Computes style statistics from the user's own messages. Returns null when there is nothing to learn from. */
export function computeStyleStats(messages: readonly string[]): StyleStats | null {
  const texts = messages.map((m) => m.trim()).filter((m) => m.length > 0);
  if (texts.length === 0) return null;

  const words: number[] = [];
  const emojiCounts = new Map<string, number>();
  const laughCounts = new Map<string, number>();
  const shortCounts = new Map<string, number>();
  const wordDocs = new Map<string, number>();
  const openerCounts = new Map<string, number>();
  const lang = { english: 0, hinglish: 0, hindiRoman: 0, devanagari: 0, other: 0 };
  let classified = 0;
  let withEmoji = 0;
  let letterStart = 0;
  let lowerStart = 0;
  let period = 0;
  let question = 0;
  let exclaim = 0;
  let ellipsis = 0;
  let multiLine = 0;
  let elongated = 0;

  for (const text of texts) {
    words.push(wordCount(text));
    const emojis = extractEmojis(text);
    if (emojis.length > 0) withEmoji++;
    for (const e of emojis) bump(emojiCounts, e);

    const plain = stripEmojis(text);
    const first = plain.match(/\p{L}/u)?.[0];
    if (first !== undefined && /[A-Za-z]/.test(first)) {
      letterStart++;
      if (first === first.toLowerCase()) lowerStart++;
    }
    if (/[^.]\.$/.test(plain) || plain === '.') period++;
    if (plain.includes('?')) question++;
    if (plain.includes('!')) exclaim++;
    if (/\.{3,}|…/.test(plain)) ellipsis++;
    if (text.includes('\n')) multiLine++;
    if (/\b\p{L}*(\p{L})\1{2,}\p{L}*\b/u.test(plain) && !/\bw{3}\b/i.test(plain)) elongated++;

    for (const [name, re] of LAUGHS) {
      const hits = text.match(re)?.length ?? 0;
      if (hits > 0) bump(laughCounts, name, hits);
    }

    const kind = classifyLanguage(text);
    if (kind !== null) {
      lang[kind === 'indic' || kind === 'otherRoman' ? 'other' : kind]++;
      classified++;
    }

    const tokens = tokenize(plain);
    const opener = tokens[0];
    if (opener !== undefined && tokens.length > 1) bump(openerCounts, opener);
    const seen = new Set<string>();
    for (const t of tokens) {
      if (SHORT_FORMS.has(t)) bump(shortCounts, t);
      if (seen.has(t)) continue;
      seen.add(t);
      if (t.length < 2 || /^\d+$/.test(t) || STOPWORDS.has(t)) continue;
      bump(wordDocs, t);
    }
  }

  const n = texts.length;
  const sortedWords = [...words].sort((a, b) => a - b);
  const avg = words.reduce((s, w) => s + w, 0) / n;
  const minDocs = Math.max(2, Math.round(n * 0.01));
  const total = Math.max(1, classified);

  return {
    sampleSize: n,
    avgWords: round(avg, 1),
    medianWords: round(quantile(sortedWords, 0.5), 1),
    p25Words: round(quantile(sortedWords, 0.25), 1),
    p75Words: round(quantile(sortedWords, 0.75), 1),
    emojiRate: round(withEmoji / n),
    topEmojis: topN(emojiCounts, 8),
    lowercaseStart: round(letterStart === 0 ? 0 : lowerStart / letterStart),
    endsWithPeriod: round(period / n),
    questionRate: round(question / n),
    exclaimRate: round(exclaim / n),
    ellipsisRate: round(ellipsis / n),
    multiLineRate: round(multiLine / n),
    elongationRate: round(elongated / n),
    language: {
      english: round(lang.english / total),
      hinglish: round(lang.hinglish / total),
      hindiRoman: round(lang.hindiRoman / total),
      devanagari: round(lang.devanagari / total),
      other: round(lang.other / total),
    },
    selfGender: detectSelfGender(texts),
    laugh: topN(laughCounts, 1, 2)[0] ?? null,
    shortForms: topN(shortCounts, 12, 2),
    signatureWords: topN(wordDocs, 14, minDocs),
    openers: topN(openerCounts, 6, Math.max(2, Math.round(n * 0.02))),
  };
}

const pct = (x: number): string => `${Math.round(x * 100)}%`;

/** Human-readable language mix, e.g. "mostly Hinglish (romanised Hindi + English)". */
export function describeLanguage(stats: StyleStats): string {
  const { english, hinglish, hindiRoman, devanagari, other = 0 } = stats.language;
  const roman = hinglish + hindiRoman;
  if (devanagari >= 0.4) return `often Hindi in Devanagari script (${pct(devanagari)})`;
  if (other >= 0.35) return `mostly an Indian language other than Hindi (${pct(other)}), in Latin or its own script: copy its words and spellings from Me's messages exactly`;
  if (roman >= 0.5) return `mostly Hinglish: romanised Hindi mixed with English (${pct(roman)} of messages)`;
  if (roman >= 0.2) return `mix of English (${pct(english)}) and Hinglish (${pct(roman)})`;
  return `mostly English (${pct(english)})`;
}

/** Bullet list of measured habits for the prompt. Only states what the data supports. */
export function describeStats(stats: StyleStats): string[] {
  const lines: string[] = [];
  const lo = Math.max(1, Math.round(stats.p25Words));
  const hi = Math.max(lo, Math.round(stats.p75Words));
  lines.push(`Length: usually ${lo}–${hi} words (median ${Math.round(stats.medianWords)}).`);
  lines.push(`Language: ${describeLanguage(stats)}.`);
  if (stats.lowercaseStart >= 0.7) lines.push('Starts messages in lowercase; does not bother with capitals.');
  else if (stats.lowercaseStart <= 0.2) lines.push('Capitalises the first letter of messages.');
  if (stats.endsWithPeriod <= 0.1) lines.push('Almost never ends a message with a full stop.');
  else if (stats.endsWithPeriod >= 0.5) lines.push('Usually ends messages with a full stop.');
  if (stats.emojiRate >= 0.45)
    lines.push(`Uses emojis a lot (${pct(stats.emojiRate)} of messages), favourites: ${stats.topEmojis.slice(0, 5).join(' ')}.`);
  else if (stats.emojiRate >= 0.12)
    lines.push(`Uses emojis sometimes (${pct(stats.emojiRate)} of messages)${stats.topEmojis.length ? `, mostly ${stats.topEmojis.slice(0, 4).join(' ')}` : ''}.`);
  else lines.push('Rarely uses emojis.');
  if (stats.laugh) lines.push(`Laughs with "${stats.laugh}".`);
  if (stats.exclaimRate >= 0.3) lines.push('Uses exclamation marks often.');
  if (stats.ellipsisRate >= 0.15) lines.push('Often trails off with "..."');
  if (stats.elongationRate >= 0.08) lines.push('Stretches words for emphasis (e.g. "sooo", "yesss").');
  if (stats.multiLineRate >= 0.25) lines.push('Sometimes writes on several lines in one message.');
  if (stats.shortForms.length > 0) lines.push(`Short forms/slang Me actually uses: ${stats.shortForms.slice(0, 10).join(', ')}.`);
  if (stats.signatureWords.length > 0) lines.push(`Characteristic words: ${stats.signatureWords.slice(0, 10).join(', ')}.`);
  return lines;
}

/** Bullet list from the onboarding self-description (used before there is enough real data). */
export function describeSelf(self: SelfDescription): string[] {
  const lines: string[] = [];
  const language: Record<SelfDescription['language'], string> = {
    auto: '',
    hinglish: 'Texts in Hinglish (romanised Hindi mixed with English).',
    english: 'Texts in English.',
    hindi: 'Texts in Hindi.',
  };
  if (language[self.language]) lines.push(language[self.language]);
  lines.push(
    { none: 'Does not use emojis.', some: 'Uses an emoji now and then.', lots: 'Loves emojis.' }[self.emoji],
  );
  lines.push(
    {
      short: 'Keeps messages short and quick.',
      medium: 'Writes medium-length messages.',
      long: 'Writes longer, detailed messages.',
    }[self.length],
  );
  if (self.vibes.length > 0) lines.push(`Personality in chats: ${self.vibes.join(', ')}.`);
  if (self.notes.trim()) lines.push(`In their own words: ${self.notes.trim()}`);
  return lines;
}

/** Rules learned from how the user corrected earlier suggestions. */
export function describeEditPrefs(prefs: EditPrefs): string[] {
  const lines: string[] = [];
  if (prefs.edits < 2) return lines;
  const share = (n: number): number => n / prefs.edits;
  if (prefs.lengthRatio <= 0.8) lines.push(`Make replies shorter: Me trims suggestions to about ${pct(prefs.lengthRatio)} of their length.`);
  else if (prefs.lengthRatio >= 1.25) lines.push('Me tends to make suggestions longer; a bit more detail is welcome.');
  if (share(prefs.periodRemoved) >= 0.3) lines.push('Do not end replies with a full stop.');
  if (share(prefs.periodAdded) >= 0.3) lines.push('End sentences with proper punctuation.');
  if (share(prefs.emojiRemoved) >= 0.3) lines.push('Use fewer emojis than you think.');
  if (share(prefs.emojiAdded) >= 0.3) lines.push('Add an emoji where it fits; Me often adds one.');
  if (share(prefs.lowercased) >= 0.3) lines.push('Write in lowercase.');
  if (share(prefs.capitalized) >= 0.3) lines.push('Capitalise properly.');
  const subs = Object.entries(prefs.substitutions)
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  for (const [pair] of subs) {
    const [from, to] = pair.split('→');
    if (from && to) lines.push(`Write "${to}", not "${from}".`);
  }
  return lines;
}

/** 0–100: how much the extension has to go on. Drives the "style strength" meter. */
export function styleStrength(corpusSize: number, hasGuide: boolean, edits: number, hasSelf: boolean): number {
  const corpus = Math.min(1, Math.log10(1 + corpusSize) / Math.log10(1 + 600)); // 600 messages ≈ full marks
  const score = corpus * 70 + (hasGuide ? 15 : 0) + Math.min(10, edits) + (hasSelf ? 5 : 0);
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function strengthLabel(score: number): string {
  if (score >= 80) return 'Knows you well';
  if (score >= 55) return 'Getting there';
  if (score >= 25) return 'Learning';
  return 'Just met you';
}

/** True when a word is romanised Hindi (exported for the dashboard). */
export function isHindiWord(word: string): boolean {
  return HINDI_WORDS.has(word.toLowerCase());
}
