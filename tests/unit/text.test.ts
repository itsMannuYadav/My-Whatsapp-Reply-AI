import { describe, expect, it } from 'vitest';
import { canonical, classifyLanguage, extractEmojis, hash, normalizedTokens, similarity, stripEmojis, truncate } from '../../src/shared/text.ts';

describe('emoji handling', () => {
  it('finds simple, skin-toned, ZWJ and flag emojis as single units', () => {
    expect(extractEmojis('haha 😂😂 ok 👍🏽 family 👨‍👩‍👧 flag 🇮🇳')).toEqual(['😂', '😂', '👍🏽', '👨‍👩‍👧', '🇮🇳']);
  });

  it('ignores symbols that are not really emojis', () => {
    expect(extractEmojis('© 2026 ™')).toEqual([]);
  });

  it('strips emojis and tidies whitespace', () => {
    expect(stripEmojis('ok 😂 done 🔥')).toBe('ok done');
  });
});

describe('language classification', () => {
  it('detects plain English', () => {
    expect(classifyLanguage('See you at the station tomorrow')).toBe('english');
  });

  it('detects Hinglish', () => {
    expect(classifyLanguage('bro kal meeting hai kya, I forgot')).toBe('hinglish');
  });

  it('detects mostly romanised Hindi', () => {
    expect(classifyLanguage('haan yaar kal pakka milte hai')).toBe('hindiRoman');
  });

  it('detects Devanagari script', () => {
    expect(classifyLanguage('कल मिलते हैं')).toBe('devanagari');
  });

  it('does not treat common English words as Hindi', () => {
    expect(classifyLanguage('I want to do it so we are done')).toBe('english');
  });

  it('returns null for messages without words', () => {
    expect(classifyLanguage('😂😂')).toBeNull();
  });
});

describe('normalisation and similarity', () => {
  it('folds Hinglish spelling variants and stretched letters', () => {
    expect(normalizedTokens('nhi yaaaar')).toEqual(normalizedTokens('nahi yaar'));
  });

  it('scores similar messages higher than unrelated ones', () => {
    expect(similarity('kab aa rahe ho', 'kab aa rha h tu')).toBeGreaterThan(similarity('kab aa rahe ho', 'the invoice is attached'));
  });

  it('hashes deterministically', () => {
    expect(hash('abc')).toBe(hash('abc'));
    expect(hash('abc')).not.toBe(hash('abd'));
  });

  it('canonicalises invisible characters and whitespace', () => {
    expect(canonical('  hi​  there\n')).toBe('hi there');
  });

  it('truncates with an ellipsis', () => {
    expect(truncate('hello world', 6)).toBe('hello…');
    expect(truncate('short', 10)).toBe('short');
  });
});
