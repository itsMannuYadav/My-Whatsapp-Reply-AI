import { describe, expect, it } from 'vitest';
import { EMPTY_EDIT_PREFS } from '../../src/shared/constants.ts';
import { computeStyleStats, describeEditPrefs, describeSelf, describeStats, styleStrength, strengthLabel } from '../../src/shared/style.ts';

const MINE = [
  'haan bro pakka 😂',
  'kal milte hai',
  'acha thik h',
  'hahaha sahi hai yaar 😂',
  'nhi yaar aaj nahi ho payega',
  'bhai kya scene hai',
  'ok done 👍',
  'sooo good 😂',
  'kab free hai tu?',
  'chal theek hai',
];

describe('computeStyleStats', () => {
  const stats = computeStyleStats(MINE);

  it('returns null without messages', () => {
    expect(computeStyleStats([])).toBeNull();
    expect(computeStyleStats(['  '])).toBeNull();
  });

  it('measures length, emojis and casing', () => {
    expect(stats).not.toBeNull();
    expect(stats!.sampleSize).toBe(10);
    expect(stats!.medianWords).toBeGreaterThanOrEqual(3);
    expect(stats!.medianWords).toBeLessThanOrEqual(4);
    expect(stats!.topEmojis[0]).toBe('😂');
    expect(stats!.emojiRate).toBeCloseTo(0.4, 1);
    expect(stats!.lowercaseStart).toBe(1);
    expect(stats!.endsWithPeriod).toBe(0);
  });

  it('detects a Hinglish-heavy language mix', () => {
    const roman = stats!.language.hinglish + stats!.language.hindiRoman;
    expect(roman).toBeGreaterThan(0.6);
  });

  it('finds the laugh style and short forms', () => {
    expect(['😂', 'hahaha']).toContain(stats!.laugh);
    expect(stats!.elongationRate).toBeGreaterThan(0);
  });

  it('describes the habits in plain language', () => {
    const lines = describeStats(stats!).join('\n');
    expect(lines).toMatch(/lowercase/i);
    expect(lines).toMatch(/full stop/i);
    expect(lines).toMatch(/Hinglish/);
  });
});

describe('self description and edit rules', () => {
  it('turns the onboarding answers into instructions', () => {
    const lines = describeSelf({ language: 'hinglish', emoji: 'lots', length: 'short', gender: 'auto', names: [], vibes: ['funny'], notes: 'never uses full stops' });
    expect(lines.join(' ')).toMatch(/Hinglish.*Loves emojis.*short.*funny.*never uses full stops/s);
  });

  it('needs at least two edits before stating rules', () => {
    expect(describeEditPrefs({ ...EMPTY_EDIT_PREFS, edits: 1, periodRemoved: 1 })).toEqual([]);
  });

  it('states learned corrections', () => {
    const rules = describeEditPrefs({
      ...EMPTY_EDIT_PREFS,
      edits: 4,
      lengthRatio: 0.6,
      periodRemoved: 3,
      substitutions: { 'okay→ok': 3, 'kar→kr': 1 },
    });
    expect(rules.join('\n')).toMatch(/shorter/);
    expect(rules.join('\n')).toMatch(/full stop/);
    expect(rules).toContain('Write "ok", not "okay".');
    expect(rules.join('\n')).not.toMatch(/"kr"/);
  });
});

describe('style strength', () => {
  it('grows with data and stays within 0–100', () => {
    expect(styleStrength(0, false, 0, false)).toBe(0);
    expect(styleStrength(50, false, 0, true)).toBeLessThan(styleStrength(500, true, 5, true));
    expect(styleStrength(100000, true, 100, true)).toBe(100);
    expect(strengthLabel(90)).toBe('Knows you well');
  });
});
