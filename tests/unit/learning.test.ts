import { describe, expect, it } from 'vitest';
import { EMPTY_EDIT_PREFS } from '../../src/shared/constants.ts';
import { applyEdit, contextBefore, diffEdit, examplesFromMessages, makeExample, mergeExamples } from '../../src/shared/learning.ts';
import type { ChatMessage } from '../../src/shared/types.ts';

describe('diffEdit', () => {
  it('recognises a suggestion sent unchanged', () => {
    expect(diffEdit('haan bro pakka', ' haan bro  pakka ').kind).toBe('identical');
  });

  it('treats a completely different message as unrelated', () => {
    expect(diffEdit('Sure, see you at 7!', 'btw did you pay the electricity bill').kind).toBe('unrelated');
  });

  it('learns removed full stops, lowercasing and word swaps', () => {
    const d = diffEdit('Okay, I will be there by 7.', 'okay i will be there by 7');
    expect(d.kind).toBe('edited');
    expect(d.periodRemoved).toBe(true);
    expect(d.lowercased).toBe(true);
    const swap = diffEdit('okay see you tomorrow', 'ok see you tomorrow');
    expect(swap.substitutions).toEqual([['okay', 'ok']]);
  });

  it('measures shortening', () => {
    const d = diffEdit('yes I am definitely coming to the party tonight with everyone', 'yes coming tonight with everyone');
    expect(d.kind).toBe('edited');
    expect(d.lengthRatio).toBeLessThan(0.6);
  });
});

describe('applyEdit', () => {
  it('counts accepted suggestions without changing style rules', () => {
    const p = applyEdit(EMPTY_EDIT_PREFS, diffEdit('ok', 'ok'));
    expect(p.acceptedAsIs).toBe(1);
    expect(p.edits).toBe(0);
  });

  it('accumulates edits and substitutions', () => {
    let p = applyEdit(EMPTY_EDIT_PREFS, diffEdit('okay see you tomorrow.', 'ok see you tomorrow'));
    p = applyEdit(p, diffEdit('okay done.', 'ok done'));
    expect(p.edits).toBe(2);
    expect(p.periodRemoved).toBe(2);
    expect(p.substitutions['okay→ok']).toBe(2);
  });

  it('ignores unrelated messages', () => {
    expect(applyEdit(EMPTY_EDIT_PREFS, diffEdit('see you', 'what is the wifi password'))).toBe(EMPTY_EDIT_PREFS);
  });
});

describe('examples', () => {
  const msgs: ChatMessage[] = [
    { id: 'a', fromMe: false, text: 'kal aa rha h?' },
    { id: 'b', fromMe: false, text: 'party 8 baje' },
    { id: 'c', fromMe: true, text: 'haan pakka' },
    { id: 'd', fromMe: true, text: 'cake laun?' },
    { id: 'e', fromMe: false, text: '[photo]' },
    { id: 'f', fromMe: true, text: '[photo]' },
  ];

  it('builds context from the messages being answered', () => {
    expect(contextBefore(msgs, 2)).toBe('kal aa rha h?\nparty 8 baje');
    expect(contextBefore(msgs, 3)).toBe('');
  });

  it('turns my messages into examples and skips media placeholders', () => {
    const ex = examplesFromMessages(msgs, 'chat1', 'chat');
    expect(ex.map((e) => e.reply)).toEqual(['haan pakka', 'cake laun?']);
    expect(ex[0]?.context).toBe('kal aa rha h? party 8 baje');
  });

  it('deduplicates, upgrades weight and caps the corpus', () => {
    const a = makeExample('c', '', 'one', 'chat', 'x', 1);
    const b = makeExample('c', '', 'one', 'edited', 'x', 2);
    const merged = mergeExamples([a], [b]);
    expect(merged.added).toBe(0);
    expect(merged.corpus).toHaveLength(1);
    expect(merged.corpus[0]?.source).toBe('edited');

    const many = Array.from({ length: 10 }, (_, i) => makeExample('c', '', `m${i}`, 'chat', `s${i}`, i));
    const gold = makeExample('c', '', 'gold', 'accepted', 'gold', 0);
    const capped = mergeExamples(many, [gold], 5);
    expect(capped.corpus).toHaveLength(5);
    expect(capped.corpus.some((e) => e.reply === 'gold')).toBe(true);
  });
});

describe('examplesFromMessages with Reply', () => {
  it('learns a quoted reply against the message it answers', () => {
    const msgs: ChatMessage[] = [
      { id: '1', fromMe: false, sender: 'Vidhan', text: 'viva slot batao' },
      { id: '2', fromMe: false, sender: 'Riya', text: 'canteen chal rahe?' },
      { id: '3', fromMe: true, text: 'mera 2 baje wala', quote: { fromMe: false, sender: 'Vidhan', text: 'viva slot batao' } },
    ];
    expect(examplesFromMessages(msgs, 'g', 'chat')[0]?.context).toBe('viva slot batao');
  });
});
