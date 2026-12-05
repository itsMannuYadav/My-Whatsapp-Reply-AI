/**
 * Prompt construction. Everything the model knows about the user comes from here:
 *   style guide (AI-written, user-editable) + measured habits + rules learned from edits
 *   + relationship notes + real replies the user wrote to similar messages
 *   + the recent conversation.
 * The prompt is kept inside a token budget so several requests a minute fit Groq's free tier
 * (8,000 tokens per minute per model).
 */
import { LIMITS, toneInfo } from './constants.ts';
import { PLACEHOLDER_NOTE, maskPII } from './privacy.ts';
import { describeEditPrefs, describeSelf, describeStats } from './style.ts';
import type {
  ChatMessage,
  ChatSnapshot,
  ChatSummary,
  ContactProfile,
  EditPrefs,
  Example,
  LanguagePref,
  LengthPref,
  Quote,
  ReplyTarget,
  StyleProfile,
  Tone,
} from './types.ts';
import { detectAddressedGender, detectSelfGender, estimateTokens, isEmojiOnly, truncate } from './text.ts';

export interface ChatTurn {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ReplyPromptInput {
  snapshot: ChatSnapshot;
  tone: Tone;
  guidance: string;
  language: LanguagePref;
  replyLength: LengthPref;
  contextMessages: number;
  maskPII: boolean;
  profile: StyleProfile;
  editPrefs: EditPrefs;
  contact: ContactProfile | null;
  examples: readonly Example[];
  /** "Catch me up" summary of this chat, when Me asked for one recently. */
  summary?: ChatSummary | null;
  tokenBudget?: number;
}

export interface BuiltPrompt {
  messages: ChatTurn[];
  estimatedTokens: number;
  /** Conversation messages that made it into the prompt. */
  contextCount: number;
  /** Me's gender as the prompt states it (null: unknown or kept neutral), for settleSelfGender. */
  gender: 'female' | 'male' | null;
}

export const REPLY_SCHEMA = {
  name: 'reply_suggestions',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      understanding: { type: 'string' },
      replies: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            text: { type: 'string' },
          },
          required: ['label', 'text'],
          additionalProperties: false,
        },
      },
    },
    required: ['understanding', 'replies'],
    additionalProperties: false,
  },
} as const;

export const SUMMARY_SCHEMA = {
  name: 'chat_summary',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      gist: { type: 'array', items: { type: 'string' } },
      forYou: { type: 'array', items: { type: 'string' } },
      todo: { type: 'array', items: { type: 'string' } },
    },
    required: ['gist', 'forYou', 'todo'],
    additionalProperties: false,
  },
} as const;

export const STYLE_SCHEMA = {
  name: 'style_guide',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      traits: { type: 'array', items: { type: 'string' } },
      phrases: { type: 'array', items: { type: 'string' } },
      avoid: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'traits', 'phrases', 'avoid'],
    additionalProperties: false,
  },
} as const;

const LANGUAGE_RULE: Record<LanguagePref, string> = {
  auto: 'Language: write in the language, script and mix this chat already uses — Me\'s own messages here first, otherwise theirs, otherwise Me\'s examples. That can be Hinglish, Tanglish, Banglish or any Indian language typed in Latin letters, or a native script (देवनागरी, বাংলা, தமிழ், ਗੁਰਮੁਖੀ, తెలుగు…). Never translate or switch script. Gujarati, Marathi, Bengali, Punjabi, Tamil and the rest are not Hindi: keep their own words and grammar (aavish, chhe; yeto, ahe; ache) and don\'t slip into Hindi. Copy Me\'s spellings (nhi, kr, h).',
  hinglish: 'Language: Hinglish — romanised Hindi mixed with English, in Latin script, spelled the way Me spells it.',
  english: 'Language: English, in Me\'s own casual style.',
  hindi: 'Language: Hindi. Use Devanagari unless Me\'s examples are in romanised Hindi.',
};

const LENGTH_RULE: Record<LengthPref, string> = {
  auto: 'Length: as long as Me would normally write here. Short chat messages, not essays.',
  short: 'Length: very short — one quick line, at most ~10 words.',
  medium: 'Length: one or two sentences.',
  long: 'Length: a few sentences with some detail.',
};

const GENDER_RULE = {
  female: 'Me is a woman: when Me speaks about herself in Hindi, Urdu, Punjabi or Marathi use feminine forms (main aa rahi hu, karungi, thak gayi; mi yete).',
  male: 'Me is a man: when Me speaks about himself in Hindi, Urdu, Punjabi or Marathi use masculine forms (main aa raha hu, karunga, thak gaya; mi yeto).',
  unknown: 'Me\'s gender is unknown: in Hindi-type languages (Devanagari too) never give Me a gendered verb (not raha/rahi, karunga/karungi, gaya/gayi), nor both with a slash; rephrase ("kar denge", "abhi nikalte hain", "pakka", "done").',
} as const;

/** Native scripts a chat can be written in, for the script hint (Latin is the fallback). */
const SCRIPTS: readonly [name: string, re: RegExp][] = [
  ['Devanagari (देवनागरी)', /[ऀ-ॿ]/],
  ['Bengali-Assamese script (বাংলা)', /[ঀ-৿]/],
  ['Gurmukhi (ਗੁਰਮੁਖੀ)', /[਀-੿]/],
  ['Gujarati script (ગુજરાતી)', /[઀-૿]/],
  ['Odia script (ଓଡ଼ିଆ)', /[଀-୿]/],
  ['Tamil script (தமிழ்)', /[஀-௿]/],
  ['Telugu script (తెలుగు)', /[ఀ-౿]/],
  ['Kannada script (ಕನ್ನಡ)', /[ಀ-೿]/],
  ['Malayalam script (മലയാളം)', /[ഀ-ൿ]/],
];
const LATIN = 'Latin letters';

function scriptOf(text: string): string | null {
  // Media and privacy placeholders ("[photo]", "[number]") are written by the extension, not typed.
  const typed = text.replace(/\[[^\]]*\]/g, ' ');
  for (const [name, re] of SCRIPTS) if (re.test(typed)) return name;
  return /\p{Script=Latin}{2,}/u.test(typed) ? LATIN : null;
}

/** The script most of these messages use (two thirds of the last six that have one), or null. */
function mainScript(texts: readonly string[]): string | null {
  const seen = texts.map(scriptOf).filter((s): s is string => s !== null).slice(-6);
  const counts = new Map<string, number>();
  for (const s of seen) counts.set(s, (counts.get(s) ?? 0) + 1);
  for (const [script, n] of counts) if (n * 3 >= seen.length * 2) return script;
  return null;
}

/**
 * Words only Hindi uses, in Latin letters or Devanagari: Marathi ("ahe", "kay"), Bengali ("ki",
 * "ache") and Punjabi ("hai", "rahe ne", "hun") don't, so a Hindi example given to those chats
 * can't pull them into Hindi. (Punjabi in Gurmukhi and Marathi in Devanagari share none of these.)
 */
const HINDI_MARKER = /(?:^|[^\p{L}\p{M}])(?:hain|hoon|kya|mujhe|tumhe|aapko|dijiye|kijiye|bhejiye|karenge|karoge|karega|karegi|hoga|hogi|kyunki|है|हैं|हूँ|हूं|क्या|रहा|रही|रहे|गया|गई|दें|करें|कीजिए|दीजिए|भेजिए|तुम्हारी|तुम्हारा|आपको)(?![\p{L}\p{M}])/iu;

/**
 * Spells out which script the replies go in, following the language rule's order (Me's own
 * messages here, then theirs), so a chat in Devanagari or Tamil isn't answered in Latin letters
 * just because the rules' examples are romanised.
 */
export function scriptHint(messages: readonly { fromMe: boolean; text: string }[]): string {
  const mine = mainScript(messages.filter((m) => m.fromMe).map((m) => m.text));
  const theirs = mainScript(messages.filter((m) => !m.fromMe).map((m) => m.text));
  // Replies are in Latin letters anyway when the whole chat is: saying so only costs tokens.
  if (mine && (mine !== LATIN || (theirs && theirs !== LATIN))) return ` In this chat Me writes in ${mine}: write the replies in ${mine} too.`;
  return !mine && theirs && theirs !== LATIN ? ` This chat is written in ${theirs}: write the replies in ${theirs} too.` : '';
}

/** Media placeholders written by the WhatsApp reader (see content/wa.ts). */
const MEDIA = /^(?:\[forwarded\]\s*)?\[(?:photo|video|voice message|sticker|gif|document|audio|location|contact|poll|view once)\]$/i;
const REACTION_MEDIA = /^(?:\[forwarded\]\s*)?\[(?:sticker|gif)\]$/i;
const GREETING =
  /\[forwarded\]|\b(?:good\s?(?:morning|night|evening)|gm|gn|happy\s+\w+|eid\s+mubarak|merry\s+christmas|jai\s+shri|jai\s+mata|radhe\s+radhe|ram\s+ram|sat\s+sri\s+akal|shubh|subh|namaste|namaskar|vanakkam|congrat\w*|bless\w*)\b|🙏|🌞|🌸|🌹|🪔/i;

/** Bad news: a death, illness, accident or loss. */
const SAD = new RegExp(
  [
    'passed away', 'expired', 'died', 'death', 'funeral', 'cremation', 'condolences?',
    'nahi rahe', 'nhi rahe', 'nahi rahi', 'guzar ga\\w*', 'chal bas\\w*', 'antim sanskar', 'shraddhanjali', 'rip',
    'hospital', 'admitted', 'icu', 'accident', 'cancer', 'surgery', 'miscarriage', 'breakup', 'divorce',
    'नहीं रहे', 'नहीं रही', 'निधन', 'देहांत', 'गुज़र', 'गुजर', 'अस्पताल',
  ]
    .map((w) => (/^[a-z]/.test(w) ? '\\b' + w + '\\b' : w))
    .join('|'),
  'i',
);

function speaker(m: ChatMessage, isGroup: boolean): string {
  if (m.fromMe) return 'Me';
  if (isGroup && m.sender) return m.sender.replace(/[\r\n:]/g, ' ').slice(0, 30);
  return 'Them';
}

/** How text shown to the user (the panel's "understanding", Catch me up) names people: never "Me" or "Them". */
function readerNaming(snapshot: ChatSnapshot): string {
  const name = contactName(snapshot);
  return name ? `say "you" for Me and "${name}" for Them` : 'say "you" for Me';
}

/** The other person's name in a one-to-one chat, safe to quote in the prompt ('' in groups). */
function contactName(snapshot: Pick<ChatSnapshot, 'chatName' | 'isGroup'>): string {
  return snapshot.isGroup ? '' : snapshot.chatName.replace(/["\r\n<>]/g, ' ').trim().slice(0, 40);
}

const YOU_VERB: Record<string, string> = { is: 'are', was: 'were', has: 'have', does: 'do' };

/**
 * Text the model wrote using the prompts' labels ("Me", "Them"), made to read naturally to the
 * user: "you", and the contact's name in a one-to-one chat. Only the capitalised labels change, so
 * Hinglish "me" ("Meet me recordings") is left alone.
 */
export function forReader(text: string, chat: Pick<ChatSnapshot, 'chatName' | 'isGroup'>): string {
  const name = contactName(chat);
  let t = text
    .replace(/\bMe's\b/g, 'your')
    .replace(/\bMe (is|was|has|does)\b/g, (_m, v: string) => `you ${YOU_VERB[v] ?? v}`)
    .replace(/\bMe (want|need|ask|say|think|know|owe|plan|promise|agree|like|seem)s\b/g, 'you $1')
    .replace(/\bMe ([a-z]+ing)\b/g, "you're $1")
    .replace(/\bMe\b/g, 'you');
  if (name) t = t.replace(/\bThem's\b/g, `${name}'s`).replace(/\bThem\b/g, name);
  return t.replace(/(^|[.!?]\s+)you\b/g, (_m, p: string) => `${p}You`);
}

/** forReader for a Catch me up answer; in "Who: what they want" only the who is a label. */
export function summaryForReader<T extends { gist: string[]; forYou: string[]; todo: string[] }>(parts: T, chat: Pick<ChatSnapshot, 'chatName' | 'isGroup'>): T {
  const ask = (s: string): string => {
    const at = s.indexOf(': ');
    return at > 0 && at <= 40 ? `${forReader(s.slice(0, at), chat)}${s.slice(at)}` : s;
  };
  return { ...parts, gist: parts.gist.map((s) => forReader(s, chat)), forYou: parts.forYou.map(ask), todo: parts.todo.map((s) => forReader(s, chat)) };
}

function clean(text: string, mask: boolean): string {
  const t = text.replace(/\s+\n/g, '\n').trim();
  return mask ? maskPII(t) : t;
}

/** A message chosen for the prompt, how many messages were left out right before it, and how much it matters. */
export interface ContextItem {
  m: ChatMessage;
  skipped: number;
  /** 3: must stay (newest, the picked message); 2: older but aimed at Me or in the picked thread; 1: ordinary. */
  priority: number;
}

function quoteSpeaker(q: Quote, isGroup: boolean): string {
  if (q.fromMe) return 'Me';
  if (isGroup) return (q.sender ?? 'someone').replace(/[\r\n:"]/g, ' ').slice(0, 30);
  return 'Them';
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches any of Me's names as a whole word, with or without an @. */
function namesPattern(names: readonly string[]): RegExp | null {
  const usable = names.map((n) => n.trim()).filter((n) => n.length >= 2);
  if (usable.length === 0) return null;
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])@?(?:${usable.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

/** A message from someone else aimed at Me: it replies to Me, or uses one of Me's names. */
export function addressedToMe(m: ChatMessage, names: readonly string[] | RegExp | null): boolean {
  if (m.fromMe) return false;
  if (m.quote?.fromMe) return true;
  const re = names instanceof RegExp || names === null ? names : namesPattern(names);
  return re !== null && re.test(m.text);
}

function sameMessage(a: string, b: string): boolean {
  const x = a.replace(/\s+/g, ' ').trim().toLowerCase();
  const y = b.replace(/\s+/g, ' ').trim().toLowerCase();
  return x.length > 0 && y.length > 0 && (x === y || (y.length >= 16 && x.startsWith(y.slice(0, 60))) || (x.length >= 16 && y.startsWith(x.slice(0, 60))));
}

/** Where the picked message is among the messages read, or -1 when it isn't. */
function targetIndex(messages: readonly ChatMessage[], target: ReplyTarget): number {
  if (target.id) {
    const i = messages.findIndex((m) => m.id === target.id);
    if (i >= 0) return i;
  }
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as ChatMessage;
    if (m.fromMe === target.fromMe && sameMessage(m.text, target.text)) return i;
  }
  return -1;
}

/** WhatsApp's ids decide when both have one (two messages can start alike); otherwise the text does. */
function sameTarget(a: ReplyTarget, b: ReplyTarget): boolean {
  if (a.id && b.id) return a.id === b.id;
  return a.fromMe === b.fromMe && sameMessage(a.text, b.text);
}

/**
 * What Me is replying to: the messages picked in Reply AI plus the one picked with WhatsApp's Reply,
 * without duplicates, in chat order when `messages` are given (ones older than those come first).
 */
export function replyTargets(s: { picked?: readonly ReplyTarget[] | undefined; replyTo?: ReplyTarget | undefined }, messages: readonly ChatMessage[] = []): ReplyTarget[] {
  const out: ReplyTarget[] = [];
  for (const t of [...(s.picked ?? []), ...(s.replyTo ? [s.replyTo] : [])]) {
    if (t.text.trim() && !out.some((o) => sameTarget(o, t))) out.push(t);
  }
  if (messages.length === 0) return out;
  const at = new Map(out.map((t) => [t, targetIndex(messages, t)]));
  return out.map((t, i) => ({ t, i })).sort((a, b) => (at.get(a.t) ?? -1) - (at.get(b.t) ?? -1) || a.i - b.i).map((x) => x.t);
}

/**
 * Which messages the model sees. A reply often needs more than the last few messages: the newest
 * ones always go in, plus the message(s) Me picked to reply to with what was said around them and
 * the replies in their threads, plus older messages aimed at Me (by name, @mention or replying to
 * Me) with Me's answer, so a busy group's chatter doesn't push out what matters to Me.
 */
export function pickContext(
  messages: readonly ChatMessage[],
  opts: { keep: number; target?: ReplyTarget | undefined; targets?: readonly ReplyTarget[]; names: readonly string[] },
): ContextItem[] {
  const n = messages.length;
  const prio = new Map<number, number>();
  const want = (i: number, p: number): void => {
    if (i >= 0 && i < n) prio.set(i, Math.max(prio.get(i) ?? 0, p));
  };
  const keep = Math.max(1, opts.keep);
  for (let i = Math.max(0, n - keep); i < n; i++) want(i, i >= n - 4 ? 3 : 1);
  const targets = opts.targets ?? (opts.target ? [opts.target] : []);
  // One picked message brings a few around it; several bring one either side each.
  const [before, after] = targets.length > 1 ? [1, 1] : [3, 2];
  for (const target of targets) {
    const t = targetIndex(messages, target);
    if (t < 0) continue;
    for (let i = t - before; i <= t + after; i++) want(i, i === t ? 3 : 2);
    const picked = messages[t] as ChatMessage;
    messages.forEach((m, i) => {
      if (i > t && m.quote && sameMessage(m.quote.text, picked.text)) want(i, 2);
    });
  }
  const names = namesPattern(opts.names);
  let older = 0;
  for (let i = n - keep - 1; i >= 0 && older < 8; i--) {
    const m = messages[i] as ChatMessage;
    if (!addressedToMe(m, names)) continue;
    want(i, 2);
    if (messages[i + 1]?.fromMe) want(i + 1, 2);
    older++;
  }
  let prev = -1;
  return [...prio.keys()]
    .sort((a, b) => a - b)
    .map((i) => {
      const item = { m: messages[i] as ChatMessage, skipped: prev < 0 ? 0 : i - prev - 1, priority: prio.get(i) ?? 1 };
      prev = i;
      return item;
    });
}

/** Drops the oldest, least important messages until `fits` says the prompt fits (keeping at least 2). */
function trimContext(items: readonly ContextItem[], fits: (items: readonly ContextItem[]) => boolean): ContextItem[] {
  let out = items.map((x) => ({ ...x }));
  for (const level of [1, 2, 3]) {
    while (out.length > 2 && !fits(out)) {
      const i = out.findIndex((x) => x.priority <= level);
      if (i < 0) break;
      const next = out[i + 1];
      if (next && i > 0) next.skipped += (out[i] as ContextItem).skipped + 1;
      else if (next) next.skipped = 0;
      out = [...out.slice(0, i), ...out.slice(i + 1)];
    }
  }
  return out;
}

/**
 * The conversation as the model sees it. The messages being answered are kept nearly whole; older
 * ones are shortened (long forwards in family groups would otherwise eat the free quota), only the
 * newest message keeps its time, replies show what they reply to, and gaps say how much is left out.
 */
function formatConversation(snapshot: ChatSnapshot, items: readonly ContextItem[], mask: boolean, marks: ReadonlyMap<string, string> = new Map()): string {
  const msgs = items.map((x) => x.m);
  const firstPending = msgs.length - pendingMessages(msgs).length;
  const lines: string[] = [];
  items.forEach(({ m, skipped }, i) => {
    if (skipped > 0) lines.push(`(… ${skipped} message${skipped === 1 ? '' : 's'} not shown …)`);
    const last = i === items.length - 1;
    const time = last && m.time ? `[${m.time}] ` : '';
    const max = i >= firstPending ? 600 : 180;
    const quote = m.quote ? ` (↩ ${quoteSpeaker(m.quote, snapshot.isGroup)}: "${truncate(clean(m.quote.text, mask), 90).replace(/\n/g, ' ')}")` : '';
    const mark = m.id ? marks.get(m.id) : undefined;
    const picked = mark ? `   ← ${mark}` : '';
    lines.push(`${time}${speaker(m, snapshot.isGroup)}${quote}: ${truncate(clean(m.text, mask), max)}${picked}`);
  });
  return lines.join('\n');
}

/** Questions and requests in the messages being answered ("kab aa rahe ho? aur ticket book kiya?" is 2). */
const ASK_WORD =
  /\b(?:kya|kab|kaha|kahan|kidhar|kaise|kaisa|kaisi|kitne|kitna|kaun|kyu|kyun|when|where|what|how|why|which|who|can you|could you|will you|are you|do you|did you|have you|send|bhej\w*|bata\w*|bolo)\b/i;
export function countAsks(texts: readonly string[]): number {
  return texts.reduce((sum, t) => sum + Math.max((t.match(/\?/g) ?? []).length, ASK_WORD.test(t) ? 1 : 0), 0);
}

function formatExamples(examples: readonly Example[], mask: boolean, isGroup: boolean): string {
  return examples
    .map((ex) => {
      const reply = truncate(clean(ex.reply, mask), 240).replace(/\n/g, ' ⏎ ');
      if (!ex.context) return `• Me: ${reply}`;
      const ctx = truncate(clean(ex.context, mask), 140).replace(/\n/g, ' / ');
      return `• ${isGroup ? 'Someone' : 'Them'}: ${ctx}\n  Me: ${reply}`;
    })
    .join('\n');
}

/** The messages being answered: everything from others after Me's last message. */
export function pendingMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as ChatMessage;
    if (m.fromMe) break;
    out.unshift(m);
  }
  return out;
}

/** What kind of message is being answered, for the situational rules. */
export function pendingKind(messages: readonly ChatMessage[]): MessageKind {
  return kindOf(pendingMessages(messages).map((m) => m.text));
}

export type MessageKind = 'sad' | 'reaction' | 'greeting' | 'media' | 'text' | 'none';

function kindOf(raw: readonly string[]): MessageKind {
  const texts = raw.map((t) => t.trim()).filter(Boolean);
  if (texts.length === 0) return 'none';
  if (texts.some((t) => SAD.test(t))) return 'sad';
  if (texts.every((t) => isEmojiOnly(t) || REACTION_MEDIA.test(t))) return 'reaction';
  if (texts.some((t) => GREETING.test(t))) return 'greeting';
  if (texts.every((t) => MEDIA.test(t))) return 'media';
  return 'text';
}

export function buildReplyPrompt(input: ReplyPromptInput): BuiltPrompt {
  const budget = input.tokenBudget ?? LIMITS.promptTokens;
  const { snapshot, profile, contact } = input;
  const mask = input.maskPII;
  const tone = toneInfo(input.tone);

  const sys: string[] = [];
  sys.push(
    'You ghost-write WhatsApp replies AS the user, called "Me". They must be indistinguishable from what Me really sends: same language mix, script, spelling, slang, casing, punctuation, emoji habits and length. Copy Me\'s quirks, not "proper" writing.',
  );

  const guide = profile.guide.trim();
  if (guide) sys.push(`## Me's texting style\n${truncate(guide, LIMITS.guideChars)}`);

  const habits = profile.stats && profile.stats.sampleSize >= 25 ? describeStats(profile.stats) : [];
  const selfLines = !profile.stats || profile.stats.sampleSize < 80 ? describeSelf(profile.self) : [];
  if (habits.length > 0) sys.push(`## Measured from ${profile.stats?.sampleSize ?? 0} of Me's real messages\n- ${habits.join('\n- ')}`);
  if (selfLines.length > 0) sys.push(`## How Me describes their texting\n- ${selfLines.join('\n- ')}`);

  const editRules = describeEditPrefs(input.editPrefs);
  if (editRules.length > 0) sys.push(`## Corrections Me made to earlier suggestions (follow strictly)\n- ${editRules.join('\n- ')}`);

  if (contact && (contact.relationship.trim() || contact.notes.trim())) {
    const rel = contact.relationship.trim() ? `${snapshot.chatName} is Me's ${contact.relationship.trim()}.` : '';
    sys.push(`## About this chat\n${[rel, contact.notes.trim()].filter(Boolean).join(' ')}`);
  }

  // Gender: Me's own words in this chat and the chosen examples first, the whole corpus second.
  const myTexts = [...snapshot.messages.filter((m) => m.fromMe).map((m) => m.text), ...input.examples.map((e) => e.reply)];
  // Then, in a one-to-one chat, how they address Me ("kaisi ho", "kab aaogi").
  const theirTexts = snapshot.isGroup
    ? []
    : [...snapshot.messages.filter((m) => !m.fromMe).map((m) => m.text), ...input.examples.filter((e) => e.chatKey === snapshot.chatKey).map((e) => e.context)];
  // Me's own choice in settings wins; "neutral" means never gendered.
  const chosen = profile.self.gender;
  const gender =
    chosen === 'female' || chosen === 'male'
      ? chosen
      : chosen === 'neutral'
        ? null
        : (detectSelfGender(myTexts) ?? detectAddressedGender(theirTexts) ?? profile.stats?.selfGender ?? null);

  // The messages Me picked to reply to (in Reply AI, or with WhatsApp's Reply) are what the options
  // answer: one is "Replying to", several are answered together.
  const targets = replyTargets(snapshot, snapshot.messages);
  const target = targets.length === 1 ? targets[0] : undefined;
  const several = targets.length > 1 ? targets : [];
  const theirTargets = targets.filter((t) => !t.fromMe);
  const names = (profile.self.names ?? []).map((n) => n.trim()).filter((n) => n.length >= 2).slice(0, 6);
  // In a group, what was asked of Me since Me last wrote comes first, however much chatter followed.
  const forMe = targets.length === 0 && snapshot.isGroup ? pendingMessages(snapshot.messages).filter((m) => addressedToMe(m, names)).slice(-4) : [];
  const kind =
    targets.length > 0
      ? kindOf((theirTargets.length > 0 ? theirTargets : targets).map((t) => t.text))
      : forMe.length > 0
        ? kindOf(forMe.map((m) => m.text))
        : pendingKind(snapshot.messages);
  const picked = pickContext(snapshot.messages, { keep: input.contextMessages, targets, names });
  const hasMedia = [...picked.map((x) => x.m.text), ...targets.map((t) => t.text)].some((t) => MEDIA.test(t.trim()));
  // What is being asked of Me: the picked message(s), or what came in since Me last wrote (in a
  // group, only what is aimed at Me).
  const asked =
    targets.length > 0
      ? theirTargets.map((t) => t.text)
      : snapshot.isGroup
        ? forMe.map((m) => m.text)
        : pendingMessages(snapshot.messages).map((m) => m.text);

  if (input.summary && (input.summary.gist.length > 0 || input.summary.forYou.length > 0)) {
    const s = input.summary;
    const lines = [...s.gist, ...s.forYou.map((f) => `Asked of Me: ${f}`), ...s.todo.map((t) => `Plan/to-do: ${t}`)].map((l) => truncate(clean(l, mask), 200));
    while (lines.length > 1 && estimateTokens(lines.join('\n')) > LIMITS.summaryInPromptTokens) lines.pop();
    sys.push(`## Earlier in this chat (a summary Me asked for; use it for context, don't repeat it)\n- ${lines.join('\n- ')}`);
  }

  const rules = [
    'Write ONLY as Me. Never mention AI, never explain, no quotes around replies, no "Me:" prefix.',
    several.length > 0
      ? 'Me picked several messages to reply to (listed below under "Picked messages"): all 3 options must reply to ALL of them together, in one message: answer every question or request in them, react to the rest, and treat what Me\'s own picked messages say as the facts to go on. Messages Me did not pick are only context: never answer them or bring their topics in, even the newest ones.'
      : target
      ? 'Me picked one specific message to reply to (shown below after "Replying to"): all 3 options must answer THAT message, even if newer messages came after it, and must not bring those newer topics in. Use the rest of the chat only as context.'
      : forMe.length > 0
        ? 'Group chat: someone asked Me directly (listed below under "Asked of Me"). All 3 options must answer that, even though other chatter came after it; don\'t join the side conversations.'
        : snapshot.isGroup
          ? 'Group chat: reply to the latest message(s) aimed at Me (by name, @mention or replying to Me) or at the whole group; ignore side conversations between others.'
          : 'Reply to the latest message(s) from Them, using the whole conversation for context.',
    input.language === 'auto' ? LANGUAGE_RULE.auto + scriptHint(snapshot.messages) : LANGUAGE_RULE[input.language],
    GENDER_RULE[gender ?? 'unknown'],
    'Address people the way this chat does (aap/ji vs tu/tum, Mama ji, Didi, Sir, bhai) and keep that respect level.',
    LENGTH_RULE[input.replyLength],
    `Tone: ${tone.instruction}`,
    'Give exactly 3 options that differ in intent, not rephrasings. Each is one WhatsApp message, labelled with 1–3 English words saying what that option does here.',
    'Never invent facts Me hasn\'t given in this chat: shared memories, names, plans, or numbers like marks, prices, dates, times and slots. Say such things vaguely in words instead ("achhe aaye", "details baad me", "shaam tak", "dinner se pehle", "thoda late", "jo bacha ho"). Never write blanks or symbols like [time], ~ or ___ in place of a detail — Me edits before sending.',
    'Never assume anyone\'s religion, caste or community: use religious words only if this chat already does ("dua", "bhagwan" and 🙏 are everyday words, not a sign of a religion).',
    'Keep it kind and safe; never write anything hateful, sexual with minors, or that helps cause harm.',
  ];
  if (kind === 'sad') {
    rules.push(
      'This is sad news (a loss, illness or accident): all 3 options must be gentle and supportive (comfort, offer help, check in softly). No jokes, teasing, questions about details, or laughing/party emoji.',
    );
  } else if (kind === 'reaction') {
    rules.push(
      'They replied with only emoji or a sticker, and an emoji deserves an emoji: every option must contain emoji, and at least 2 must be emoji only (1–4 emoji that react fittingly); the third may add 1–3 words.',
    );
  } else if (kind === 'greeting') {
    rules.push('This is a greeting, wish, blessing or forward: reply briefly and warmly (thank them or return the wish; 🙏 ❤️ fit). Don\'t debate it or quiz them about it.');
  }
  if (countAsks(asked) >= 2) {
    rules.push(
      'They asked several things: every option must answer all of them in one message, in order, each part short (vague where Me must fill in a detail). Don\'t answer just one.',
    );
  }
  if (names.length > 0) {
    rules.push(`Me is called ${names.join(', ')}: messages that use these names or @mention them are meant for Me.`);
  }
  if (picked.some((x) => x.m.quote)) {
    rules.push('"(↩ X: "…")" after a name means that message replies to that earlier message of X; follow these threads.');
  }
  if (hasMedia) {
    rules.push('[photo], [video], [voice message], [sticker] and similar are media Me can see but you can\'t: react naturally without guessing what is in them.');
  }
  if (mask) rules.push(PLACEHOLDER_NOTE);
  sys.push(`## Rules\n- ${rules.join('\n- ')}`);
  sys.push(
    '## Output\nJSON only: {"understanding": "<what they want or what is going on, max 12 words, English>", "replies": [{"label": "...", "text": "..."}, {"label": "...", "text": "..."}, {"label": "...", "text": "..."}]}',
  );

  let systemText = sys.join('\n\n');

  const targetLine = target
    ? `Replying to ${target.fromMe ? "Me's own earlier message" : speaker({ id: '', fromMe: false, text: '', sender: target.sender ?? 'someone' }, snapshot.isGroup)}: "${truncate(clean(target.text, mask), 600)}"`
    : '';

  const forMeBlock =
    forMe.length > 0
      ? `Asked of Me (not answered yet, oldest first):\n${forMe.map((m) => `- ${speaker(m, true)}: "${truncate(clean(m.text, mask), 300)}"`).join('\n')}`
      : '';

  // Several picked messages: each keeps a fair share of ~2,200 characters.
  const each = Math.max(160, Math.min(600, Math.floor(2200 / Math.max(1, several.length))));
  const pickedBlock =
    several.length > 0
      ? `Picked messages (oldest first):\n${several
          .map((t, i) => `${i + 1}. ${speaker({ id: '', fromMe: t.fromMe, text: '', ...(t.sender ? { sender: t.sender } : {}) }, snapshot.isGroup)}: "${truncate(clean(t.text, mask), each)}"`)
          .join('\n')}`
      : '';

  // Where the picked messages are in the conversation.
  const marks = new Map<string, string>();
  targets.forEach((t, i) => {
    const m = snapshot.messages[targetIndex(snapshot.messages, t)];
    if (m?.id) marks.set(m.id, several.length > 0 ? `picked (${i + 1})` : 'Me is replying to this');
  });

  // Models default to masculine Hindi verbs and the rule alone doesn't stop them: in a Hindi chat
  // it is repeated last, with examples (which would pull a Marathi or Bengali chat into Hindi).
  const genderReminder =
    !gender && snapshot.messages.slice(-12).some((m) => HINDI_MARKER.test(m.text))
      ? 'Me\'s gender is unknown: gender-free verbs only ("bhej denge", "भेज देंगे"), never "dunga", "दूँगा" or both forms with a slash.'
      : '';

  // Examples get what is left after the fixed parts and a fair share for the conversation, capped.
  const fixedTokens = estimateTokens(systemText) + estimateTokens(targetLine) + estimateTokens(forMeBlock) + estimateTokens(pickedBlock) + estimateTokens(genderReminder) + 120;
  const convTokensWanted = estimateTokens(formatConversation(snapshot, picked, mask, marks));
  const exampleBudget = Math.max(0, Math.min(LIMITS.exampleTokens, budget - fixedTokens - Math.min(convTokensWanted, 900)));
  const examples: Example[] = [];
  let used = 0;
  for (const ex of input.examples) {
    const size = estimateTokens(ex.reply) + estimateTokens(ex.context) + 8;
    if (used + size > exampleBudget) continue;
    examples.push(ex);
    used += size;
  }
  if (examples.length > 0) {
    systemText += `\n\n## Real replies Me has sent before (match this voice)\n${formatExamples(examples, mask, snapshot.isGroup)}`;
  }

  // Conversation: drop the oldest, least important messages until the whole prompt fits.
  const room = budget - estimateTokens(systemText) - estimateTokens(targetLine) - estimateTokens(forMeBlock) - estimateTokens(pickedBlock) - estimateTokens(genderReminder) - 100;
  const items = trimContext(picked, (xs) => estimateTokens(formatConversation(snapshot, xs, mask, marks)) <= room);
  const conversation = items.map((x) => x.m);

  const user: string[] = [];
  user.push(`Chat: ${snapshot.isGroup ? `group "${snapshot.chatName}"` : 'one-to-one'}`);
  if (items.length > 0) user.push(`Conversation (oldest → newest):\n${formatConversation(snapshot, items, mask, marks)}`);
  if (several.length > 0) {
    user.push(pickedBlock);
    user.push(
      theirTargets.length > 0
        ? `Write 3 options for Me's reply to ${several.length === 2 ? 'both' : `all ${several.length}`} picked messages, in one message, and nothing about the messages Me didn't pick.`
        : 'These are all Me\'s own messages: write 3 options that follow them up, in one message, and nothing about the messages Me didn\'t pick.',
    );
  } else if (target) {
    user.push(targetLine);
    user.push(
      target.fromMe
        ? 'Me is replying to their own earlier message: write 3 options that add to it or follow it up.'
        : "Write 3 options for Me's reply to that message.",
    );
  } else if (forMe.length > 0) {
    user.push(forMeBlock);
    user.push(`Write 3 options for Me's reply to ${forMe.length > 1 ? 'all of that, in one message' : 'that'}.`);
  } else if (conversation.length === 0) {
    user.push('There are no messages yet. Suggest 3 natural ways Me would start this conversation.');
  } else {
    const last = conversation[conversation.length - 1] as ChatMessage;
    user.push(
      last.fromMe
        ? 'Me sent the last message. Suggest 3 natural follow-ups Me might send next (a nudge, a continuation, or a new thought).'
        : 'Write 3 options for what Me replies next.',
    );
  }
  const guidance = input.guidance.trim();
  if (guidance) {
    user.push(`Me wants the reply to say/do this: "${truncate(clean(guidance, false), 300)}". All 3 options must do that, in Me's voice, in different ways.`);
  }
  if (genderReminder) user.push(genderReminder);

  const messages: ChatTurn[] = [
    { role: 'system', content: systemText },
    { role: 'user', content: user.join('\n\n') },
  ];
  return {
    messages,
    estimatedTokens: messages.reduce((s, m) => s + estimateTokens(m.content), 0),
    contextCount: conversation.length,
    gender: gender ?? null,
  };
}

/**
 * "Catch me up": a busy person opens a chat with dozens of messages and wants to know what is going
 * on, what is being asked of them, and what was planned, before they reply.
 */
export function buildSummaryPrompt(input: {
  snapshot: ChatSnapshot;
  names: readonly string[];
  maskPII: boolean;
  tokenBudget?: number;
}): { messages: ChatTurn[]; estimatedTokens: number; count: number } {
  const { snapshot } = input;
  const mask = input.maskPII;
  const names = input.names.map((n) => n.trim()).filter((n) => n.length >= 2).slice(0, 6);
  const budget = input.tokenBudget ?? LIMITS.summaryTokens;
  const unreadAt = snapshot.unreadFrom ? snapshot.messages.findIndex((m) => m.id === snapshot.unreadFrom) : -1;

  const system = [
    'You help a busy person, called "Me", catch up on a WhatsApp chat before replying. Read the conversation and return JSON only: {"gist": [...], "forYou": [...], "todo": [...]}.',
    '- gist: 2–5 short points on what is going on, most important first.',
    `- forYou: every question, request or task aimed at Me that Me hasn't answered yet, as "<who asked>: <what they want from Me, in a few words>" (max 6), e.g. "Riya: is your PPT part done?". Greetings, reactions and news are not asks. ${snapshot.isGroup ? 'In this group only count what is aimed at Me (by name, @mention, replying to Me) or at everyone ("sab log", "everyone", "all").' : 'Here that is whatever they asked after Me last wrote.'} Empty list if nothing.`,
    '- todo: plans, dates, times, deadlines, payments and tasks that came up, with who and when (max 5). Empty list if none.',
    'Short, plain English, at most 18 words a point. Keep names as written. Never invent anything that is not in the chat; say "not decided" when it isn\'t.',
    `The points are read by Me, so ${readerNaming(snapshot)} (e.g. "you said you'd call", not "Me said…").`,
    unreadAt > 0 ? 'Messages after "— unread from here —" are new to Me: focus on them and use the earlier ones as background.' : '',
    names.length > 0 ? `Me is called ${names.join(', ')}.` : '',
    '"(↩ X: "…")" after a name means that message replies to an earlier message of X.',
    mask ? PLACEHOLDER_NOTE : '',
  ]
    .filter(Boolean)
    .join('\n');

  const format = (msgs: readonly ChatMessage[]): string =>
    msgs
      .map((m) => {
        const quote = m.quote ? ` (↩ ${quoteSpeaker(m.quote, snapshot.isGroup)}: "${truncate(clean(m.quote.text, mask), 60).replace(/\n/g, ' ')}")` : '';
        const line = `${speaker(m, snapshot.isGroup)}${quote}: ${truncate(clean(m.text, mask), 220).replace(/\n/g, ' / ')}`;
        return m.id && m.id === snapshot.unreadFrom ? `— unread from here —\n${line}` : line;
      })
      .join('\n');

  // Oldest messages go first when it doesn't fit; the unread ones are what matter.
  let msgs = snapshot.messages;
  const room = budget - estimateTokens(system) - 120;
  while (msgs.length > 10 && estimateTokens(format(msgs)) > room) msgs = msgs.slice(Math.max(1, Math.floor(msgs.length / 12)));
  const user = `Chat: ${snapshot.isGroup ? `group "${snapshot.chatName}"` : `one-to-one with ${snapshot.chatName}`}\n\nConversation (oldest → newest, ${msgs.length} messages):\n${format(msgs)}`;
  const messages: ChatTurn[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  return { messages, estimatedTokens: messages.reduce((s, m) => s + estimateTokens(m.content), 0), count: msgs.length };
}

export function buildStyleAnalysisPrompt(samples: readonly string[], statsLines: readonly string[], mask: boolean): ChatTurn[] {
  const body = samples.map((s) => (mask ? maskPII(s) : s).replace(/\n/g, ' ⏎ ')).join('\n');
  return [
    {
      role: 'system',
      content:
        'You are an expert in personal writing style. From real WhatsApp messages written by one person, write a precise style guide that lets another writer imitate them perfectly. Be concrete and imitable (exact spellings, slang, emoji, casing, punctuation, language mixing, typical length, humour, how they agree/decline/greet). Do not describe the topics they talk about and do not include names, numbers or other personal details. Write the guide in English, quoting their expressions exactly as they write them.',
    },
    {
      role: 'user',
      content: `${samples.length} messages this person sent (one per line, "⏎" marks a line break):\n---\n${body}\n---\n${statsLines.length ? `Measured habits:\n- ${statsLines.join('\n- ')}\n\n` : ''}Return JSON only: {"summary": "<2 sentences on their overall texting voice>", "traits": ["<6–10 specific, imitable habits>"], "phrases": ["<up to 10 signature words/expressions exactly as written>"], "avoid": ["<up to 6 things they never do>"]}`,
    },
  ];
}

export interface StyleGuideParts {
  summary: string;
  traits: string[];
  phrases: string[];
  avoid: string[];
}

export function formatGuide(parts: StyleGuideParts): string {
  const lines: string[] = [];
  if (parts.summary.trim()) lines.push(parts.summary.trim());
  const traits = parts.traits.map((t) => t.trim()).filter(Boolean).slice(0, 10);
  if (traits.length) lines.push(`Habits:\n${traits.map((t) => `- ${t}`).join('\n')}`);
  const phrases = parts.phrases.map((p) => p.trim()).filter(Boolean).slice(0, 10);
  if (phrases.length) lines.push(`Signature expressions: ${phrases.map((p) => `"${p.replace(/^"|"$/g, '')}"`).join(', ')}`);
  const avoid = parts.avoid.map((a) => a.trim()).filter(Boolean).slice(0, 6);
  if (avoid.length) lines.push(`Never:\n${avoid.map((a) => `- ${a}`).join('\n')}`);
  return lines.join('\n\n');
}
