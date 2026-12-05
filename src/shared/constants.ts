import type {
  EditPrefs,
  ModelInfo,
  SelfDescription,
  Settings,
  StyleProfile,
  Tone,
  UsageStats,
} from './types.ts';

export const PRODUCT_NAME = 'My WhatsApp Reply AI';
export const SHORT_NAME = 'Reply AI';

/**
 * Public website (help, privacy policy). Change this once the site is deployed; every link in the
 * extension and the store listing reads it from here.
 */
export const SITE_URL = 'https://replyai.mannuyadav.me';
export const GROQ_KEYS_URL = 'https://console.groq.com/keys';
export const GROQ_LIMITS_URL = 'https://console.groq.com/settings/limits';
export const GROQ_API_BASE = 'https://api.groq.com/openai/v1';

/**
 * Curated Groq chat models (December 2026). Llama 3.x and Qwen 3.6 were retired by Groq in 2026;
 * GPT-OSS is Groq's current production line and supports strict JSON-schema output.
 * The settings page also lists every other chat model the user's key can see.
 */
export const RECOMMENDED_MODELS: readonly ModelInfo[] = [
  {
    id: 'openai/gpt-oss-120b',
    name: 'GPT-OSS 120B',
    badge: 'Best quality',
    description: 'The most natural, nuanced replies. Recommended.',
    recommended: true,
    contextWindow: 131072,
  },
  {
    id: 'openai/gpt-oss-20b',
    name: 'GPT-OSS 20B',
    badge: 'Fastest',
    description: 'Snappy and light on your free quota.',
    recommended: true,
    contextWindow: 131072,
  },
  {
    id: 'qwen/qwen3.8-27b',
    name: 'Qwen 3.8 27B',
    badge: 'Preview',
    description: 'Strong multilingual model, good with Hindi and Hinglish.',
    recommended: true,
    contextWindow: 131072,
  },
];

/**
 * Where a request goes when the chosen model has used its free minute, best replies first.
 * Measured with `npm run eval` on 32 Indian chat personas (December 2026): GPT-OSS 120B and Qwen
 * keep regional languages and tone; GPT-OSS 20B drifts into Hindi for South Indian languages and
 * misjudges sad news, so it is the last resort.
 */
export const OVERFLOW_ORDER: readonly string[] = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];

export const DEFAULT_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_FALLBACK_MODEL = 'openai/gpt-oss-20b';

/** Models that accept response_format json_schema with strict: true. */
export const STRICT_JSON_MODELS = new Set([
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
  'meta-models/muse-spark-open',
]);

/** Model ids that are not chat models (speech, TTS, safety classifiers). */
export const NON_CHAT_MODEL = /whisper|tts|orpheus|playai|guard|safeguard|distil/i;

export interface ToneInfo {
  id: Tone;
  label: string;
  emoji: string;
  hint: string;
  /** Instruction given to the model. */
  instruction: string;
}

export const TONES: readonly ToneInfo[] = [
  {
    id: 'auto',
    label: 'Auto',
    emoji: '✨',
    hint: 'Match the chat, like you normally would',
    instruction: 'Match the tone this conversation already has, exactly as Me normally would with this person.',
  },
  {
    id: 'friendly',
    label: 'Friendly',
    emoji: '😊',
    hint: 'Warm, easy-going',
    instruction: 'Friendly and easy-going.',
  },
  {
    id: 'casual',
    label: 'Casual',
    emoji: '😎',
    hint: 'Chill, low-effort texting',
    instruction: 'Very casual and chill, low-effort texting.',
  },
  {
    id: 'funny',
    label: 'Funny',
    emoji: '😂',
    hint: 'Witty, playful, teasing',
    instruction: 'Witty and playful; light teasing is fine if it suits the relationship.',
  },
  {
    id: 'warm',
    label: 'Caring',
    emoji: '🤗',
    hint: 'Affectionate and supportive',
    instruction: 'Warm, caring and affectionate.',
  },
  {
    id: 'professional',
    label: 'Professional',
    emoji: '💼',
    hint: 'Clear and polite, still you',
    instruction: 'Professional: clear, polite and concise, while still sounding like Me.',
  },
  {
    id: 'formal',
    label: 'Formal',
    emoji: '🎩',
    hint: 'Respectful, for elders or officials',
    instruction: 'Formal and respectful (e.g. elders, clients, officials). Proper grammar, no slang.',
  },
  {
    id: 'empathetic',
    label: 'Empathetic',
    emoji: '🫶',
    hint: 'Supportive when they are going through something',
    instruction: 'Empathetic and supportive; acknowledge their feelings first.',
  },
  {
    id: 'excited',
    label: 'Excited',
    emoji: '🎉',
    hint: 'High energy, hyped',
    instruction: 'Excited and high-energy.',
  },
  {
    id: 'apologetic',
    label: 'Sorry',
    emoji: '🙏',
    hint: 'Own it and make it right',
    instruction: 'Apologetic and sincere, without grovelling.',
  },
  {
    id: 'assertive',
    label: 'Firm',
    emoji: '✋',
    hint: 'Polite but clear boundaries',
    instruction: 'Firm and assertive: polite but clear, sets boundaries.',
  },
  {
    id: 'flirty',
    label: 'Flirty',
    emoji: '😉',
    hint: 'Playful and charming',
    instruction: 'Playfully flirty and charming, tasteful.',
  },
  {
    id: 'brief',
    label: 'One-liner',
    emoji: '⚡',
    hint: 'As short as possible',
    instruction: 'As short as possible: a few words, like a quick reply on the go.',
  },
];

export function toneInfo(tone: Tone): ToneInfo {
  return TONES.find((t) => t.id === tone) ?? (TONES[0] as ToneInfo);
}

export const VIBES = ['chill', 'funny', 'polite', 'sarcastic', 'caring', 'direct', 'dramatic', 'formal'] as const;

export const LIMITS = {
  /** Examples kept in the local corpus (oldest low-weight ones are dropped first). */
  corpusMax: 4000,
  /** Characters of a single example reply/context kept. */
  exampleChars: 400,
  /** Few-shot examples sent with one request. */
  fewShot: 8,
  /**
   * Input budget for one suggestion request, in estimated tokens (estimateTokens errs high).
   * Groq's free tier allows 8,000 tokens per minute per model, so a request this size leaves room
   * for 4–5 suggestions a minute on each model.
   */
  promptTokens: 2200,
  /** Part of the prompt budget for the user's past replies. */
  exampleTokens: 520,
  /** Output cap for a suggestion: three short replies take ~150 tokens, plus brief reasoning. */
  replyMaxTokens: 700,
  /** Own messages sampled for a style analysis, and their token budget. */
  analysisSamples: 160,
  analysisTokens: 2600,
  analysisMaxTokens: 1000,
  /** Cache lifetime for identical requests. */
  cacheMs: 10 * 60 * 1000,
  requestTimeoutMs: 25_000,
  /** Minimum corpus growth before an automatic style refresh. */
  refreshGrowth: 150,
  refreshIntervalMs: 24 * 60 * 60 * 1000,
  /** No automatic style refresh within this long after a suggestion, so it never competes for quota. */
  refreshQuietMs: 90_000,
  /** Maximum messages loaded by "Learn from this chat". */
  deepScanMessages: 800,
  /** Messages read for a suggestion: the newest ones, plus older ones that matter (see pickContext). */
  readMessages: 80,
  /** Messages the user can pick for one reply ("Pick messages"). */
  pickedMessages: 10,
  /** "Catch me up": messages read, input budget, output cap, and how long the summary is used. */
  summaryMessages: 200,
  summaryTokens: 3400,
  summaryMaxTokens: 900,
  summaryTtlMs: 6 * 60 * 60 * 1000,
  /** Part of a reply prompt for the chat's summary, when there is one. */
  summaryInPromptTokens: 220,
  guideChars: 1400,
} as const;

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  model: DEFAULT_MODEL,
  fallbackModel: DEFAULT_FALLBACK_MODEL,
  temperature: 0.8,
  defaultTone: 'auto',
  language: 'auto',
  replyLength: 'auto',
  contextMessages: 12,
  autoSuggest: 'panel-open',
  learnFromChats: false,
  learnFromSent: false,
  learnFromEdits: false,
  autoRefreshStyle: true,
  maskPII: true,
  shortcuts: true,
  clickToPick: true,
  theme: 'system',
  onboarded: false,
  learningConsent: false,
};

export const DEFAULT_SELF: SelfDescription = {
  language: 'auto',
  emoji: 'some',
  length: 'short',
  gender: 'auto',
  names: [],
  vibes: [],
  notes: '',
};

export const EMPTY_PROFILE: StyleProfile = {
  guide: '',
  guideSource: 'none',
  self: DEFAULT_SELF,
  stats: null,
  analyzedAt: 0,
  analyzedCorpusSize: 0,
};

export const EMPTY_EDIT_PREFS: EditPrefs = {
  edits: 0,
  acceptedAsIs: 0,
  lengthRatio: 1,
  periodRemoved: 0,
  periodAdded: 0,
  emojiAdded: 0,
  emojiRemoved: 0,
  lowercased: 0,
  capitalized: 0,
  substitutions: {},
  updatedAt: 0,
};

export function emptyUsage(day: string): UsageStats {
  return { day, requests: 0, tokens: 0, insertions: 0, totalRequests: 0, totalInsertions: 0 };
}

export function localDay(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
