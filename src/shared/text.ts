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

export type MessageLanguage = 'english' | 'hinglish' | 'hindiRoman' | 'devanagari';

/** Classifies one message by script and by the share of romanised-Hindi words. */
export function classifyLanguage(text: string): MessageLanguage | null {
  if (hasDevanagari(text)) return 'devanagari';
  const words = tokenize(text).filter((w) => /\p{L}/u.test(w));
  if (words.length === 0) return null;
  const hindi = words.filter((w) => HINDI_WORDS.has(w)).length;
  const share = hindi / words.length;
  if (hindi === 0) return 'english';
  if (share >= 0.65 && words.length >= 2) return 'hindiRoman';
  return 'hinglish';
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

/** Rough token estimate for budgeting prompts (~3.5 characters per token for chat text). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/** Collapses whitespace and invisible marks so two renderings of the same text compare equal. */
export function canonical(text: string): string {
  return text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
