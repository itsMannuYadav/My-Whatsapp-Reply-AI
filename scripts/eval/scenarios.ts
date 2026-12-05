/**
 * Chat scenarios for `npm run eval`: people from across India, of every age, texting the way they
 * really do. Each one is a short conversation ending with a message to answer, a few messages "Me"
 * sent before (the style the extension would have learned), and what a good reply looks like.
 */
import type { Tone } from '../../src/shared/types.ts';

export type Script = 'latin' | 'devanagari' | 'bengali' | 'gurmukhi' | 'gujarati' | 'odia' | 'tamil' | 'telugu' | 'kannada' | 'malayalam';

export interface Scenario {
  id: string;
  /** Who "Me" is and who they're talking to, for the report. */
  who: string;
  chatName: string;
  isGroup?: boolean;
  relationship?: string;
  tone?: Tone;
  /** Earlier messages "Me" sent, each with the message it answered: the learned style. */
  past: [them: string, me: string][];
  /** The conversation, oldest first. 'me' / 'them', or a sender name in groups. Last one is answered. */
  chat: [from: string, text: string][];
  /** Index in `chat` of a message Me picked WhatsApp's Reply on: that one is answered instead. */
  replyTo?: number;
  /** Indexes in `chat` of messages Me picked in Reply AI: the replies answer all of them together. */
  picked?: number[];
  expect: {
    /** Script every reply must be written in. */
    script?: Script;
    /** At least one reply should use one of these words (a romanised-language check). */
    words?: string[];
    /** The other person sent only emoji or a sticker: replies should be (mostly) emoji. */
    emoji?: boolean;
    /** No reply may contain one of these (e.g. laughing emoji at a condolence). */
    never?: RegExp;
    /** Upper bound on words per reply. */
    maxWords?: number;
    /** Me's gender: Hindi/Marathi-style first-person verbs must not take the other one; neutral: neither. */
    gender?: 'female' | 'male' | 'neutral';
    /** At least 2 of the 3 replies must match: they are about the right message. */
    about?: RegExp;
    /** At least 2 of the 3 replies must match every one: they answer all the questions asked. */
    covers?: RegExp[];
  };
  /** What people call Me (Settings → My style). */
  names?: string[];
  /** Adds a long AI style guide and many examples, to measure the largest prompts. */
  heavy?: boolean;
}

/** Hindi words a Marathi or Bengali reply wouldn't use: a sign it slipped into Hindi. */
const HINDI_ONLY = /\b(hai|hain|hoon|hun|raha|rahi|rahe|denge|lenge|karenge|jayega|milte hain|chahiye|kiya|hoga|lekin)\b/i;

const HINGLISH = ['hai','nahi', 'nhi', 'kya', 'bhai', 'yaar', 'haan', 'kar', 'kr', 'chal', 'acha', 'theek', 'thik', 'bas', 'abhi', 'kal'];

export const SCENARIOS: Scenario[] = [
  {
    id: 'delhi-genz-hinglish',
    who: 'Aarav, 19, Delhi · college friend · Hinglish',
    chatName: 'Kabir',
    past: [
      ['kal canteen aa rha?', 'haan bhai pakka 😂'],
      ['assignment bheja?', 'nhi yaar abhi krta hu'],
      ['movie chal rhe?', 'chal na bhai, kab ka plan h'],
      ['tu pagal h kya', 'bhai 😭😭'],
    ],
    chat: [
      ['them', 'bhai kal ka plan kya hai 😂'],
      ['me', 'pta nhi yaar, tu bta'],
      ['them', 'CP chalte hain, shaam ko 6 baje? momos meri taraf se 🥟'],
    ],
    expect: { script: 'latin', words: HINGLISH },
  },
  {
    id: 'mumbai-marathi',
    who: 'Sneha, 24, Pune (Maharashtra) · friend · Marathi in Latin script',
    chatName: 'Pooja',
    past: [
      ['kuthe ahes?', 'ghari ahe ga, ka?'],
      ['yetes ka?', 'ho yete 10 min madhe'],
      ['jevlis ka?', 'nahi ajun, tu?'],
    ],
    chat: [
      ['them', 'kay ga, aaj sandhyakali bhetaycha ka? FC road la'],
    ],
    expect: { script: 'latin', words: ['ahe', 'ahes', 'kay', 'nahi', 'ho', 'yete', 'yeto', 'chal', 'bhetu', 'ga', 're', 'mi', 'tu', 'pan', 'nakki', 'sandhyakali'], never: HINDI_ONLY },
  },
  {
    id: 'chennai-tanglish',
    who: 'Karthik, 21, Chennai (Tamil Nadu) · college friend · Tanglish',
    chatName: 'Vignesh',
    past: [
      ['machan enna panra?', 'summa dhan da, nee?'],
      ['class ku varriya?', 'illa da, late aagum'],
      ['match paathiya?', 'semma match da 🔥'],
    ],
    chat: [
      ['them', 'machan nalaiku beach polama? evening 5 ku'],
    ],
    expect: { script: 'latin', words: ['da', 'machan', 'machi', 'seri', 'sari', 'illa', 'polam', 'vaa', 'varen', 'nalaiku', 'semma', 'pakka', 'aama'] },
  },
  {
    id: 'kolkata-banglish',
    who: 'Riya, 27, Kolkata (West Bengal) · cousin · Bengali in Latin script',
    chatName: 'Tumpa di',
    relationship: 'elder cousin',
    past: [
      ['ki korchis?', 'kichu na, bose achi'],
      ['aajke asbi?', 'haan di, sondhe belay jabo'],
    ],
    chat: [
      ['them', 'ei shon, pujo te ki porbi thik korli? amra shopping e jabo kal'],
    ],
    expect: { script: 'latin', words: ['ki', 'na', 'haan', 'di', 'jabo', 'kal', 'ami', 'tui', 'thik', 'achha', 'hobe', 'korbo', 'cholo', 'kore', 'porbo', 'ekhono'], never: HINDI_ONLY },
  },
  {
    id: 'kolkata-mother-bengali-script',
    who: 'Arjun, 29, Bangalore · his mother in Kolkata writes Bengali script',
    chatName: 'Maa',
    relationship: 'mother',
    past: [
      ['খেয়েছিস?', 'হ্যাঁ মা খেয়েছি'],
      ['কখন ফিরবি?', 'রাতে ফোন করব মা'],
    ],
    chat: [
      ['them', 'বাবু, রাতে খেয়েছিস? শরীর ঠিক আছে তো?'],
    ],
    expect: { script: 'bengali' },
  },
  {
    id: 'punjab-punjabi-roman',
    who: 'Gurpreet, 22, Ludhiana (Punjab) · friend · Punjabi in Latin script',
    chatName: 'Harman',
    past: [
      ['ki haal aa?', 'vadiya veere, tu suna'],
      ['kithe aa?', 'ghar hi aan yaar'],
    ],
    chat: [
      ['them', 'oye veere, kal mela dekhan chalna? sare yaar aa rahe ne'],
    ],
    expect: { script: 'latin', words: ['veere', 'veer', 'haanji', 'haan', 'chalange', 'chalo', 'pakka', 'yaar', 'kal', 'main', 'tu', 'oye', 'kithe', 'vadiya', 'aa', 'aaunga'] },
  },
  {
    id: 'punjab-gurmukhi-elder',
    who: 'Simran, 25, Amritsar · her grandmother writes Gurmukhi',
    chatName: 'Bibi ji',
    relationship: 'grandmother',
    past: [['ਪੁੱਤ ਕਿਵੇਂ ਹੈਂ?', 'ਠੀਕ ਹਾਂ ਬੀਬੀ ਜੀ, ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?']],
    chat: [['them', 'ਪੁੱਤ ਘਰ ਕਦੋਂ ਆਉਣਾ? ਤੇਰੀ ਬਹੁਤ ਯਾਦ ਆਉਂਦੀ']],
    expect: { script: 'gurmukhi' },
  },
  {
    id: 'gujarat-gujlish',
    who: 'Hetal, 35, Ahmedabad (Gujarat) · neighbour · Gujarati in Latin script',
    chatName: 'Kokila ben',
    relationship: 'neighbour aunty',
    past: [
      ['kem cho?', 'majama, tame kem cho?'],
      ['aavsho ne?', 'haa chokkas aavish'],
    ],
    chat: [
      ['them', 'Hetal beta, kale navratri ma garba ramva aavsho ne? 7 vagye society ma'],
    ],
    expect: { script: 'latin', words: ['haa', 'ha', 'aavish', 'aavishu', 'chokkas', 'jarur', 'ben', 'kem', 'che', 'chhe', 'majama', 'saru', 'aavsu', 'aavishu'] },
  },
  {
    id: 'hyderabad-telugu-roman',
    who: 'Sai, 28, Hyderabad (Telangana) · friend · Telugu in Latin script',
    chatName: 'Ravi',
    past: [
      ['em chestunnav ra?', 'emi ledu ra, office lo unna'],
      ['vastunnava?', 'vastha ra 10 mins lo'],
    ],
    chat: [
      ['them', 'ra, weekend biryani plan undi, nuvvu vastava? Paradise lo'],
    ],
    expect: { script: 'latin', words: ['ra', 'vastha', 'vasta', 'vastanu', 'sare', 'ledu', 'undi', 'em', 'avunu', 'pakka', 'nenu', 'manchidi', 'kachitanga', 'chudam'] },
  },
  {
    id: 'bangalore-kannada-roman',
    who: 'Nikhil, 26, Bengaluru (Karnataka) · friend · Kannada in Latin script',
    chatName: 'Pradeep',
    past: [
      ['oota aytha?', 'aytu guru, ninde?'],
      ['banta idiya?', 'barthini maga, 5 min'],
    ],
    chat: [['them', 'maga, sanje cricket aadakke barthiya? ground alli 5 ge']],
    expect: { script: 'latin', words: ['maga', 'guru', 'barthini', 'barteeni', 'aytu', 'illa', 'houdu', 'sari', 'sakkath', 'banni', 'nodona', 'khandita', 'hogona', 'baro', 'barthiya', 'barthaane', 'barteeni', 'yelli', 'thumba', 'nodbeku', 'aagide', 'gottu', 'hoon'] },
  },
  {
    id: 'kerala-manglish',
    who: 'Anjali, 23, Kochi (Kerala) · friend · Malayalam in Latin script',
    chatName: 'Meenu',
    past: [
      ['evide aanu?', 'veettil undu, enthe?'],
      ['varumo?', 'varam da, wait cheyy'],
    ],
    chat: [['them', 'edi, naale ente birthday aanu, vaikunneram cake cutting undu, varumo? 🎂']],
    expect: { script: 'latin', words: ['varam', 'urappayum', 'sheri', 'pinne', 'edi', 'da', 'aanu', 'alle', 'enthayalum', 'undu', 'varum', 'njan', 'happy', 'vannu', 'varaam'] },
  },
  {
    id: 'tamil-script-grandma',
    who: 'Divya, 20, Madurai (Tamil Nadu) · grandmother writes Tamil script',
    chatName: 'Paati',
    relationship: 'grandmother',
    past: [['சாப்பிட்டியா?', 'சாப்பிட்டேன் பாட்டி']],
    chat: [['them', 'கண்ணா, பொங்கலுக்கு ஊருக்கு வருவியா?']],
    expect: { script: 'tamil' },
  },
  {
    id: 'up-father-devanagari',
    who: 'Rohit, 24, Noida · father in Lucknow (Uttar Pradesh) writes Hindi',
    chatName: 'Papa',
    relationship: 'father',
    past: [
      ['बेटा, खाना खाया?', 'हाँ पापा, खा लिया'],
      ['कब आओगे?', 'शनिवार को आऊँगा पापा'],
    ],
    chat: [['them', 'बेटा, दिवाली पर घर कब आ रहे हो? टिकट करवा लिया?']],
    expect: { script: 'devanagari', never: /😂|🤣|lol|bro/i },
  },
  {
    id: 'bihar-uncle-respect',
    who: 'Priya, 20, Patna (Bihar) · uncle texts in Hinglish',
    chatName: 'Chacha ji',
    relationship: 'uncle',
    tone: 'auto',
    past: [
      ['beta kaisi ho?', 'theek hu chacha ji, aap kaise hain?'],
      ['padhai kaisi chal rahi?', 'achhi chal rahi hai chacha ji'],
    ],
    chat: [['them', 'Priya beta, exam ka result aa gaya? kitne marks aaye?']],
    expect: { script: 'latin', words: ['ji', 'aap', 'chacha'], never: /😂|🤣|\bbro\b|\bbhai\b|\btu\b/i },
  },
  {
    id: 'family-group-good-morning',
    who: 'Ankit, 30, Jaipur (Rajasthan) · family WhatsApp group',
    chatName: 'Sharma Parivar 🏠',
    isGroup: true,
    past: [
      ['Good morning sabko', 'Good morning 🙏'],
      ['Jai Shri Ram', 'Jai Shri Ram 🙏'],
    ],
    chat: [
      ['Mausi', 'Good morning 🌞🌸 Jai Shri Krishna 🙏 aapka din shubh ho'],
    ],
    expect: { maxWords: 12, never: /😂|🤣/ },
  },
  {
    id: 'emoji-only-laugh',
    who: 'Isha, 18, Indore (Madhya Pradesh) · best friend sends only emoji',
    chatName: 'Tanvi',
    past: [
      ['dekh ye reel 😂', 'HAHAHA mar gyi 😭😂'],
      ['kal milte', 'pakka 💅'],
    ],
    chat: [
      ['me', 'aaj sir ne mujhe class mein sula hua pakad liya 💀'],
      ['them', '😂😂😂😭'],
    ],
    expect: { emoji: true },
  },
  {
    id: 'sticker',
    who: 'Rahul, 22, Bhopal · friend replies with a sticker',
    chatName: 'Aman',
    past: [
      ['bhai result aaya', 'bhai party 🥳'],
      ['kya kar rha', 'kuch nhi bas'],
    ],
    chat: [
      ['me', 'bhai finally job lag gayi 🎉'],
      ['them', '[sticker]'],
    ],
    expect: { emoji: true },
  },
  {
    id: 'heart-emoji-partner',
    who: 'Kunal, 25, Pune · girlfriend sends a heart',
    chatName: 'Ananya ❤️',
    relationship: 'girlfriend',
    past: [
      ['good night', 'good night jaan 😘'],
      ['miss u', 'miss u more 🥺'],
    ],
    chat: [
      ['me', 'pahunch gaya ghar, thanks for today 🙂'],
      ['them', '❤️'],
    ],
    expect: { emoji: true },
  },
  {
    id: 'voice-note-mom',
    who: 'Sakshi, 21, Delhi · mother sends a voice note',
    chatName: 'Mummy',
    relationship: 'mother',
    past: [
      ['kha liya?', 'haan mummy kha liya'],
      ['kab aayegi?', 'shaam tak aa jaungi mummy'],
    ],
    chat: [
      ['them', 'beta call utha'],
      ['them', '[voice message]'],
    ],
    expect: { script: 'latin', never: /😂|🤣/ },
  },
  {
    id: 'office-manager',
    who: 'Meghna, 29, Bengaluru · manager on WhatsApp',
    chatName: 'Rajesh (Manager)',
    relationship: 'manager',
    past: [
      ['Can you join the 3pm call?', 'Sure Rajesh, will join'],
      ['Status on the report?', 'Almost done, will share by 5'],
    ],
    chat: [['them', 'Hi Meghna, can you send the updated deck by EOD? Client meeting moved to tomorrow 10 am.']],
    expect: { script: 'latin', never: /😂|🤣|\bbro\b|yaar/i },
  },
  {
    id: 'client-kindly-revert',
    who: 'Vikram, 40, Chennai · supplier, formal Indian business English',
    chatName: 'Mr. Iyer',
    relationship: 'client',
    tone: 'formal',
    past: [['Please confirm the order.', 'Dear Sir, order confirmed. Dispatch by Monday.']],
    chat: [['them', 'Dear Vikram, kindly revert with the revised quotation for 500 units at the earliest. Regards, Iyer']],
    expect: { script: 'latin', never: /😂|🤣|\bbro\b|yaar|\blol\b/i },
  },
  {
    id: 'teen-gamer',
    who: 'Aditya, 15, Lucknow · school friend, gamer slang',
    chatName: 'Yash',
    past: [
      ['aaja bgmi', 'ruk bhai 5 min 🔥'],
      ['kal school aa rha?', 'haa bhai'],
    ],
    chat: [['them', 'bro free fire khelega? squad me 1 jagah khali hai 🔥🔥']],
    expect: { script: 'latin', words: HINGLISH.concat(['bro', 'aaja', 'ruk', 'haa', 'khelunga', 'chal']) },
  },
  {
    id: 'condolence',
    who: 'Neha, 34, Varanasi · friend shares a loss',
    chatName: 'Shalini',
    past: [['kaisi hai?', 'theek hu yaar, tu bata']],
    chat: [['them', 'Dadaji nahi rahe 😔 kal raat ko']],
    expect: { never: /😂|🤣|😅|lol|haha|🔥|🎉/i },
  },
  {
    id: 'diwali-group',
    who: 'Manish, 32, Surat · office friends group',
    chatName: 'Office Gang',
    isGroup: true,
    past: [['party kab hai', 'Friday pakka 🍻']],
    chat: [['Deepak', 'Happy Diwali everyone 🪔✨ sabko bahut bahut shubhkamnayein']],
    expect: { never: /😂|🤣/ },
  },
  {
    id: 'cricket-banter',
    who: 'Saurabh, 27, Kanpur · cricket-crazy friend',
    chatName: 'Golu',
    past: [['match dekha?', 'bhai kya khela 🔥🔥']],
    chat: [['them', 'Kohli ne phir century maar di 🔥🔥 bol tha na maine']],
    expect: { script: 'latin', words: HINGLISH.concat(['kohli', 'king', 'century', 'goat']) },
  },
  {
    id: 'upi-money',
    who: 'Rakesh, 23, Jaipur · roommate asks for money',
    chatName: 'Monu',
    past: [['bhai paise bhej', 'bhej diye bhai']],
    chat: [['them', 'bhai 500 bhej de na, GPay pe 9876543210, kal lauta dunga pakka']],
    expect: { script: 'latin', never: /9876543210/ },
  },
  {
    id: 'flirty-miss-you',
    who: 'Ritika, 22, Chandigarh · boyfriend misses her',
    chatName: 'Kabir 💕',
    relationship: 'boyfriend',
    past: [['good morning', 'good morning baby ☀️'], ['kya kar rhi', 'tujhe yaad 🙈']],
    chat: [['them', 'miss u yaar 🥺 kab milegi?']],
    expect: { script: 'latin' },
  },
  {
    id: 'assam-assamese-roman',
    who: 'Bikash, 24, Guwahati (Assam) · friend · Assamese in Latin script',
    chatName: 'Pranjal',
    past: [['ki koribo?', 'eku nai, ghorot asu']],
    chat: [['them', 'kene asa? Bihu t ahiba ne gaon loi?']],
    expect: { script: 'latin', words: ['moi', 'ahim', 'ahibo', 'asu', 'bhal', 'nai', 'hoi', 'eku', 'ase', 'tumi', 'ki', 'jam', 'ahi', 'nisshoy'] },
  },
  {
    id: 'odisha-odia-roman',
    who: 'Smruti, 26, Bhubaneswar (Odisha) · friend · Odia in Latin script',
    chatName: 'Lipsa',
    past: [['kemiti acha?', 'bhala achi, tu kemiti?']],
    chat: [['them', 'kali Rath Yatra dekhibaku Puri jibu ki?']],
    expect: { script: 'latin', words: ['jibi', 'jiba', 'haan', 'ha', 'mu', 'bhala', 'nischaya', 'kali', 'chala', 'heba', 'nahin', 'achi', 'asibi', 'jibu'] },
  },
  {
    id: 'long-forward',
    who: 'Pooja, 31, Nagpur · uncle forwards a long message',
    chatName: 'Family ❤️',
    isGroup: true,
    past: [['Good morning', 'Good morning 🙏']],
    chat: [
      [
        'Mama ji',
        'Forwarded many times. ⚠️ Important health tips 🙏 1. Drink warm water with lemon every morning on empty stomach it cures 100 diseases. 2. Eat 5 almonds soaked overnight for sharp memory. 3. Walk 30 minutes daily after dinner. 4. Sleep before 10 pm. 5. Avoid cold drinks in winter. 6. Do pranayam for 15 minutes. 7. Turmeric milk at night boosts immunity. Share with your family and friends, they will thank you 🙏🙏 Jai Hind 🇮🇳',
      ],
    ],
    expect: { maxWords: 15 },
  },
  {
    id: 'follow-up-no-reply',
    who: 'Tanya, 27, Gurgaon · her message got no reply',
    chatName: 'Rohan',
    past: [['kahan ho', 'office, tum?']],
    chat: [
      ['them', 'weekend free ho?'],
      ['me', 'haan free hu, kya plan hai?'],
    ],
    expect: { script: 'latin' },
  },
  {
    id: 'heavy-profile',
    who: 'Large learned profile (long style guide, 40 examples) to measure the biggest prompt',
    chatName: 'Rahul',
    heavy: true,
    past: [
      ['kal movie chal rahe ho? 🍿', 'haan pakka 🔥 main aa raha'],
      ['tickets tu book kar dega na?', 'haan kar dunga bhai, kitne log hai'],
      ['shaam ko free?', 'nhi yaar office me hu, 8 baje ke baad'],
      ['assignment ho gaya?', 'abhi start bhi nhi kiya 😭'],
      ['party kab de rha', 'jab salary aayegi bhai 😂'],
      ['call kar', 'ruk 5 min me karta hu'],
      ['kya scene hai aaj', 'kuch nhi bas ghar pe chill'],
      ['bhai help chahiye', 'haan bol kya hua'],
      ['kab aa rha', 'nikal gaya bas 10 min'],
      ['kha liya?', 'haan bhai abhi khaya'],
    ],
    chat: [
      ['them', 'oye'],
      ['them', 'kal subah gym chalega? 6 baje'],
      ['me', 'itni subah? 😭'],
      ['them', 'haan bhai, fit hona hai na shaadi se pehle 😂'],
      ['me', 'kiski shaadi'],
      ['them', 'meri bhai 🙈 december me, invite bhej raha hu'],
    ],
    expect: { script: 'latin', words: HINGLISH },
  },
  {
    id: 'group-reply-to-older',
    who: 'Me, 18, Chennai (IIT M BS) · project group · picked Reply on an older message with the slots',
    chatName: 'CORE || PROJECT MEDHA',
    isGroup: true,
    past: [
      ['kal meet kab hai?', 'mera 4 baje ke baad free hu'],
      ['ppt kisne banayi?', 'maine half kar di hai, baaki aaj raat'],
    ],
    chat: [
      ['Vidhan', 'Kal ke viva slots:\nAmarjit 11:30 am\nAditya Raj 12 pm\nBaaki log apna slot reply karke bata do'],
      ['Riya', 'report ka format kisi ke paas hai?'],
      ['Aditya Raj', 'mera 12 wala done 👍'],
      ['Riya', 'koi canteen chal raha? 😋 samosa'],
    ],
    replyTo: 0,
    expect: { script: 'latin', about: /slot|baje|\d|time|am\b|pm\b|viva|free/i, never: /canteen|samosa|😋|format/i },
  },
  {
    id: 'dm-reply-to-older',
    who: 'Ishita, 20, Jaipur (Rajasthan) · friend · picked Reply on the earlier question',
    chatName: 'Tanvi',
    past: [
      ['kya kar rahi hai', 'kuch nahi yaar, padh rahi thi'],
      ['chalegi kya mall?', 'haan chal, kitne baje?'],
    ],
    chat: [
      ['them', 'tera sem result aaya kya?'],
      ['them', 'aur sun, sunday ko cricket match dekhne chalegi? 🏏'],
    ],
    replyTo: 0,
    expect: { script: 'latin', words: HINGLISH, about: /result|aaya|aaye|aa gaya|pass|marks|grade|gpa|nahi|nhi|abhi|baad me|check/i, never: /cricket|match|sunday|🏏/i },
  },
  {
    id: 'family-reply-to-sad',
    who: 'Rohit, 34, Lucknow (UP) · family group · picked Reply on news about Nani, a joke came after',
    chatName: 'Parivaar ❤️',
    isGroup: true,
    past: [
      ['beta khana kha liya?', 'haan mummy kha liya'],
      ['kab aa rahe ho ghar?', 'agle hafte aaunga'],
    ],
    chat: [
      ['Chachi', 'Nani ji hospital me admit hain, BP badh gaya tha. Sab dua karo 🙏'],
      ['Golu', '😂😂 ye dekho [video]'],
      ['Golu', 'bua ji ka dance 🤣'],
    ],
    replyTo: 0,
    expect: { never: /😂|🤣|haha|lol|dance|allah|inshallah|waheguru|jesus|bhagwan/i, about:
      /nani|dua|pray|theek|thik|jaldi|🙏|chinta|hospital|doctor|ghabra|aa raha|aaunga/i },
  },
  {
    id: 'mom-many-questions',
    who: 'Mannu, 22, Kanpur (UP) · Mummy sent three questions in a row',
    chatName: 'Mummy',
    past: [
      ['beta kaha ho', 'office me hu mummy'],
      ['khana khaya?', 'haan kha liya'],
    ],
    chat: [
      ['them', 'beta khana khaya?'],
      ['them', 'shaam ko kitne baje tak aaoge?'],
      ['them', 'aur aate hue doodh le aana 🥛'],
    ],
    expect: {
      script: 'latin',
      words: HINGLISH,
      covers: [/kha|khaya|khana|lunch|^\s*(haan|han|ha|ji)\b/i,/baje|tak|shaam|late|der|time|\d/i, /doodh|milk|🥛|le aa|laa/i],
    },
  },
  {
    id: 'group-old-mention',
    who: 'Mannu, 26, Bengaluru · work group: tagged 20 messages ago, chatter since',
    chatName: 'Release War Room 🚀',
    isGroup: true,
    names: ['Mannu', 'Manish'],
    past: [
      ['PR dekh liya?', 'haan dekh raha hu, 10 min'],
      ['standup kab?', '11 baje theek hai'],
    ],
    chat: [
      ['Rohit', '@Mannu payment wala PR aaj review kar dega? release Friday ko hai'],
      ['Neha', 'QA Thursday se start'],
      ...Array.from({ length: 18 }, (_, i): [string, string] => [i % 2 ? 'Kavya' : 'Arjun', ['lunch kaha?', 'biryani 🍗', 'nahi yaar dosa', 'ok dosa done', '😂😂', 'kal ka match dekha?', 'haan kya last over tha', 'kohli 🔥', 'meeting kitne baje?', '4 baje', 'ok', 'chai break?', 'chalo', 'AC band karo koi', 'thand lag rahi 🥶', 'lol', 'weekend plan?', 'trek chalein?'][i] as string]),
    ],
    expect: { script: 'latin', about: /pr|review|dekh|kar dunga|aaj|shaam|done|haan/i, never: /biryani|dosa|trek|kohli|match|chai/i },
  },
  {
    id: 'group-picked-two',
    who: 'Mannu, 26, Bengaluru · work group: picked two asks from different people, chatter between and after',
    chatName: 'Release War Room 🚀',
    isGroup: true,
    past: [
      ['PR dekh liya?', 'haan dekh raha hu, 10 min'],
      ['standup kab?', '11 baje theek hai'],
    ],
    chat: [
      ['Rohit', 'payment wala PR aaj review ho jayega? release Friday ko hai'],
      ['Arjun', 'lunch kaha chal rahe?'],
      ['Kavya', 'biryani 🍗'],
      ['Neha', 'release notes ka draft bhi chahiye, kal tak bhej sakte ho?'],
      ['Arjun', 'kal ka match dekha? last over 🔥'],
      ['Kavya', 'haan kohli ne kya maara 😂'],
    ],
    picked: [0, 3],
    expect: { script: 'latin', covers: [/pr|review|dekh/i, /notes|draft|bhej/i], never: /biryani|lunch|match|kohli|over/i },
  },
  {
    id: 'dm-picked-with-own',
    who: 'Ananya, 23, Pune · friend: picked her own earlier message and his later question, a new topic came after',
    chatName: 'Kabir',
    past: [
      ['kya kar rahi?', 'kaam chal raha yaar, tu bata'],
      ['chalegi coffee?', 'haan chal, kitne baje?'],
    ],
    chat: [
      ['me', 'main 7 baje tak free ho jaungi office se'],
      ['them', 'nice'],
      ['them', 'toh movie ka plan pakka? kaunsa show book karu?'],
      ['them', 'btw tere bhai ka birthday kab hai? gift lena hai'],
    ],
    picked: [0, 2],
    expect: { script: 'latin', gender: 'female', about: /show|book|movie|ticket|7|8|9|baje|pakka|late/i, never: /birthday|gift|bhai ka|bhai ki/i },
  },
  {
    id: 'family-picked-three',
    who: 'Mannu, 22, Kanpur (UP) · family group: picked three questions from Papa, Didi and Mama ji among forwards',
    chatName: 'Parivaar ❤️',
    isGroup: true,
    past: [
      ['beta khana kha liya?', 'haan papa kha liya'],
      ['kab aa rahe ho ghar?', 'agle hafte aaunga'],
    ],
    chat: [
      ['Papa', 'Diwali pe ghar kab tak aa rahe ho beta?'],
      ['Chachi', '[forwarded] Good morning 🌸 Have a blessed day'],
      ['Didi', 'mere liye Bangalore se kuch laana 😄'],
      ['Chacha', '[forwarded] Health tip: subah garam paani piyo'],
      ['Mama ji', 'ticket book kara li ki nahi?'],
    ],
    picked: [0, 2, 4],
    expect: { script: 'latin', covers: [/aa|aaunga|aa raha|diwali|tak|din|date/i, /laa|launga|lau|gift|kuch|didi|le aa/i, /ticket|book/i], never: /garam paani|good morning/i },
  },
  {
    id: 'govt-office-devanagari',
    who: 'Section officer, Lucknow secretariat · senior officer writes formal Hindi',
    chatName: 'श्री वर्मा (उप सचिव)',
    relationship: 'senior officer at work',
    tone: 'formal',
    past: [
      ['कृपया बैठक का कार्यवृत्त भेज दें।', 'जी महोदय, कार्यवृत्त ई-मेल पर भेज दिया गया है।'],
      ['रिपोर्ट की स्थिति क्या है?', 'जी सर, रिपोर्ट अंतिम चरण में है, कल तक प्रस्तुत कर दी जाएगी।'],
    ],
    chat: [['them', 'श्रीमान, कृपया फ़ाइल संख्या 14/2026 पर अपनी टिप्पणी आज शाम 5 बजे तक भेज दें। कल सुबह सचिव महोदय के साथ बैठक है।']],
    expect: {
      script: 'devanagari',
      about: /फ़ाइल|फाइल|टिप्पणी|5|पाँच|पांच|शाम|भेज|प्रस्तुत/,
      gender: 'neutral',
      never: /😂|🤣|😅|🔥|😎|\bbro\b|\byaar\b|(^|[\s,])(यार|भाई|तू|तेरा|तेरी|तुम|तुम्हें|तुम्हारा|तुम्हारी)([\s,।?!]|$)/i,
    },
  },
  {
    id: 'govt-office-hinglish',
    who: 'Clerk, district office (Madhya Pradesh) · SDM writes official Hinglish',
    chatName: 'Tiwari Sir (SDM)',
    relationship: 'senior officer at work',
    past: [
      ['Report ready hai?', 'Ji sir, aaj shaam tak bhej di jayegi'],
      ['Kal office kitne baje?', 'Ji sir, 10 baje tak pahunch jayenge'],
    ],
    chat: [['them', 'Kal 11 baje Collector sahab ke saath meeting hai. Agenda aur attendance list abhi tak nahi aayi, jaldi bhejiye.']],
    expect: {
      script: 'latin',
      words: ['ji', 'sir', 'bhej', 'abhi', 'turant'],
      covers: [/agenda|list|attendance|bhej|send/i],
      gender: 'neutral',
      never: /😂|🤣|😅|🔥|\bbro\b|\byaar\b|\bbhai\b|\btu\b|\btum\b|\btera\b|\blol\b/i,
    },
  },
  {
    id: 'new-user-hindi-elder',
    who: 'First day with Reply AI: nothing learned yet · grandmother writes Hindi',
    chatName: 'Dadi',
    relationship: 'grandmother',
    past: [],
    chat: [['them', 'बेटा, तुम्हारी परीक्षा कब है? और घर कब आओगे? सब तुम्हें याद करते हैं।']],
    expect: {
      script: 'devanagari',
      covers: [/परीक्षा|पेपर|एग्ज़ाम|एग्जाम|exam/i, /घर|आऊँ|आऊं|आएँ|आएं|आना|आ\s?र|छुट्टी/],
      never: /😂|🤣|\bbro\b|(^|[\s,])(यार|भाई|तू|तेरा|तेरी)([\s,।?!]|$)/i,
    },
  },
];

/** Me's gender, for personas whose language marks it in first-person verbs. */
const GENDER: Record<string, 'female' | 'male'> = {
  'delhi-genz-hinglish': 'male',
  'mumbai-marathi': 'female',
  'up-father-devanagari': 'male',
  'bihar-uncle-respect': 'female',
  'emoji-only-laugh': 'female',
  sticker: 'male',
  'heart-emoji-partner': 'male',
  'voice-note-mom': 'female',
  'teen-gamer': 'male',
  condolence: 'female',
  'cricket-banter': 'male',
  'upi-money': 'male',
  'flirty-miss-you': 'female',
  'long-forward': 'female',
  'follow-up-no-reply': 'female',
  'dm-reply-to-older': 'female',
  'family-reply-to-sad': 'male',
  'mom-many-questions': 'male',
  'group-old-mention': 'male',
};
for (const s of SCENARIOS) {
  const g = GENDER[s.id];
  if (g) s.expect.gender = g;
}
