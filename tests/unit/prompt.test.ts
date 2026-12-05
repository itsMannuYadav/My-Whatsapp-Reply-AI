import { describe, expect, it } from 'vitest';
import { EMPTY_EDIT_PREFS, EMPTY_PROFILE } from '../../src/shared/constants.ts';
import { makeExample } from '../../src/shared/learning.ts';
import {
  addressedToMe,
  buildReplyPrompt,
  buildSummaryPrompt,
  countAsks,
  formatGuide,
  forReader,
  pendingKind,
  pendingMessages,
  pickContext,
  replyTargets,
  scriptHint,
  summaryForReader,
  type ReplyPromptInput,
} from '../../src/shared/prompt.ts';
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
    expect(user).toContain('Them: haan bro, tu kab aayega?');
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
    expect(Math.abs(estimateTokens(p.messages.map((m) => m.content).join('')) - p.estimatedTokens)).toBeLessThanOrEqual(2);
  });

  it('keeps the time only on the newest message and shortens old long forwards', () => {
    const forward = 'Good morning 🌞 '.repeat(60);
    const msgs: ChatMessage[] = [
      { id: '1', fromMe: false, text: forward, time: '7:01 am' },
      { id: '2', fromMe: true, text: 'gm mama ji 🙏', time: '7:05 am' },
      { id: '3', fromMe: false, text: 'kaise ho beta', time: '7:30 am' },
    ];
    const user = buildReplyPrompt(input(msgs)).messages[1]!.content;
    expect(user).not.toContain('[7:01 am]');
    expect(user).toContain('[7:30 am] Them: kaise ho beta');
    expect(user.length).toBeLessThan(forward.length);
  });

  it('asks for emoji replies to emoji and stickers', () => {
    for (const text of ['😂😂', '[sticker]', '❤️']) {
      const sys = buildReplyPrompt(input([convo[0]!, { id: '9', fromMe: false, text }])).messages[0]!.content;
      expect(sys).toMatch(/emoji deserves an emoji/);
    }
    const plain = buildReplyPrompt(input(convo)).messages[0]!.content;
    expect(plain).not.toMatch(/emoji deserves an emoji/);
  });

  it('answers greetings and forwards briefly', () => {
    const sys = buildReplyPrompt(input([{ id: '1', fromMe: false, text: 'Good morning ji 🌸 Have a blessed day' }])).messages[0]!.content;
    expect(sys).toMatch(/greeting, wish, blessing or forward/);
  });

  it('uses the gender Me writes in, and avoids gendered verbs when unknown', () => {
    const female = buildReplyPrompt(input([{ id: '1', fromMe: true, text: 'main aa rahi hu' }, { id: '2', fromMe: false, text: 'kab?' }], { examples: [] }));
    expect(female.messages[0]!.content).toMatch(/Me is a woman/);
    const male = buildReplyPrompt(input([{ id: '1', fromMe: true, text: 'main nikal gaya hu, 10 min me pahunch jaunga' }, { id: '2', fromMe: false, text: 'ok' }], { examples: [] }));
    expect(male.messages[0]!.content).toMatch(/Me is a man/);
    const unknown = buildReplyPrompt(input([{ id: '1', fromMe: false, text: 'hi' }], { examples: [] }));
    expect(unknown.messages[0]!.content).toMatch(/gender is unknown/);
    // English chat: no reminder at the end; Hindi chat with unknown gender: reminded last.
    expect(unknown.messages[1]!.content).not.toMatch(/gender is unknown/);
    const hindi = buildReplyPrompt(input([{ id: '1', fromMe: false, text: 'श्रीमान, कृपया फ़ाइल आज शाम तक भेज दें।' }], { examples: [] }));
    expect(hindi.messages[1]!.content).toMatch(/gender is unknown: gender-free verbs only/);
    expect(male.messages[1]!.content).not.toMatch(/gender is unknown/);
  });

  it('names the script to reply in: Me’s own messages first, then theirs', () => {
    expect(scriptHint([{ fromMe: false, text: 'बेटा, घर कब आओगे?' }])).toMatch(/written in Devanagari .* write the replies in Devanagari/);
    expect(scriptHint([{ fromMe: false, text: 'বাবা, কখন আসবি?' }])).toMatch(/Bengali/);
    // Me answers a Devanagari-writing parent in Hinglish: Me's own script wins.
    expect(
      scriptHint([
        { fromMe: false, text: 'खाना खाया?' },
        { fromMe: true, text: 'haan papa kha liya' },
        { fromMe: false, text: 'कब आओगे?' },
      ]),
    ).toMatch(/Me writes in Latin letters/);
    // Media placeholders and emoji say nothing about the script.
    expect(scriptHint([{ fromMe: false, text: '[photo]' }, { fromMe: false, text: '😂😂' }])).toBe('');
    const sys = buildReplyPrompt(input([{ id: '1', fromMe: false, text: 'दादी जी, आप कैसी हैं?' }])).messages[0]!.content;
    expect(sys).toMatch(/This chat is written in Devanagari/);
  });

  it('lets Me set the verb forms in settings, overriding detection', () => {
    const chat: ChatMessage[] = [
      { id: '1', fromMe: true, text: 'main aa raha hu' },
      { id: '2', fromMe: false, text: 'kab?' },
    ];
    const withSelf = (gender: 'auto' | 'female' | 'male' | 'neutral'): string =>
      buildReplyPrompt(input(chat, { examples: [], profile: { ...EMPTY_PROFILE, self: { ...EMPTY_PROFILE.self, gender } } })).messages[0]!.content;
    expect(withSelf('auto')).toMatch(/Me is a man/);
    expect(withSelf('female')).toMatch(/Me is a woman/);
    expect(withSelf('neutral')).toMatch(/gender is unknown/);
  });

  it('never assumes religion or invents facts', () => {
    const sys = buildReplyPrompt(input(convo)).messages[0]!.content;
    expect(sys).toMatch(/Never assume anyone's religion/);
    expect(sys).toMatch(/Never invent facts/);
  });

  it('answers the message picked with Reply, not the newest one', () => {
    const messages: ChatMessage[] = [
      { id: '1', fromMe: false, sender: 'Aman', text: 'flight book ho gayi sabki?' },
      { id: '2', fromMe: true, text: 'meri ho gayi ✅' },
      { id: '3', fromMe: false, sender: 'Priya', text: 'who is bringing snacks? 😋' },
    ];
    const snapshot = { chatKey: 'g', nameKey: 'g', chatName: 'Trip', isGroup: true, messages };
    const p = buildReplyPrompt(input(messages, { snapshot: { ...snapshot, replyTo: { id: '1', fromMe: false, sender: 'Aman', text: 'flight book ho gayi sabki?' } } }));
    const [sys, user] = [p.messages[0]!.content, p.messages[1]!.content];
    expect(sys).toMatch(/all 3 options must answer THAT message/);
    expect(sys).not.toMatch(/reply to the latest message/);
    expect(user).toContain('Priya: who is bringing snacks? 😋');
    expect(user).toMatch(/Replying to Aman: "flight book ho gayi sabki\?"\n\nWrite 3 options for Me's reply to that message\.(\n\nMe's gender is unknown.*)?$/);

    // The situational rules follow the picked message: a sticker gets emoji, sad news gets care.
    const sticker = buildReplyPrompt(input(messages, { snapshot: { ...snapshot, replyTo: { fromMe: false, sender: 'Aman', text: '[sticker]' } } }));
    expect(sticker.messages[0]!.content).toMatch(/emoji deserves an emoji/);
    const sad = buildReplyPrompt(input(messages, { snapshot: { ...snapshot, replyTo: { fromMe: false, text: 'nani ki tabiyat kharab hai, hospital me hain' } } }));
    expect(sad.messages[0]!.content).toMatch(/gentle and supportive/);
    expect(sad.messages[1]!.content).toContain('Replying to someone:');

    // Replying to one of Me's own messages; and an empty read still answers the picked message.
    const own = buildReplyPrompt(input(messages, { snapshot: { ...snapshot, replyTo: { fromMe: true, text: 'meri ho gayi ✅' } } }));
    expect(own.messages[1]!.content).toMatch(/Replying to Me's own earlier message[\s\S]*add to it or follow it up/);
    const bare = buildReplyPrompt(input([], { snapshot: { ...snapshot, messages: [], replyTo: { fromMe: false, sender: 'Aman', text: 'kal kitne baje?' } } }));
    expect(bare.messages[1]!.content).not.toMatch(/start this conversation/);
    expect(bare.messages[1]!.content).toContain('Replying to Aman: "kal kitne baje?"');
  });
});

describe('context for busy chats', () => {
  const group = (messages: ChatMessage[], extra: Partial<ReplyPromptInput> = {}): ReplyPromptInput =>
    input(messages, { snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Office', isGroup: true, messages }, ...extra });
  const chatter = (n: number, from = 'Arjun'): ChatMessage[] =>
    Array.from({ length: n }, (_, i) => ({ id: `c${i}`, fromMe: false, sender: from, text: `lunch plan ${i}` }));
  const withNames = (names: string[]): ReplyPromptInput['profile'] => ({ ...EMPTY_PROFILE, self: { ...EMPTY_PROFILE.self, names } });

  it('keeps older messages aimed at Me, and Me’s answer, past the newest ones', () => {
    const messages: ChatMessage[] = [
      { id: 'a', fromMe: false, sender: 'Rohit', text: '@Mannu PR review kar dega aaj?' },
      { id: 'b', fromMe: true, text: 'haan shaam tak' },
      { id: 'q', fromMe: false, sender: 'Neha', text: 'ok thanks', quote: { fromMe: true, text: 'haan shaam tak' } },
      ...chatter(20),
    ];
    const picked = pickContext(messages, { keep: 12, names: ['Mannu'] }).map((x) => x.m.id);
    expect(picked).toEqual(['a', 'b', 'q', ...messages.slice(-12).map((m) => m.id)]);
    expect(addressedToMe(messages[0]!, ['Mannu'])).toBe(true);
    expect(addressedToMe({ id: 'x', fromMe: false, text: 'Mannuji ka ghar' }, ['Mannu'])).toBe(false);
    const user = buildReplyPrompt(group(messages, { profile: withNames(['Mannu']) })).messages[1]!.content;
    expect(user).toContain('Rohit: @Mannu PR review kar dega aaj?');
    expect(user).toContain('Neha (↩ Me: "haan shaam tak"): ok thanks');
    expect(user).toMatch(/ok thanks\n\(… 4 messages not shown …\)\nArjun: lunch plan 4\n/); // 16 newest kept
  });

  it('keeps the picked message, what was said around it and its thread', () => {
    const messages: ChatMessage[] = [
      ...chatter(4, 'Kavya'),
      { id: 'slots', fromMe: false, sender: 'Vidhan', text: 'viva slots: 11:30, 12, 2 — apna batao' },
      { id: 'r1', fromMe: false, sender: 'Aditya', text: 'mera 12', quote: { fromMe: false, sender: 'Vidhan', text: 'viva slots: 11:30, 12, 2 — apna batao' } },
      ...chatter(30),
    ];
    const target = { id: 'slots', fromMe: false, sender: 'Vidhan', text: 'viva slots: 11:30, 12, 2 — apna batao' };
    const items = pickContext(messages, { keep: 12, target, names: [] });
    expect(items.map((x) => x.m.id)).toEqual(expect.arrayContaining(['c1', 'c2', 'c3', 'slots', 'r1', 'c0']));
    const user = buildReplyPrompt(group(messages, { snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Office', isGroup: true, messages, replyTo: target } })).messages[1]!.content;
    expect(user).toContain('Vidhan: viva slots: 11:30, 12, 2 — apna batao   ← Me is replying to this');
    expect(user).toContain('Aditya (↩ Vidhan: "viva slots: 11:30, 12, 2 — apna batao"): mera 12');
  });

  it('drops ordinary messages before the ones aimed at Me when the budget is tight', () => {
    const long = 'bahut lambi baat '.repeat(12);
    const messages: ChatMessage[] = [
      { id: 'a', fromMe: false, sender: 'Rohit', text: 'Mannu deck bhej de' },
      ...Array.from({ length: 30 }, (_, i) => ({ id: `l${i}`, fromMe: false, sender: 'Arjun', text: `${long} ${i}` })),
    ];
    const p = buildReplyPrompt(group(messages, { contextMessages: 30, profile: withNames(['Mannu']), tokenBudget: 1500 }));
    expect(p.messages[1]!.content).toContain('Rohit: Mannu deck bhej de');
    expect(p.estimatedTokens).toBeLessThanOrEqual(1500);
    expect(p.contextCount).toBeLessThan(31);
  });

  it('answers every question when they asked several', () => {
    expect(countAsks(['kab aa rahe ho?', 'aur ticket book kiya?'])).toBe(2);
    expect(countAsks(['beta khana khaya? shaam ko kab tak aaoge?'])).toBe(2);
    expect(countAsks(['ok done'])).toBe(0);
    const sys = (msgs: ChatMessage[]): string => buildReplyPrompt(input(msgs)).messages[0]!.content;
    expect(sys([{ id: '1', fromMe: false, text: 'beta khana khaya?' }, { id: '2', fromMe: false, text: 'shaam ko kab tak aaoge?' }])).toMatch(/answer all of them/);
    expect(sys([{ id: '1', fromMe: false, text: 'theek hai' }])).not.toMatch(/answer all of them/);
    // In a group, only questions aimed at Me count.
    const others: ChatMessage[] = [
      { id: '1', fromMe: false, sender: 'A', text: 'lunch kaha?' },
      { id: '2', fromMe: false, sender: 'B', text: 'kitne baje?' },
    ];
    expect(buildReplyPrompt(group(others)).messages[0]!.content).not.toMatch(/answer all of them/);
  });

  it('replies to several picked messages together, in chat order, with WhatsApp’s Reply merged in', () => {
    const messages: ChatMessage[] = [
      { id: 'pr', fromMe: false, sender: 'Rohit', text: '@Mannu can you review the payment PR today?' },
      { id: 'mine', fromMe: true, text: 'notes kal tak bhej dunga' },
      ...chatter(6),
      { id: 'notes', fromMe: false, sender: 'Neha', text: 'release notes ka draft kab tak?' },
      ...chatter(20, 'Kavya'),
      { id: 'meet', fromMe: false, sender: 'Arjun', text: 'meeting 4 baje?' },
    ];
    const pick = (m: ChatMessage): { id: string; fromMe: boolean; sender?: string; text: string } => ({ id: m.id, fromMe: m.fromMe, text: m.text, ...(m.sender ? { sender: m.sender } : {}) });
    const [pr, mine, notes, meet] = ['pr', 'mine', 'notes', 'meet'].map((id) => pick(messages.find((m) => m.id === id)!)) as [ReturnType<typeof pick>, ReturnType<typeof pick>, ReturnType<typeof pick>, ReturnType<typeof pick>];
    // Picked out of order, plus the Reply on a message that is also picked: no duplicates, chat order.
    const snapshot = { chatKey: 'g', nameKey: 'g', chatName: 'Office', isGroup: true, messages, picked: [notes, pr, mine], replyTo: { ...notes, id: undefined } as never };
    expect(replyTargets(snapshot, messages).map((t) => t.id)).toEqual(['pr', 'mine', 'notes']);
    expect(replyTargets({ picked: [notes], replyTo: meet }).map((t) => t.id)).toEqual(['notes', 'meet']);

    const p = buildReplyPrompt(group(messages, { snapshot }));
    const sys = p.messages[0]!.content;
    const user = p.messages[1]!.content;
    expect(sys).toContain('Me picked several messages to reply to');
    expect(sys).not.toContain('Me picked one specific message');
    expect(sys).toMatch(/answer all of them/); // two questions among the picks
    expect(user).toContain(
      'Picked messages (oldest first):\n1. Rohit: "@Mannu can you review the payment PR today?"\n2. Me: "notes kal tak bhej dunga"\n3. Neha: "release notes ka draft kab tak?"',
    );
    expect(user).toContain("Write 3 options for Me's reply to all 3 picked messages, in one message, and nothing about the messages Me didn't pick.");
    // Each picked message is marked where it sits in the conversation, with a neighbour either side.
    expect(user).toContain('Rohit: @Mannu can you review the payment PR today?   ← picked (1)');
    expect(user).toContain('Neha: release notes ka draft kab tak?   ← picked (3)');
    expect(user).toContain('Arjun: lunch plan 5\nNeha: release notes ka draft kab tak?');
    expect(user).not.toContain('Replying to');
    expect(user).not.toContain('Asked of Me');

    // One picked message is the same as WhatsApp's Reply.
    const one = buildReplyPrompt(group(messages, { snapshot: { ...snapshot, picked: [notes], replyTo: undefined } as never })).messages[1]!.content;
    expect(one).toContain('Replying to Neha: "release notes ka draft kab tak?"');
    expect(one).toContain('← Me is replying to this');
  });

  it('keeps many long picked messages within the budget', () => {
    const long = 'bahut lambi baat hai yaar '.repeat(30);
    const messages: ChatMessage[] = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, fromMe: false, sender: `P${i % 4}`, text: `${long} ${i}` }));
    const picked = messages.filter((_, i) => i % 4 === 0).map((m) => ({ id: m.id, fromMe: false, sender: m.sender!, text: m.text }));
    const p = buildReplyPrompt(group(messages, { snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Office', isGroup: true, messages, picked }, tokenBudget: 2200 }));
    expect(picked).toHaveLength(10);
    expect(p.messages[1]!.content).toContain('10. P0: "');
    expect(p.estimatedTokens).toBeLessThanOrEqual(2400);
  });

  it('uses a catch-up summary as background', () => {
    const summary = { chatKey: 'g', gist: ['Release moved to Friday'], forYou: ['Neha: send the release notes'], todo: ['QA on Thursday'], messages: 40, upTo: 'x', at: 1, model: 'm' };
    const sys = buildReplyPrompt(group(chatter(3), { summary })).messages[0]!.content;
    expect(sys).toContain('## Earlier in this chat');
    expect(sys).toContain('- Asked of Me: Neha: send the release notes');
    expect(sys).toContain('- Plan/to-do: QA on Thursday');
  });
});

describe('buildSummaryPrompt', () => {
  it('marks the unread part, threads and Me’s names, and fits the budget', () => {
    const messages: ChatMessage[] = [
      { id: 'o1', fromMe: true, text: 'checking logs' },
      { id: 'n1', fromMe: false, sender: 'Rohit', text: '@Mannu review the PR? call me on 9876543210' },
      { id: 'n2', fromMe: false, sender: 'Neha', text: 'yes 4 pm', quote: { fromMe: false, sender: 'Arjun', text: 'meeting 4 baje?' } },
      ...Array.from({ length: 300 }, (_, i) => ({ id: `x${i}`, fromMe: false, sender: 'Kavya', text: `long chatter about lunch and memes number ${i} `.repeat(3) })),
    ];
    const small = buildSummaryPrompt({
      snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Release', isGroup: true, messages: messages.slice(0, 3), unreadFrom: 'n1' },
      names: ['Mannu'],
      maskPII: true,
    });
    const [sys, user] = [small.messages[0]!.content, small.messages[1]!.content];
    expect(sys).toMatch(/forYou/);
    expect(sys).toContain('Me is called Mannu.');
    expect(sys).toMatch(/only count what is aimed at Me/);
    expect(user).toContain('Me: checking logs\n— unread from here —\nRohit: @Mannu review the PR?');
    expect(user).toContain('Neha (↩ Arjun: "meeting 4 baje?"): yes 4 pm');
    expect(user).not.toContain('9876543210');
    const big = buildSummaryPrompt({ snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Release', isGroup: true, messages }, names: [], maskPII: false, tokenBudget: 3000 });
    expect(big.estimatedTokens).toBeLessThanOrEqual(3000);
    expect(big.count).toBeLessThan(messages.length);
    expect(big.messages[1]!.content).toContain('number 299');
  });

  it('asks for text that calls the user “you” and the contact by name, never Me or Them', () => {
    const one = buildSummaryPrompt({ snapshot: { chatKey: 'c', nameKey: 'c', chatName: 'Rahul', isGroup: false, messages: convo }, names: [], maskPII: false });
    expect(one.messages[0]!.content).toContain('say "you" for Me and "Rahul" for Them');
    const group = buildSummaryPrompt({ snapshot: { chatKey: 'g', nameKey: 'g', chatName: 'Trip', isGroup: true, messages: convo }, names: [], maskPII: false });
    expect(group.messages[0]!.content).toContain('say "you" for Me');
    expect(group.messages[0]!.content).not.toContain('for Them');
  });

  it('rewrites the prompts’ Me and Them labels in text shown to the user', () => {
    const one = { chatName: 'Rahul', isGroup: false };
    expect(forReader('Me is asked about Zoom recordings', one)).toBe('You are asked about Zoom recordings');
    expect(forReader('Them asks if Me wants to come; Me said yes', one)).toBe('Rahul asks if you want to come; you said yes');
    expect(forReader('Them wants Me\'s notes. Me has to reply', one)).toBe('Rahul wants your notes. You have to reply');
    expect(forReader('Google Meet me recordings milti hain', one)).toBe('Google Meet me recordings milti hain');
    expect(forReader('Me responding to the tech chat', one)).toBe('You\'re responding to the tech chat');
    expect(forReader('Them asks about the trip', { chatName: 'Trip', isGroup: true })).toBe('Them asks about the trip');
    const parts = summaryForReader({ gist: ['Me sent a photo'], forYou: ['Them: Me kal aa raha?'], todo: ['Them pays Me ₹500'] }, one);
    expect(parts).toEqual({ gist: ['You sent a photo'], forYou: ['Rahul: Me kal aa raha?'], todo: ['Rahul pays you ₹500'] });
  });
});

describe('helpers', () => {
  it('finds the unanswered incoming messages', () => {
    expect(pendingMessages(convo).map((m) => m.id)).toEqual(['2', '3']);
    expect(pendingMessages([...convo, { id: '4', fromMe: true, text: 'x' }])).toEqual([]);
  });

  it('tells what kind of message is being answered', () => {
    const m = (text: string, fromMe = false): ChatMessage => ({ id: text, fromMe, text });
    expect(pendingKind([m('hi', true)])).toBe('none');
    expect(pendingKind([m('hi', true), m('😂😂😂')])).toBe('reaction');
    expect(pendingKind([m('hi', true), m('[sticker]'), m('🤣')])).toBe('reaction');
    expect(pendingKind([m('[forwarded] Good morning 🌞')])).toBe('greeting');
    expect(pendingKind([m('Happy Diwali beta 🪔')])).toBe('greeting');
    expect(pendingKind([m('[photo]')])).toBe('media');
    expect(pendingKind([m('[voice message]')])).toBe('media');
    expect(pendingKind([m('kal milte hain?')])).toBe('text');
    expect(pendingKind([m('Dadaji nahi rahe 😔 kal raat ko')])).toBe('sad');
    expect(pendingKind([m('papa hospital me admitted hain')])).toBe('sad');
    expect(pendingKind([m('मामा जी का निधन हो गया')])).toBe('sad');
    expect(pendingKind([m('pass the message on to everyone')])).toBe('text');
    expect(pendingKind([m('trip pe ripped jeans pehen lu?')])).toBe('text');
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
