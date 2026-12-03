import { describe, expect, it } from 'vitest';
import { EMPTY_EDIT_PREFS, EMPTY_PROFILE } from '../../src/shared/constants.ts';
import { makeExample } from '../../src/shared/learning.ts';
import { buildReplyPrompt, formatGuide, pendingMessages, type ReplyPromptInput } from '../../src/shared/prompt.ts';
import { maskPII } from '../../src/shared/privacy.ts';
import { estimateTokens } from '../../src/shared/text.ts';
import type { ChatMessage } from '../../src/shared/types.ts';

function input(messages: ChatMessage[], extra: Partial<ReplyPromptInput> = {}): ReplyPromptInput {
  return {
    snapshot: { chatKey: 'c1', nameKey: 'n1', chatName: 'Rahul', isGroup: false, messages },
    tone: 'auto',
    guidance: '',
    language: 'auto',
    replyLength: 'auto',
    contextMessages: 16,
    maskPII: true,
    profile: { ...EMPTY_PROFILE, guide: 'Casual Hinglish, lowercase, loves 😂' },
    editPrefs: EMPTY_EDIT_PREFS,
    contact: null,
    examples: [makeExample('c1', 'kab aa rha h', 'bas 10 min bro', 'chat', 'x')],
    ...extra,
  };
}

const convo: ChatMessage[] = [
  { id: '1', fromMe: true, text: 'reach ho gaya?' },
  { id: '2', fromMe: false, text: 'haan bro, tu kab aayega?', time: '7:58 pm' },
  { id: '3', fromMe: false, text: 'call me on +91 98765 43210' },
];

describe('buildReplyPrompt', () => {
  it('includes the style guide, examples, conversation and output format', () => {
    const p = buildReplyPrompt(input(convo));
    const sys = p.messages[0]!.content;
    const user = p.messages[1]!.content;
    expect(sys).toContain('Casual Hinglish');
    expect(sys).toContain('bas 10 min bro');
    expect(sys).toMatch(/JSON only/);
    expect(user).toContain('[7:58 pm] Them: haan bro, tu kab aayega?');
    expect(user).toContain('Write 3 options');
  });

  it('masks personal details before they leave the device', () => {
    const p = buildReplyPrompt(input(convo));
    expect(p.messages[1]!.content).not.toContain('98765');
    expect(p.messages[1]!.content).toContain('[number]');
  });

  it('asks for a follow-up when I sent the last message, and openers for an empty chat', () => {
    const followUp = buildReplyPrompt(input([...convo, { id: '4', fromMe: true, text: 'ok' }]));
    expect(followUp.messages[1]!.content).toMatch(/follow-ups/);
    const empty = buildReplyPrompt(input([]));
    expect(empty.messages[1]!.content).toMatch(/start this conversation/);
  });

  it('uses sender names in group chats', () => {
    const p = buildReplyPrompt(
      input([{ id: '1', fromMe: false, sender: 'Priya', text: 'who is bringing snacks?' }], {
        snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Trip', isGroup: true, messages: [{ id: '1', fromMe: false, sender: 'Priya', text: 'who is bringing snacks?' }] },
      }),
    );
    expect(p.messages[1]!.content).toContain('Priya: who is bringing snacks?');
  });

  it('includes the user’s steering instruction and relationship notes', () => {
    const p = buildReplyPrompt(
      input(convo, {
        guidance: 'say I am stuck in traffic',
        contact: { chatKey: 'c1', name: 'Rahul', isGroup: false, relationship: 'college friend', tone: 'default', notes: '', excluded: false, lastSeen: 0 },
      }),
    );
    expect(p.messages[1]!.content).toContain('say I am stuck in traffic');
    expect(p.messages[0]!.content).toContain("Rahul is Me's college friend");
  });

  it('stays within the token budget for very long chats', () => {
    const long: ChatMessage[] = Array.from({ length: 40 }, (_, i) => ({ id: String(i), fromMe: i % 2 === 0, text: 'lorem ipsum dolor sit amet '.repeat(15) }));
    const p = buildReplyPrompt(input(long, { contextMessages: 40, tokenBudget: 2500 }));
    expect(p.estimatedTokens).toBeLessThanOrEqual(2700);
    expect(p.contextCount).toBeLessThan(40);
    expect(p.contextCount).toBeGreaterThanOrEqual(2);
    expect(estimateTokens(p.messages.map((m) => m.content).join(''))).toBe(p.estimatedTokens - 1 + 1);
  });
});

describe('helpers', () => {
  it('finds the unanswered incoming messages', () => {
    expect(pendingMessages(convo).map((m) => m.id)).toEqual(['2', '3']);
    expect(pendingMessages([...convo, { id: '4', fromMe: true, text: 'x' }])).toEqual([]);
  });

  it('formats a style guide', () => {
    const g = formatGuide({ summary: 'Chill.', traits: ['lowercase'], phrases: ['scene kya hai'], avoid: ['full stops'] });
    expect(g).toBe('Chill.\n\nHabits:\n- lowercase\n\nSignature expressions: "scene kya hai"\n\nNever:\n- full stops');
  });
});

describe('maskPII', () => {
  it('masks phones, e-mails, UPI ids, links, card numbers and OTPs', () => {
    expect(maskPII('call +91 98765 43210 now')).toBe('call [number] now');
    expect(maskPII('mail me at a.b@gmail.com or pay rahul@okaxis')).toBe('mail me at [email] or pay [email]');
    expect(maskPII('see https://example.com/x?y=1 ok')).toBe('see [link] ok');
    expect(maskPII('card 4111 1111 1111 1111')).toBe('card [number]');
    expect(maskPII('your OTP is 482913')).toBe('your OTP is [code]');
  });

  it('keeps dates, times and amounts', () => {
    expect(maskPII('meet 2026-12-03 at 10:30, bring 1500 rs')).toBe('meet 2026-12-03 at 10:30, bring 1500 rs');
  });
});
