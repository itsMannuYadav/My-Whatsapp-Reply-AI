/**
 * Data model shared by every part of the extension (service worker, WhatsApp content script,
 * popup, settings and onboarding pages). Everything here is plain JSON so it can live in
 * chrome.storage and cross the extension message bus unchanged.
 */

export type Tone =
  | 'auto'
  | 'friendly'
  | 'casual'
  | 'funny'
  | 'warm'
  | 'professional'
  | 'formal'
  | 'empathetic'
  | 'excited'
  | 'apologetic'
  | 'assertive'
  | 'flirty'
  | 'brief';

export type LanguagePref = 'auto' | 'hinglish' | 'english' | 'hindi';
export type ThemePref = 'system' | 'light' | 'dark';
export type LengthPref = 'auto' | 'short' | 'medium' | 'long';
/** When the panel generates replies without being asked. */
export type AutoSuggest = 'off' | 'panel-open' | 'always';

export interface Settings {
  /** Master switch for the in-WhatsApp panel. */
  enabled: boolean;
  model: string;
  fallbackModel: string;
  /** Sampling temperature, 0.2–1.2. */
  temperature: number;
  defaultTone: Tone;
  language: LanguagePref;
  replyLength: LengthPref;
  /** How many recent messages are sent as conversation context (6–40). */
  contextMessages: number;
  autoSuggest: AutoSuggest;
  /** Learn from the user's own messages in chats they open (local only). */
  learnFromChats: boolean;
  /** Learn from every message the user sends while the extension is active. */
  learnFromSent: boolean;
  /** Learn from how the user edits a suggestion before sending it. */
  learnFromEdits: boolean;
  /** Re-analyse the style guide automatically (at most once a day) as the corpus grows. */
  autoRefreshStyle: boolean;
  /** Replace phone numbers, e-mails and links with placeholders before anything leaves the device. */
  maskPII: boolean;
  /** Alt+R / Alt+1..3 / Alt+N / Alt+C inside WhatsApp Web. */
  shortcuts: boolean;
  /** While the panel is open, a plain click on a message picks it to reply to (no pick button needed). */
  clickToPick: boolean;
  theme: ThemePref;
  /** Set when the user finished (or skipped) onboarding. */
  onboarded: boolean;
  /** Set when the user explicitly agreed to style learning on the consent screen. */
  learningConsent: boolean;
}

export interface ChatMessage {
  /** Stable id: WhatsApp's data-id when available, otherwise a content hash. */
  id: string;
  fromMe: boolean;
  text: string;
  /** Display name of the sender (groups, or the user's own name on outgoing messages). */
  sender?: string;
  /** Time as WhatsApp shows it, e.g. "10:32 pm". */
  time?: string;
  /** The message this one replies to, when it was sent with WhatsApp's Reply (a thread). */
  quote?: Quote;
}

/** A message quoted inside another one (WhatsApp's Reply). */
export interface Quote {
  fromMe: boolean;
  sender?: string;
  text: string;
}

export interface ChatSnapshot {
  /** Hash of the chat's WhatsApp id (or of its name when no id is visible). */
  chatKey: string;
  /** Hash of the chat's display name, used to link imported chat exports to live chats. */
  nameKey: string;
  chatName: string;
  isGroup: boolean;
  /** Oldest first. */
  messages: ChatMessage[];
  /** The message the user picked "Reply" on in WhatsApp, when they did: replies answer it. */
  replyTo?: ReplyTarget;
  /** Messages the user picked in Reply AI, oldest first: the suggestions reply to all of them together. */
  picked?: ReplyTarget[];
  /** Id of the first message below WhatsApp's "N unread messages" divider, when it shows. */
  unreadFrom?: string;
}

/** "Catch me up": what a long or busy chat is about, from the AI, kept for a few hours. */
export interface ChatSummary {
  chatKey: string;
  /** What is going on, a few short points. */
  gist: string[];
  /** Questions and requests aimed at Me, with who asked ("Vidhan: send your viva slot"). */
  forYou: string[];
  /** Plans, dates, deadlines and to-dos that came up. */
  todo: string[];
  /** How many messages were read. */
  messages: number;
  /** Id of the newest message it covers. */
  upTo: string;
  at: number;
  model: string;
}

/** A specific message being replied to (WhatsApp's quoted reply). */
export interface ReplyTarget {
  /** WhatsApp's id for it, when the message is on screen. */
  id?: string;
  fromMe: boolean;
  /** Author, in groups or when WhatsApp shows it. */
  sender?: string;
  text: string;
}

export type ExampleSource = 'chat' | 'sent' | 'edited' | 'accepted' | 'import';

/** One real reply the user wrote, with what they were replying to. */
export interface Example {
  id: string;
  chatKey: string;
  /** What the other person said right before (may be empty). */
  context: string;
  reply: string;
  ts: number;
  source: ExampleSource;
  /** 1 for ordinary messages; higher for replies the user explicitly accepted or corrected. */
  weight: number;
}

export interface StyleStats {
  sampleSize: number;
  avgWords: number;
  medianWords: number;
  p25Words: number;
  p75Words: number;
  /** Share of messages containing at least one emoji. */
  emojiRate: number;
  topEmojis: string[];
  /** Share of messages (that start with a letter) starting lowercase. */
  lowercaseStart: number;
  /** Share of messages ending with a full stop. */
  endsWithPeriod: number;
  questionRate: number;
  exclaimRate: number;
  ellipsisRate: number;
  multiLineRate: number;
  /** Share of messages with stretched words like "sooo" or "yesss". */
  elongationRate: number;
  /** `other`: Indian languages other than Hindi, in Latin or their own script (Tanglish, বাংলা…). */
  language: { english: number; hinglish: number; hindiRoman: number; devanagari: number; other?: number };
  /** From first-person Hindi/Marathi verb forms; decides "aa rahi hu" vs "aa raha hu" in replies. */
  selfGender?: 'female' | 'male' | null;
  laugh: string | null;
  /** Abbreviations and slang the user actually uses (e.g. "nhi", "kr", "u", "pls"). */
  shortForms: string[];
  /** Frequent, characteristic words. */
  signatureWords: string[];
  /** Frequent first words of messages. */
  openers: string[];
}

/**
 * The verb forms Me uses about themselves in Hindi-type languages ("aa rahi hu" / "aa raha hu"):
 * detected from their messages, set by them, or kept neutral.
 */
export type SelfGender = 'auto' | 'female' | 'male' | 'neutral';

export interface SelfDescription {
  language: LanguagePref;
  emoji: 'none' | 'some' | 'lots';
  length: 'short' | 'medium' | 'long';
  gender: SelfGender;
  /** Names and nicknames people call Me ("Mannu", "Manish bhai"): messages using them are for Me. */
  names: string[];
  vibes: string[];
  notes: string;
}

export interface StyleProfile {
  /** Natural-language style guide the model follows. Editable by the user. */
  guide: string;
  guideSource: 'none' | 'ai' | 'user';
  self: SelfDescription;
  stats: StyleStats | null;
  analyzedAt: number;
  /** Corpus size when the guide was last generated. */
  analyzedCorpusSize: number;
}

/** What the user's corrections to suggestions taught us. */
export interface EditPrefs {
  edits: number;
  acceptedAsIs: number;
  /** Exponential moving average of sentWords / suggestedWords. */
  lengthRatio: number;
  periodRemoved: number;
  periodAdded: number;
  emojiAdded: number;
  emojiRemoved: number;
  lowercased: number;
  capitalized: number;
  /** "from→to" word replacements and how often they happened. */
  substitutions: Record<string, number>;
  updatedAt: number;
}

export interface ContactProfile {
  chatKey: string;
  name: string;
  isGroup: boolean;
  /** Who this person is to the user, e.g. "college friend", "my manager". */
  relationship: string;
  tone: Tone | 'default';
  notes: string;
  excluded: boolean;
  lastSeen: number;
}

export interface Suggestion {
  id: string;
  label: string;
  text: string;
}

export interface SuggestionResult {
  requestId: string;
  understanding: string;
  suggestions: Suggestion[];
  model: string;
  latencyMs: number;
  cached: boolean;
}

export interface RateLimitInfo {
  remainingRequests?: number;
  limitRequests?: number;
  remainingTokens?: number;
  limitTokens?: number;
  /** Epoch ms when the token-per-minute window resets. */
  tokensResetAt?: number;
  /** Epoch ms when the requests-per-day window resets. */
  requestsResetAt?: number;
  updatedAt: number;
}

export interface UsageStats {
  /** Local date, YYYY-MM-DD. Counters reset when it changes. */
  day: string;
  requests: number;
  tokens: number;
  insertions: number;
  totalRequests: number;
  totalInsertions: number;
  rateLimit?: RateLimitInfo;
}

export interface ModelInfo {
  id: string;
  name: string;
  badge?: string;
  description?: string;
  recommended: boolean;
  contextWindow?: number;
}

export type ErrorCode =
  | 'NO_KEY'
  | 'INVALID_KEY'
  | 'RATE_LIMIT'
  | 'NETWORK'
  | 'TIMEOUT'
  | 'MODEL'
  | 'BAD_OUTPUT'
  | 'SERVER'
  | 'EXCLUDED'
  | 'DISABLED'
  | 'INVALID'
  | 'UNKNOWN';

export interface AppError {
  code: ErrorCode;
  message: string;
  /** Seconds until a retry makes sense (rate limits). */
  retryAfter?: number;
  /** A rate limit that is Groq's daily one, not the per-minute one. */
  daily?: boolean;
}

/** Summary the popup, panel and settings pages render. */
export interface AppState {
  version: string;
  hasKey: boolean;
  keyHint: string;
  settings: Settings;
  profile: StyleProfile;
  editPrefs: EditPrefs;
  corpusSize: number;
  contactsCount: number;
  usage: UsageStats;
  /** 0–100: how well the extension knows the user's style. */
  styleStrength: number;
}
