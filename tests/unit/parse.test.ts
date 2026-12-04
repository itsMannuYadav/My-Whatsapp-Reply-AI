import { describe, expect, it } from 'vitest';
import { cleanReply, extractJson, parseReplies, parseStyleGuide, parseSummary } from '../../src/shared/parse.ts';

describe('extractJson', () => {
  it('handles plain, fenced and prose-wrapped JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('Sure! Here you go: {"a":{"b":"}"}} hope it helps')).toEqual({ a: { b: '}' } });
    expect(extractJson('no json here')).toBeNull();
  });
});

describe('parseReplies', () => {
  it('parses the structured answer', () => {
    const r = parseReplies(
      JSON.stringify({
        understanding: 'They ask if you are coming',
        replies: [
          { label: 'Say yes', text: 'haan pakka' },
          { label: 'Ask', text: 'kitne baje?' },
          { label: 'Decline', text: 'aaj nahi yaar' },
        ],
      }),
      'req',
    );
    expect(r?.understanding).toBe('They ask if you are coming');
    expect(r?.suggestions.map((s) => s.text)).toEqual(['haan pakka', 'kitne baje?', 'aaj nahi yaar']);
    expect(new Set(r?.suggestions.map((s) => s.id)).size).toBe(3);
  });

  it('cleans prefixes, quotes, duplicates and missing labels', () => {
    const r = parseReplies('{"replies":[{"text":"Me: \\"ok bro\\""},{"text":"ok bro"},{"label":"","text":"1. kab?"},"sure"]}');
    expect(r?.suggestions.map((s) => s.text)).toEqual(['ok bro', 'kab?', 'sure']);
    expect(r?.suggestions[1]?.label).toBe('Option 2');
  });

  it('falls back to numbered lines when the model ignored JSON', () => {
    const r = parseReplies('Here are some options:\n1. haan\n2. nahi\n3. shayad');
    expect(r?.suggestions.map((s) => s.text)).toEqual(['haan', 'nahi', 'shayad']);
  });

  it('keeps at most three suggestions and returns null when empty', () => {
    expect(parseReplies('{"replies":["a","b","c","d"]}')?.suggestions).toHaveLength(3);
    expect(parseReplies('{"replies":[]}')).toBeNull();
    expect(parseReplies('')).toBeNull();
  });

  it('keeps quotes that belong to the message', () => {
    expect(cleanReply('"ok" he said "fine"')).toBe('"ok" he said "fine"');
  });
});

describe('parseStyleGuide', () => {
  it('reads the analysis answer', () => {
    const g = parseStyleGuide('{"summary":"Chill Hinglish texter.","traits":["lowercase"],"phrases":["scene kya hai"],"avoid":["full stops"]}');
    expect(g?.traits).toEqual(['lowercase']);
  });

  it('rejects empty analyses', () => {
    expect(parseStyleGuide('{"summary":"","traits":[]}')).toBeNull();
  });
});

describe('parseSummary', () => {
  it('keeps short, real points and drops placeholders', () => {
    const parts = parseSummary(
      JSON.stringify({ gist: ['Release moved to Friday', '  '], forYou: ['Neha: send notes', 'None'], todo: ['n/a', 'QA Thursday', 'x'.repeat(400)] }),
    );
    expect(parts?.gist).toEqual(['Release moved to Friday']);
    expect(parts?.forYou).toEqual(['Neha: send notes']);
    expect(parts?.todo[0]).toBe('QA Thursday');
    expect(parts?.todo[1]?.length).toBe(220);
  });

  it('returns null when there is nothing', () => {
    expect(parseSummary('{"gist": [], "forYou": [], "todo": []}')).toBeNull();
    expect(parseSummary('not json')).toBeNull();
  });
});
