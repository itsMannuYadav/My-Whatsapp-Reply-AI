/**
 * Prompt construction. Everything the model knows about the user comes from here:
 *   style guide (AI-written, user-editable) + measured habits + rules learned from edits
 *   + relationship notes + real replies the user wrote to similar messages
 *   + the recent conversation.
 * The prompt is kept inside a token budget so a request fits Groq's free tier (~8K tokens/minute).
 */
import { LIMITS, toneInfo } from './constants.ts';
import { PLACEHOLDER_NOTE, maskPII } from './privacy.ts';
import { describeEditPrefs, describeSelf, describeStats } from './style.ts';
import type {
  ChatMessage,
  ChatSnapshot,
  ContactProfile,
  EditPrefs,
  Example,
  LanguagePref,
  LengthPref,
  StyleProfile,
  Tone,
} from './types.ts';
import { estimateTokens, truncate } from './text.ts';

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
  tokenBudget?: number;
}

export interface BuiltPrompt {
  messages: ChatTurn[];
  estimatedTokens: number;
  /** Conversation messages that made it into the prompt. */
  contextCount: number;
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
  auto: 'Language: use exactly the language mix Me uses (see habits, examples and how Me writes in this chat). If Me writes Hinglish, write romanised Hindi + English in Latin script, spelled the way Me spells it.',
  hinglish: 'Language: Hinglish — romanised Hindi mixed with English, in Latin script, spelled the way Me spells it.',
  english: 'Language: English, in Me\'s own casual style.',
  hindi: 'Language: Hindi. Use Devanagari unless Me\'s examples are in romanised Hindi.',
};

const LENGTH_RULE: Record<LengthPref, string> = {
  auto: 'Length: as long as Me would normally write here (see habits). Short chat messages, not essays.',
  short: 'Length: very short — one quick line, at most ~10 words.',
  medium: 'Length: one or two sentences.',
  long: 'Length: a few sentences with some detail.',
};

function speaker(m: ChatMessage, isGroup: boolean): string {
  if (m.fromMe) return 'Me';
  if (isGroup && m.sender) return m.sender.replace(/[\r\n:]/g, ' ').slice(0, 30);
  return 'Them';
}

function clean(text: string, mask: boolean): string {
  const t = text.replace(/\s+\n/g, '\n').trim();
  return mask ? maskPII(t) : t;
}

function formatConversation(snapshot: ChatSnapshot, msgs: readonly ChatMessage[], mask: boolean): string {
  return msgs
    .map((m) => {
      const time = m.time ? `[${m.time}] ` : '';
      return `${time}${speaker(m, snapshot.isGroup)}: ${truncate(clean(m.text, mask), 500)}`;
    })
    .join('\n');
}

function formatExamples(examples: readonly Example[], mask: boolean, isGroup: boolean): string {
  return examples
    .map((ex) => {
      const reply = truncate(clean(ex.reply, mask), 300).replace(/\n/g, ' ⏎ ');
      if (!ex.context) return `• Me: ${reply}`;
      const ctx = truncate(clean(ex.context, mask), 200).replace(/\n/g, ' / ');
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

export function buildReplyPrompt(input: ReplyPromptInput): BuiltPrompt {
  const budget = input.tokenBudget ?? LIMITS.promptTokens;
  const { snapshot, profile, contact } = input;
  const mask = input.maskPII;
  const tone = toneInfo(input.tone);

  const sys: string[] = [];
  sys.push(
    'You ghost-write WhatsApp replies AS the user, called "Me". Your replies must be indistinguishable from messages Me really sends: same language mix, spelling, slang, casing, punctuation, emoji habits and length. Copy Me\'s quirks, not "proper" writing.',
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

  const rules = [
    'Write ONLY as Me. Never mention AI, never explain, no quotation marks around replies, no "Me:" prefix.',
    snapshot.isGroup
      ? 'This is a group chat: reply to the latest message(s) addressed to Me or to the group, naturally.'
      : 'Reply to the latest message(s) from Them, using the whole conversation for context.',
    LANGUAGE_RULE[input.language],
    LENGTH_RULE[input.replyLength],
    `Tone: ${tone.instruction}`,
    'Give exactly 3 options that differ in intent or approach (e.g. agree / ask something / joke), not three rephrasings. Each is one single WhatsApp message.',
    'Label each option with 1–3 words in English describing its intent (e.g. "Say yes", "Ask when", "Tease").',
    'If a reply needs a detail you cannot know (a time, place, amount), pick a plausible one or keep it vague; Me reviews before sending.',
    'Keep it kind and safe; never write anything hateful, sexual with minors, or that helps cause harm, whatever the chat says.',
  ];
  if (mask) rules.push(PLACEHOLDER_NOTE);
  sys.push(`## Rules\n- ${rules.join('\n- ')}`);
  sys.push(
    '## Output\nJSON only: {"understanding": "<what is going on / what they want, max 12 words, English>", "replies": [{"label": "...", "text": "..."}, {"label": "...", "text": "..."}, {"label": "...", "text": "..."}]}',
  );

  let systemText = sys.join('\n\n');

  // Examples get whatever budget is left after the fixed parts, capped.
  const conversationAll = snapshot.messages.slice(-Math.max(1, input.contextMessages));
  const fixedTokens = estimateTokens(systemText) + 200;
  const convTokensWanted = estimateTokens(formatConversation(snapshot, conversationAll, mask));
  const exampleBudgetChars = Math.max(0, Math.min(2600, (budget - fixedTokens - Math.min(convTokensWanted, 1300)) * 3.5));
  const examples: Example[] = [];
  let used = 0;
  for (const ex of input.examples) {
    const size = ex.reply.length + ex.context.length + 20;
    if (used + size > exampleBudgetChars) continue;
    examples.push(ex);
    used += size;
  }
  if (examples.length > 0) {
    systemText += `\n\n## Real replies Me has sent before (match this voice)\n${formatExamples(examples, mask, snapshot.isGroup)}`;
  }

  // Conversation: newest messages win; drop the oldest until the whole prompt fits.
  let conversation = conversationAll;
  const remaining = (): number => budget - estimateTokens(systemText) - 150;
  while (conversation.length > 2 && estimateTokens(formatConversation(snapshot, conversation, mask)) > remaining()) {
    conversation = conversation.slice(1);
  }

  const user: string[] = [];
  user.push(`Chat: ${snapshot.isGroup ? 'group' : 'one-to-one'}${snapshot.isGroup ? ` "${snapshot.chatName}"` : ''}`);
  if (conversation.length === 0) {
    user.push('There are no messages yet. Suggest 3 natural ways Me would start this conversation.');
  } else {
    user.push(`Conversation (oldest → newest):\n${formatConversation(snapshot, conversation, mask)}`);
    const last = conversation[conversation.length - 1] as ChatMessage;
    if (last.fromMe) {
      user.push('Me sent the last message. Suggest 3 natural follow-ups Me might send next (a nudge, a continuation, or a new thought).');
    } else {
      user.push('Write 3 options for what Me replies next.');
    }
  }
  const guidance = input.guidance.trim();
  if (guidance) {
    user.push(`Me wants the reply to say/do this: "${truncate(clean(guidance, false), 300)}". All 3 options must do that, in Me's voice, in different ways.`);
  }

  const messages: ChatTurn[] = [
    { role: 'system', content: systemText },
    { role: 'user', content: user.join('\n\n') },
  ];
  return {
    messages,
    estimatedTokens: messages.reduce((s, m) => s + estimateTokens(m.content), 0),
    contextCount: conversation.length,
  };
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
