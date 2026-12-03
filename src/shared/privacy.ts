/**
 * Redaction applied to every piece of chat text before it is sent to Groq (when "Mask personal
 * details" is on, the default). The model only needs the conversation's meaning, never the
 * phone numbers, e-mail/UPI addresses, links, card numbers or OTPs in it.
 */

type Replacer = string | ((match: string, ...groups: string[]) => string);

const RULES: readonly [RegExp, Replacer][] = [
  // Links first, so the digits and @ signs inside URLs are not matched by later rules.
  [/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, '[link]'],
  // E-mail and UPI ids (name@bank).
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)*\b/g, '[email]'],
  // OTP / verification codes mentioned as such.
  [/\b(otp|code|pin|password|passcode)(\s*(?:is|:|-)?\s*)\d{4,8}\b/gi, '$1$2[code]'],
  // Card / account / Aadhaar / phone numbers: at least 10 digits, optionally separated.
  // Dates and times ("2026-12-03", "10:30") have fewer digits and are kept.
  [
    /(?<![\w])\+?\d[\d\s().-]{8,}\d(?![\w])/g,
    (m: string) => ((m.match(/\d/g)?.length ?? 0) >= 10 ? m.replace(/^(\s*)[\s\S]*?(\s*)$/, '$1[number]$2') : m),
  ],
];

export function maskPII(text: string): string {
  let out = text;
  for (const [re, replacement] of RULES) {
    out = typeof replacement === 'string' ? out.replace(re, replacement) : out.replace(re, replacement);
  }
  return out;
}

export const PLACEHOLDER_NOTE =
  'Placeholders like [number], [email], [link] and [code] stand for details hidden for privacy; never repeat or invent them.';
