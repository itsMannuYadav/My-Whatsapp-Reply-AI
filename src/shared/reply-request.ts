/**
 * Everything that goes into one "suggest replies" request, in one pure function shared by the
 * service worker and the eval script (scripts/eval), so what is measured is what ships.
 */
import { LIMITS } from './constants.ts';
import { buildReplyPrompt, pendingMessages, REPLY_SCHEMA, replyTargets, type ChatTurn } from './prompt.ts';
import { selectExamples } from './retrieval.ts';
import type { ChatSnapshot, ChatSummary, ContactProfile, EditPrefs, Example, Settings, StyleProfile, Tone } from './types.ts';

export interface ReplyRequestInput {
  snapshot: ChatSnapshot;
  tone: Tone;
  guidance: string;
  settings: Settings;
  profile: StyleProfile;
  editPrefs: EditPrefs;
  contact: ContactProfile | null;
  /** The whole local corpus; the best few examples are picked here. */
  corpus: readonly Example[];
  /** "Catch me up" summary of this chat, if a recent one exists. */
  summary?: ChatSummary | null;
}

export interface ReplyRequest {
  request: {
    messages: ChatTurn[];
    temperature: number;
    maxTokens: number;
    schema: typeof REPLY_SCHEMA;
  };
  estimatedTokens: number;
  contextCount: number;
  /** Me's gender as the prompt states it, for settleSelfGender on the replies. */
  gender: 'female' | 'male' | null;
}

export function replyRequest(input: ReplyRequestInput): ReplyRequest {
  const { snapshot, settings } = input;
  const pending = pendingMessages(snapshot.messages);
  // Past replies are matched against what is being answered: the picked message(s), if any.
  const targets = replyTargets(snapshot);
  const theirs = targets.filter((t) => !t.fromMe);
  const incoming =
    targets.length > 0
      ? (theirs.length > 0 ? theirs : targets).map((t) => t.text).join('\n')
      : (pending.length > 0 ? pending : snapshot.messages.slice(-1)).map((m) => m.text).join('\n');
  const examples = selectExamples(input.corpus, {
    chatKeys: [snapshot.chatKey, snapshot.nameKey].filter(Boolean),
    incoming,
    limit: LIMITS.fewShot,
    maxTokens: LIMITS.exampleTokens,
  });
  const prompt = buildReplyPrompt({
    snapshot,
    tone: input.tone,
    guidance: input.guidance,
    language: settings.language,
    replyLength: settings.replyLength,
    contextMessages: settings.contextMessages,
    maskPII: settings.maskPII,
    profile: input.profile,
    editPrefs: input.editPrefs,
    contact: input.contact,
    examples,
    summary: input.summary ?? null,
  });
  return {
    request: { messages: prompt.messages, temperature: settings.temperature, maxTokens: LIMITS.replyMaxTokens, schema: REPLY_SCHEMA },
    estimatedTokens: prompt.estimatedTokens,
    contextCount: prompt.contextCount,
    gender: prompt.gender,
  };
}
