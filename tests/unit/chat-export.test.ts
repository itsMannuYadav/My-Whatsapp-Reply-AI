import { describe, expect, it } from 'vitest';
import { exportToExamples, guessMe, parseChatExport } from '../../src/shared/chat-export.ts';

const NNBSP = String.fromCharCode(0x202f);
const LRM = String.fromCharCode(0x200e);

const ANDROID = [
  `03/12/2026, 9:58${NNBSP}pm - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.`,
  `03/12/2026, 10:01${NNBSP}pm - Rahul: kal aa rha h?`,
  `03/12/2026, 10:01${NNBSP}pm - Rahul: party 8 baje`,
  `03/12/2026, 10:02${NNBSP}pm - Mannu: haan pakka`,
  'cake bhi launga',
  `03/12/2026, 10:03${NNBSP}pm - Rahul: <Media omitted>`,
  `13/12/2026, 10:04${NNBSP}pm - Mannu: This message was deleted`,
  `13/12/2026, 10:05${NNBSP}pm - Mannu: ok bye <This message was edited>`,
].join('\n');

const IOS = [
  `[12/3/26, 22:01:15] Rahul: what's the plan`,
  `[12/3/26, 22:02:01] Mannu: ${LRM}image omitted`,
  `[12/3/26, 22:02:30] Mannu: movie at 7?`,
  `[12/13/26, 22:03:30] Rahul: done`,
].join('\n');

describe('parseChatExport', () => {
  it('parses Android exports with narrow spaces, continuation lines and system notices', () => {
    const p = parseChatExport(ANDROID, 'WhatsApp Chat with Rahul.txt');
    expect(p.messages.map((m) => `${m.sender}: ${m.text}`)).toEqual([
      'Rahul: kal aa rha h?',
      'Rahul: party 8 baje',
      'Mannu: haan pakka\ncake bhi launga',
      'Mannu: ok bye',
    ]);
    expect(p.skipped).toBe(3);
    expect(p.contactHint).toBe('Rahul');
    expect(new Date(p.messages[0]!.ts).getHours()).toBe(22);
    expect(new Date(p.messages[3]!.ts).getDate()).toBe(13);
  });

  it('parses iPhone exports and detects month-first dates', () => {
    const p = parseChatExport(IOS);
    expect(p.messages).toHaveLength(3);
    expect(p.participants.map((x) => x.name).sort()).toEqual(['Mannu', 'Rahul']);
    const last = new Date(p.messages[2]!.ts);
    expect(last.getMonth()).toBe(11);
    expect(last.getDate()).toBe(13);
  });

  it('guesses which participant is the user from the file name', () => {
    expect(guessMe(parseChatExport(ANDROID, 'WhatsApp Chat with Rahul.txt'))).toBe('Mannu');
    expect(guessMe(parseChatExport(ANDROID))).toBeNull();
  });

  it('builds reply examples with what the other person said', () => {
    const p = parseChatExport(ANDROID, 'WhatsApp Chat with Rahul.txt');
    const ex = exportToExamples(p, 'Mannu', 'n123');
    expect(ex[0]).toMatchObject({ context: 'kal aa rha h? party 8 baje', reply: 'haan pakka\ncake bhi launga', source: 'import', chatKey: 'n123' });
    expect(ex).toHaveLength(2);
  });

  it('returns nothing for unrelated text', () => {
    expect(parseChatExport('hello world\nthis is not an export').messages).toEqual([]);
  });
});
