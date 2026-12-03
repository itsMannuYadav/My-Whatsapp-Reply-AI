import { describe, expect, it } from 'vitest';
import { makeExample } from '../../src/shared/learning.ts';
import { sampleForAnalysis, selectExamples } from '../../src/shared/retrieval.ts';

const NOW = Date.UTC(2026, 11, 3);

const corpus = [
  makeExample('other', 'kab aa rha hai tu', 'bas 10 min me', 'chat', '1', NOW - 1000),
  makeExample('other', 'did you send the report', 'yes sent it this morning', 'chat', '2', NOW - 1000),
  makeExample('c1', 'happy birthday!!', 'thank youuu 🥹', 'chat', '3', NOW - 1000),
  makeExample('c1', 'kab tak aayega', 'nikal gaya hu, 15 min', 'edited', '4', NOW - 1000),
  makeExample('other', 'kab aa rha hai tu', 'bas 10 min me', 'chat', '5', NOW - 2000),
];

describe('selectExamples', () => {
  it('prefers replies to similar messages, from the same chat, and user-corrected ones', () => {
    const picked = selectExamples(corpus, { chatKeys: ['c1'], incoming: 'kab aa rahe ho?', limit: 2, maxChars: 2000, now: NOW });
    expect(picked.map((e) => e.reply)).toContain('nikal gaya hu, 15 min');
    expect(picked.map((e) => e.reply)).toContain('bas 10 min me');
  });

  it('avoids near-duplicate replies and respects the character budget', () => {
    const picked = selectExamples(corpus, { chatKeys: [], incoming: 'kab aa rha hai', limit: 5, maxChars: 2000, now: NOW });
    expect(picked.filter((e) => e.reply === 'bas 10 min me')).toHaveLength(1);
    const tiny = selectExamples(corpus, { chatKeys: [], incoming: 'kab', limit: 5, maxChars: 60, now: NOW });
    expect(tiny.length).toBeLessThanOrEqual(1);
  });

  it('returns nothing for an empty corpus', () => {
    expect(selectExamples([], { chatKeys: [], incoming: 'hi', limit: 3, maxChars: 100 })).toEqual([]);
  });
});

describe('sampleForAnalysis', () => {
  it('samples unique replies across the corpus within the budget', () => {
    const s = sampleForAnalysis(corpus, 10, 1000);
    expect(new Set(s).size).toBe(s.length);
    expect(s.length).toBe(4);
  });
});
