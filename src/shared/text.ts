/**
 * Small, dependency-free text utilities: tokenising chat messages, finding emojis, telling
 * romanised Hindi (Hinglish) apart from English, and hashing ids. Pure functions, unit tested.
 */

/** Emoji, including skin-tone modifiers, ZWJ sequences, flags and keycaps. */
const EMOJI_RE =
  /(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])*)*)/gu;

/** Symbols that are technically pictographic but are not what people mean by "emoji". */
const NOT_EMOJI = new Set(['©', '®', '™', '‼', '↔', '↩', '↪', '▪', '▫', '◻', '◼', '☑', '✔', '✖', '〰']);

export function extractEmojis(text: string): string[] {
  const found = text.match(EMOJI_RE) ?? [];
  return found.filter((e) => !NOT_EMOJI.has(e.replace(/\uFE0F/g, '')));
}

export function hasEmoji(text: string): boolean {
  return extractEmojis(text).length > 0;
}

export function stripEmojis(text: string): string {
  return text.replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();
}

const DEVANAGARI = /[ऀ-ॿ]/;

export function hasDevanagari(text: string): boolean {
  return DEVANAGARI.test(text);
}

/** Lower-cased word tokens (letters, digits, apostrophes), Unicode aware. */
export function tokenize(text: string): string[] {
  return text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
}

export function wordCount(text: string): number {
  return tokenize(text).length;
}

/**
 * Romanised Hindi words that commonly appear in Hinglish chats. Words that are also everyday
 * English (to, me, main, is, do, are, par, so, hi, use, pass, the, ya) are deliberately left out
 * so English messages are not misread as Hinglish.
 */
export const HINDI_WORDS: ReadonlySet<string> = new Set(
  `hai hain hu hoon hun ho tha thi thay raha rha rahi rhi rahe rhe gaya gya gayi gyi gaye gye kar kr karo kro
  karna krna karta krta karti krti kiya kia kiye karke krke kya kyaa kyu kyun kyon kaise kese kaisa kesa kaisi
  kab kaha kahan kidhar kaun kon kitna kitne kitni nahi nahin nhi nai na mat haan haa haanji ji accha acha achha
  achcha thik theek thk sahi bilkul bas bhai yaar yar bhaiya didi dost mai mein mujhe mujhko mera meri mere tera
  teri tere tum tu tumhara tumhari tumhe tujhe aap aapka aapki apna apni apne hum humara hamara hamari unka unki
  uska uski usko wo woh vo ye yeh isko isse usse inko unko kuch kuchh sab sabko sabhi bhi toh ki ka ke ko se pe tak
  liye wala wali wale aur lekin magar phir fir abhi kal aaj parso jaldi der baad pehle pahle waise vaise aise
  aisa aisi jaise jab agar kyunki kyuki isliye chal chalo chalte chalega chalegi dekh dekho dekha suno suna
  bol bolo bola boli bata batao bataya samjha samjhe samajh pata pta malum maloom laga lagta lagti wapas ghar
  khana khaya pani chai paisa paise kaam mast badhiya badiya bohot bahut bhot bht zyada jyada thoda thodi kafi kaafi
  ekdum sach sachi sacchi jhooth pyaar pyar dil yaad khush gussa pagal chup arre arey oye abe shukriya dhanyavad
  namaste milte milenge milna mila aaja aajao aao jao jaa jana jaana aana aaya aayi aaye aya ayi hoga hogi
  honge hua hui hue hota hoti hote sakta sakti sakte skta skti chahiye chahie chahta chahti dena diya dia dedo lena
  liya lia lelo rakh rakho rakha bhej bhejo bheja khud sirf saath sath paas upar niche neeche andar bahar idhar
  udhar yahan yaha wahan waha warna varna matlab mtlb soja bhook bhuk thak thaka thaki chhutti chutti shaadi shadi
  ladka ladki bachcha mummy papa maa nana nani dada dadi chacha bhabhi jiju behen bahan hn haina
  krunga karunga krenge karenge jaunga jaungi aaunga aaungi dunga dungi lunga lungi rhega rahega rhegi rahegi
  kyaa kahin kabhi sabse humko tumko aapko unhe unhone maine tune humne tumne aapne kisi kisko koi kuchbhi
  bahot bilkul zaroor jarur pakka shayad sayad bhagwan bhagvan bey`
    .split(/\s+/)
    .filter(Boolean),
);

/** Chat abbreviations and slang worth copying when the user uses them. */
export const SHORT_FORMS: ReadonlySet<string> = new Set(
  `u ur r y k kk ok okk okie okay pls plz plzz thx thnx thanku ty tysm np idk imo btw brb ttyl gm gn lol lmao rofl
  omg bro bruh sis dude gonna wanna gotta yea yeah yup yep nope nah coz cuz bcz bcoz abt wbu hbu wyd hmu tbh ngl fr
  rn asap nvm msg pic pics frnd frnds nd n h hn nhi kr krna mtlb pta thk bht bhot yr hmm hmmm acha sry sorryy`
    .split(/\s+/)
    .filter(Boolean),
);

/** Common English words: tells English apart from other Indian languages typed in Latin script. */
const ENGLISH_WORDS: ReadonlySet<string> = new Set(
  `a an the and or but if so to of in on at by for with from up out is am are was were be been have has had do does
  did i me my you your he him his she her it its we us our they them their this that these those what which who when
  where why how all any some no not only can will would should could just now then there here also about into as
  get got go going come coming see know think want need like love miss let make take give tell say said send sent
  call done good great nice fine sure okay ok yes yeah yep no nope thanks thank please sorry hi hey hello bye night
  morning today tomorrow yesterday time day week weekend later soon again still yet already very really too much
  more most one two three first last next new old way back home work office meeting class school college exam
  wait free busy reach reached leaving left right well bad happy birthday congrats congratulations dear sir madam
  ma'am kindly regards update updated revert share report deck client team plan plans movie food lunch dinner
  people everyone everybody something anything nothing don't can't won't i'm it's that's what's let's i'll you're
  im dont cant wont ill youre thats whats lets u ur r pls plz lol omg bro dude guys`
    .split(/\s+/)
    .filter(Boolean),
);

export type MessageLanguage = 'english' | 'hinglish' | 'hindiRoman' | 'devanagari' | 'indic' | 'otherRoman';

/** Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam scripts. */
const OTHER_INDIC = /[ঀ-෿]/;

/**
 * Classifies one message by script and vocabulary: English, Hinglish / romanised Hindi, Hindi in
 * Devanagari, another Indian script ('indic'), or another language typed in Latin script
 * ('otherRoman', e.g. Tanglish, Banglish, Manglish) — which must not be mistaken for English.
 */
export function classifyLanguage(text: string): MessageLanguage | null {
  if (hasDevanagari(text)) return 'devanagari';
  if (OTHER_INDIC.test(text)) return 'indic';
  const words = tokenize(text).filter((w) => /\p{L}/u.test(w));
  if (words.length === 0) return null;
  const hindi = words.filter((w) => HINDI_WORDS.has(w)).length;
  const share = hindi / words.length;
  if (hindi === 0) {
    const english = words.filter((w) => ENGLISH_WORDS.has(w) || SHORT_FORMS.has(w)).length;
    return words.length <= 2 || english / words.length >= 0.4 ? 'english' : 'otherRoman';
  }
  if (share >= 0.65 && words.length >= 2) return 'hindiRoman';
  return 'hinglish';
}

const FEMALE_SELF: readonly [RegExp, number][] = [
  [/\b(?:rahi|rhi|rhii)\s+(?:hu|hoon|hun|hoo|hu+n?)\b/giu, 2],
  [/\b\p{L}{2,}(?:ti)\s+(?:hu|hoon|hun|hoo)\b/giu, 1.5],
  [/\b\p{L}+(?:ungi|ungii|oongi|ugi)\b/giu, 2],
  [/\b(?:mar|thak|so|bhool|bhul|pahunch|pohoch|nikal|ruk|baith|pagal ho)\s+(?:gayi|gyi|gai)\b/giu, 1],
  [/\b(?:yete|jate|aale|gele|nighale|pochle)\b/giu, 0.5],
  [/रही\s+(?:हूँ|हूं|हू)|ती\s+(?:हूँ|हूं)|ूँगी|ूंगी|[उऊ][ँं]?गी/gu, 2],
];
const MALE_SELF: readonly [RegExp, number][] = [
  [/\b(?:raha|rha|rhaa)\s+(?:hu|hoon|hun|hoo|hu+n?)\b/giu, 2],
  [/\b\p{L}{2,}(?:ta)\s+(?:hu|hoon|hun|hoo)\b/giu, 1.5],
  [/\b\p{L}+(?:unga|ungaa|oonga|uga)\b/giu, 2],
  [/\b(?:mar|thak|so|bhool|bhul|pahunch|pohoch|nikal|ruk|baith|pagal ho)\s+(?:gaya|gya|gaye)\b/giu, 1],
  [/\b(?:yeto|jato|aalo|gelo|nighalo|pochlo)\b/giu, 0.5],
  [/रहा\s+(?:हूँ|हूं|हू)|ता\s+(?:हूँ|हूं)|ूँगा|ूंगा|[उऊ][ँं]?गा/gu, 2],
];

/**
 * Hindi, Urdu, Punjabi and Marathi verbs change with the speaker's gender ("main aa rahi hu" vs
 * "main aa raha hu"). Guesses the user's gender from their own first-person verb forms so replies
 * get it right; null when the messages don't say.
 */
export function detectSelfGender(texts: readonly string[]): 'female' | 'male' | null {
  return weigh(texts, FEMALE_SELF, MALE_SELF);
}

const FEMALE_YOU: readonly [RegExp, number][] = [
  [/\b(?:kaisi|rahi|rhi|gayi|gyi|sakti|wali)\s+(?:ho|hoo)\b/giu, 2],
  [/\b(?:aao|karo|jao|milo|chalo|khao|batao|do|lo|ruko|bolo|dekho|suno|niklo|pahuncho|bhejo)gi\b/giu, 2],
  [/\b(?:tu|tum)\b[^.?!\n]{0,25}?\b(?:rahi|rhi|gayi|gyi|kaisi|milegi|aayegi|aaegi|karegi|jayegi|jaegi|chalegi)\b/giu, 1.5],
  [/\bkya\s+kar\s+(?:rahi|rhi)\b/giu, 1.5],
  [/\bkab\s+(?:milegi|aayegi|aaegi|chalegi|niklegi|pahunchegi)\b/giu, 1],
  [/(?:रही|गई|कैसी)\s+हो|ओगी/gu, 2],
];
const MALE_YOU: readonly [RegExp, number][] = [
  [/\b(?:tu|tum)\b[^.?!\n]{0,25}?\b(?:raha|rha|gaya|gya|kaisa|milega|aayega|aaega|karega|jayega|jaega)\b/giu, 1.5],
  [/\bkya\s+kar\s+(?:raha|rha)\b/giu, 1.5],
  [/\bkab\s+(?:milega|aayega|aaega|niklega|pahunchega)\b/giu, 1],
  [/\b(?:kaisa|raha|rha|gaya|gya)\s+(?:hai|h)\s+(?:bhai|bro|beta)\b/giu, 1],
  [/क्या\s+कर\s+रहा|(?:तू|तुम)[^।?!\n]{0,25}?(?:रहा|गया|कैसा|मिलेगा|आएगा)/gu, 1.5],
];

function weigh(texts: readonly string[], female: readonly [RegExp, number][], male: readonly [RegExp, number][]): 'female' | 'male' | null {
  let f = 0;
  let m = 0;
  for (const text of texts) {
    for (const [re, w] of female) f += (text.match(re)?.length ?? 0) * w;
    for (const [re, w] of male) m += (text.match(re)?.length ?? 0) * w;
  }
  if (f >= 1 && f >= m * 2) return 'female';
  if (m >= 1 && m >= f * 2) return 'male';
  return null;
}

/**
 * The same idea from the other side: in a one-to-one chat, how the other person addresses Me
 * ("kaisi ho", "kya kar rahi", "kab aaogi") also tells Me's gender. Null when unclear.
 */
export function detectAddressedGender(texts: readonly string[]): 'female' | 'male' | null {
  return weigh(texts, FEMALE_YOU, MALE_YOU);
}

/** Masculine / feminine endings of the same Hindi word ("leta/leti", "गया/गई"). */
const GENDER_ENDINGS: readonly [masc: string, fem: string][] = [
  ['a', 'i'],
  ['aa', 'ii'],
  ['a', 'ee'],
  ['ा', 'ी'],
  ['या', 'ई'],
];

/** Verb forms that, without "hoon" after them, still speak about Me: futures and a few perfects. */
const SELF_VERB = /(?:unga|oonga|uga|ूँगा|ूंगा|ऊँगा|ऊंगा)$|^(?:raha|rha|gaya|gya|tha|sakta|paya|paaya|chuka|रहा|गया|था|सकता|पाया|चुका)$/i;

/** First-person future endings, always about Me: [masculine, feminine, gender-free plural]. */
const FUTURE_ENDINGS: readonly [string, string, string][] = [
  ['oonga', 'oongi', 'enge'],
  ['unga', 'ungi', 'enge'],
  ['ऊँगा', 'ऊँगी', 'एँगे'],
  ['ऊंगा', 'ऊंगी', 'एंगे'],
  ['ूँगा', 'ूँगी', 'ेंगे'],
  ['ूंगा', 'ूंगी', 'ेंगे'],
];
/** Whole words that are Me's only with "hoon" after them ("aa rahi hoon", "थक गया हूँ"). */
const AUX_WORDS: readonly [string, string, string][] = [
  ['raha', 'rahi', 'rahe'],
  ['rha', 'rhi', 'rhe'],
  ['gaya', 'gayi', 'gaye'],
  ['gya', 'gyi', 'gye'],
  ['aaya', 'aayi', 'aaye'],
  ['chuka', 'chuki', 'chuke'],
  ['रहा', 'रही', 'रहे'],
  ['गया', 'गई', 'गए'],
  ['आया', 'आई', 'आए'],
  ['चुका', 'चुकी', 'चुके'],
];
/** Habitual endings, Me's with "hoon" after them ("leta hoon", "करती हूँ"). */
const AUX_ENDINGS: readonly [string, string, string][] = [
  ['ta', 'ti', 'te'],
  ['ता', 'ती', 'ते'],
];
/** Words that look like those verbs but aren't ("pati hu", "lungi"). */
const NOT_VERBS: ReadonlySet<string> = new Set(['pati', 'beti', 'poti', 'naati', 'beta', 'pota', 'naata', 'rishta', 'data', 'lungi', 'पति', 'बेटी', 'बेटा']);

type Inflection = 'male' | 'female' | 'neutral';

/** The same verb for another speaker: "leta" → "leti" / "lete", "दूँगा" → "दूँगी" / "देंगे". Null if it isn't one. */
function inflect(word: string, to: Inflection, withAux: boolean): string | null {
  const lower = word.toLowerCase();
  if (NOT_VERBS.has(lower)) return null;
  const pick = (forms: readonly [string, string, string]): string => (to === 'male' ? forms[0] : to === 'female' ? forms[1] : forms[2]);
  const build = (stem: string, ending: string): string => {
    const out = `${stem}${/^[a-z]/i.test(stem) && /[aeiou]$/i.test(stem) && ending.startsWith('e') ? 'y' : ''}${ending}`;
    return /^[A-Z]/.test(word) ? out.charAt(0).toUpperCase() + out.slice(1) : out;
  };
  for (const forms of FUTURE_ENDINGS) {
    for (const ending of [forms[0], forms[1]]) {
      if (lower.endsWith(ending) && lower.length > ending.length) return build(word.slice(0, -ending.length), pick(forms));
    }
  }
  if (!withAux) return null;
  for (const forms of AUX_WORDS) if (lower === forms[0] || lower === forms[1]) return build('', pick(forms));
  for (const forms of AUX_ENDINGS) {
    for (const ending of [forms[0], forms[1]]) {
      if (lower.endsWith(ending) && lower.length - ending.length >= 2) return build(word.slice(0, -ending.length), pick(forms));
    }
  }
  return null;
}

function splitGenderPair(a: string, b: string): [masc: string, fem: string] | null {
  // "raha/i": the second half is only the ending.
  if (b === 'i' || b === 'ी') b = a.slice(0, -1) + b;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ] as const) {
    for (const [m, f] of GENDER_ENDINGS) {
      if (x.toLowerCase().endsWith(m) && y.toLowerCase().endsWith(f) && x.slice(0, -m.length).toLowerCase() === y.slice(0, -f.length).toLowerCase() && x.length - m.length >= 1) {
        return [x, y];
      }
    }
  }
  return null;
}

/** The gender-free (respectful plural) form of a masculine Hindi verb: dunga → denge, tha → the. */
function neutralForm(masc: string): string {
  const known = inflect(masc, 'neutral', true);
  if (known) return known;
  const ends = (s: string): boolean => masc.toLowerCase().endsWith(s);
  if (ends('uga')) return `${masc.slice(0, -3)}enge`;
  if (ends('या')) return `${masc.slice(0, -2)}ए`;
  if (ends('ा')) return `${masc.slice(0, -1)}े`;
  if (ends('aa')) return `${masc.slice(0, -2)}e`;
  if (ends('a')) return `${masc.slice(0, -1)}e`;
  return masc;
}

const pluralAux = (aux: string): string => aux.replace(/\S+$/, (w) => (/^[a-z]/i.test(w) ? 'hain' : 'हैं'));

/**
 * Makes Me's own Hindi verbs agree with Me's gender, whatever the model wrote. Models slip into the
 * masculine even when told Me is a woman ("book kar leta hu"), and when Me's gender is unknown they
 * default to it or hedge with both forms ("dekh leta/leti hoon", "मिलूँगा/मिलूँगी"), which nobody
 * sends. Only unmistakably first-person forms change: futures ("karunga", "दूँगी") and "-ta / raha /
 * gaya + hoon". With a known gender they take Me's form; otherwise the gender-free respectful one
 * ("dekh lete hain", "मिलेंगे", "hum aa rahe hain"). "beta/beti", "kaisa/kaisi hai" are left alone.
 */
export function settleSelfGender(text: string, gender: 'female' | 'male' | null): string {
  if (!/\/|unga|ungi|oong|ूँग|ूंग|ऊँग|ऊंग|\bh(?:oo?n?|u|un)\b|हूँ|हूं|हू/i.test(text)) return text;
  const MARK = '\u0001';
  const to: Inflection = gender ?? 'neutral';
  const settled = text.replace(
    /(?<![\p{L}\p{M}])([\p{L}\p{M}]+)(?:\/([\p{L}\p{M}]+))?((?:\s+(?:hoon|hun|hu|hoo|हूँ|हूं|हू))(?![\p{L}\p{M}]))?/gu,
    (whole, a: string, b: string | undefined, aux: string | undefined = '') => {
      if (b !== undefined) {
        const pair = splitGenderPair(a, b);
        // Only Me's own verbs: "beta/beti", "kaisa/kaisi hai" or "uska/uski" are about someone else.
        if (!pair || !(aux || SELF_VERB.test(pair[0]))) return whole;
        if (gender) return `${gender === 'male' ? pair[0] : pair[1]}${aux}`;
        return `${MARK}${neutralForm(pair[0])}${pluralAux(aux)}`;
      }
      const next = inflect(a, to, aux !== '');
      if (next === null || next === a) return whole;
      return to === 'neutral' ? `${MARK}${next}${pluralAux(aux)}` : `${next}${aux}`;
    },
  );
  // "main aa rahe hain" → "hum aa rahe hain": only the "I" just before a rewritten verb.
  return settled
    .replace(new RegExp(`(^|[\\s,.!?।])(main|mai|मैं)((?:\\s+[\\p{L}\\p{M}]+){0,3}\\s+)${MARK}`, 'giu'), (_w, pre: string, pron: string, gap: string) => {
      const hum = pron === 'मैं' ? 'हम' : pron[0] === 'M' ? 'Hum' : 'hum';
      return `${pre}${hum}${gap}`;
    })
    .replaceAll(MARK, '');
}

/** True when a message is only emoji (a reaction), ignoring spaces. */
export function isEmojiOnly(text: string): boolean {
  return hasEmoji(text) && stripEmojis(text).replace(/[\s️‍]/g, '') === '';
}

const VARIANTS: Record<string, string> = {
  nhi: 'nahi',
  nai: 'nahi',
  nahin: 'nahi',
  kr: 'kar',
  krna: 'karna',
  kro: 'karo',
  rha: 'raha',
  rhi: 'rahi',
  gya: 'gaya',
  gyi: 'gayi',
  acha: 'accha',
  achha: 'accha',
  thk: 'theek',
  thik: 'theek',
  bht: 'bahut',
  bhot: 'bahut',
  bohot: 'bahut',
  kyu: 'kyun',
  kyon: 'kyun',
  pta: 'pata',
  u: 'you',
  ur: 'your',
  r: 'are',
  pls: 'please',
  plz: 'please',
  thx: 'thanks',
  ty: 'thanks',
  okk: 'ok',
  okay: 'ok',
  k: 'ok',
  kk: 'ok',
  yeah: 'yes',
  yea: 'yes',
  yup: 'yes',
  yep: 'yes',
  haan: 'yes',
  haa: 'yes',
};

/**
 * Tokens normalised for similarity search: spelling variants folded together and stretched
 * letters shortened ("sooo" → "soo"), so "nhi yaar" and "nahi yaaar" look alike.
 */
export function normalizedTokens(text: string): string[] {
  return tokenize(text).map((t) => {
    const short = t.replace(/(.)\1{2,}/gu, '$1$1');
    return VARIANTS[short] ?? short;
  });
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Character trigram profile, robust to small spelling differences. */
export function trigrams(text: string): Set<string> {
  const s = ` ${normalizedTokens(text).join(' ')} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= s.length; i++) out.add(s.slice(i, i + 3));
  return out;
}

export function similarity(a: string, b: string): number {
  const ta = new Set(normalizedTokens(a));
  const tb = new Set(normalizedTokens(b));
  return 0.55 * jaccard(ta, tb) + 0.45 * jaccard(trigrams(a), trigrams(b));
}

/** cyrb53: fast, well-distributed 53-bit string hash (not cryptographic). */
export function hash(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * Token estimate for budgeting prompts, by script. Measured against Groq's GPT-OSS and Qwen
 * tokenizers (December 2026) and rounded towards the more expensive one:
 *   English ~4.1 chars/token, Hinglish ~2.8, Devanagari ~2.2, Bengali/Tamil ~2,
 *   Telugu ~1.6, Gurmukhi ~1.2, and an emoji costs 2–3 tokens.
 * A flat "3.5 characters per token" undercounted Indian scripts up to 3x, so prompts for Hindi,
 * Punjabi or Telugu chats blew past the free per-minute limit.
 */
export function estimateTokens(text: string): number {
  let tokens = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80) tokens += 1 / 3; // ASCII: English and romanised Indian languages
    else if (cp >= 0x0900 && cp <= 0x09ff) tokens += 1 / 1.8; // Devanagari, Bengali
    else if (cp >= 0x0a00 && cp <= 0x0a7f) tokens += 1; // Gurmukhi
    else if (cp >= 0x0a80 && cp <= 0x0b7f) tokens += 1 / 1.3; // Gujarati, Odia
    else if (cp >= 0x0b80 && cp <= 0x0bff) tokens += 1 / 1.8; // Tamil
    else if (cp >= 0x0c00 && cp <= 0x0dff) tokens += 1 / 1.4; // Telugu, Kannada, Malayalam
    else if (cp === 0xfe0f || cp === 0x200d || (cp >= 0x1f3fb && cp <= 0x1f3ff)) tokens += 1; // emoji modifiers, ZWJ
    else if (cp >= 0x1f000 || (cp >= 0x2600 && cp <= 0x27bf)) tokens += 2.6; // emoji and pictographs
    else tokens += 1; // other non-ASCII (accents, punctuation, other scripts)
  }
  return Math.ceil(tokens);
}

/** Collapses whitespace and invisible marks so two renderings of the same text compare equal. */
export function canonical(text: string): string {
  return text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
