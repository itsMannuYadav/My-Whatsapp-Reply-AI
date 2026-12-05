import { describe, expect, it } from 'vitest';
import {
  canonical,
  classifyLanguage,
  detectAddressedGender,
  detectSelfGender,
  estimateTokens,
  extractEmojis,
  hash,
  isEmojiOnly,
  normalizedTokens,
  settleSelfGender,
  similarity,
  stripEmojis,
  truncate,
} from '../../src/shared/text.ts';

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

  it('keeps other Indian languages apart from English', () => {
    expect(classifyLanguage('বাবু, রাতে খেয়েছিস?')).toBe('indic');
    expect(classifyLanguage('கண்ணா, சாப்பிட்டியா?')).toBe('indic');
    expect(classifyLanguage('ਪੁੱਤ ਘਰ ਕਦੋਂ ਆਉਣਾ?')).toBe('indic');
    expect(classifyLanguage('machi semma scene da, naalaiku vaa')).toBe('otherRoman');
    expect(classifyLanguage('ki korchis re, khete aay')).not.toBe('english');
    expect(classifyLanguage('enna panra, saptiya')).toBe('otherRoman');
    expect(classifyLanguage('ok done')).toBe('english');
  });
});

describe('token estimate', () => {
  // Measured on Groq's GPT-OSS tokenizer (the costlier of GPT-OSS and Qwen for Latin text, the
  // cheaper for Indian scripts — the estimate must not undercount either).
  const measured: [string, string, number][] = [
    ['English', 'Hi Meghna, can you send the updated deck by EOD? The client meeting moved to tomorrow morning at ten. ', 4.11],
    ['Hinglish', 'bhai kal ka plan kya hai, CP chalte hain shaam ko 6 baje, momos meri taraf se pakka aa jaana ', 2.83],
    ['Devanagari', 'बेटा, दिवाली पर घर कब आ रहे हो? टिकट करवा लिया? माँ बहुत याद कर रही है, जल्दी बताना ', 2.22],
    ['Bengali', 'বাবু, রাতে খেয়েছিস? শরীর ঠিক আছে তো? পুজোয় বাড়ি আসবি তো, সবাই অপেক্ষা করছে ', 1.96],
    ['Tamil', 'கண்ணா, பொங்கலுக்கு ஊருக்கு வருவியா? பாட்டி உனக்காக காத்திருக்கிறேன், சீக்கிரம் வா ', 2.11],
    ['Gurmukhi', 'ਪੁੱਤ ਘਰ ਕਦੋਂ ਆਉਣਾ? ਤੇਰੀ ਬਹੁਤ ਯਾਦ ਆਉਂਦੀ ਹੈ, ਛੇਤੀ ਆਜਾ ਬੱਚਿਆ ', 1.16],
    ['Telugu', 'రా, వీకెండ్ బిర్యానీ ప్లాన్ ఉంది, నువ్వు వస్తావా? పారడైస్ లో కలుద్దాం ', 1.6],
  ];
  for (const [name, text, unitsPerToken] of measured) {
    it(`does not undercount ${name}`, () => {
      const real = (text.length * 6) / unitsPerToken;
      const est = estimateTokens(text.repeat(6));
      expect(est).toBeGreaterThanOrEqual(real * 0.9);
      expect(est).toBeLessThanOrEqual(real * 1.6);
    });
  }

  it('charges emoji several tokens each', () => {
    expect(estimateTokens('😂😂😂')).toBeGreaterThanOrEqual(6);
  });
});

describe('self gender', () => {
  it('reads feminine and masculine first-person verbs', () => {
    expect(detectSelfGender(['main aa rahi hu', 'thak gayi yaar', 'kal karungi'])).toBe('female');
    expect(detectSelfGender(['bas nikal raha hu', 'main kar dunga'])).toBe('male');
    expect(detectSelfGender(['मैं आ रही हूँ'])).toBe('female');
    expect(detectSelfGender(['मैं कल बताऊँगा'])).toBe('male');
  });

  it('reads how the other person addresses Me', () => {
    expect(detectAddressedGender(['beta kaisi ho?'])).toBe('female');
    expect(detectAddressedGender(['kya kar rhi', 'miss u yaar 🥺 kab milegi?'])).toBe('female');
    expect(detectAddressedGender(['kal aaogi na?'])).toBe('female');
    expect(detectAddressedGender(['kya kar rha hai bhai'])).toBe('male');
    expect(detectAddressedGender(['tu kab aayega?'])).toBe('male');
    expect(detectAddressedGender(['kaise ho?', 'kal milte hain'])).toBeNull();
  });

  it('stays unsure without first-person verbs or with mixed signals', () => {
    expect(detectSelfGender(['ok', 'haan kal milte hain', 'see you'])).toBeNull();
    expect(detectSelfGender(['wo aa rahi hai'])).toBeNull();
    expect(detectSelfGender(['aa rahi hu', 'aa raha hu'])).toBeNull();
  });

  it('settles replies that hedge with both forms ("leta/leti")', () => {
    // Known gender: the right half.
    expect(settleSelfGender('abhi dekh leta/leti hoon', 'female')).toBe('abhi dekh leti hoon');
    expect(settleSelfGender('kal aaunga/aaungi pakka', 'male')).toBe('kal aaunga pakka');
    expect(settleSelfGender('घर आकर मिलूँगा/मिलूँगी', 'female')).toBe('घर आकर मिलूँगी');
    // Unknown: the respectful plural, with "hum" for "main".
    expect(settleSelfGender('Ji sir, abhi dekh leta/leti hoon, shaam tak bhej dunga/dungi', null)).toBe('Ji sir, abhi dekh lete hain, shaam tak bhej denge');
    expect(settleSelfGender('Main aa raha/rahi hoon', null)).toBe('Hum aa rahe hain');
    expect(settleSelfGender('मैं आ रहा/रही हूँ', null)).toBe('हम आ रहे हैं');
    expect(settleSelfGender('उसके बाद घर आऊँगा/आऊँगी, सबको मिलूँगा/मिलूँगी', null)).toBe('उसके बाद घर आएँगे, सबको मिलेंगे');
    expect(settleSelfGender('thak gaya/gayi yaar', null)).toBe('thak gaye yaar');
    // Not about Me, or not a gender pair: untouched.
    for (const t of ['beta/beti kaisa/kaisi hai?', 'uska/uski number bhej do', 'and/or 24/7 AC/DC']) {
      expect(settleSelfGender(t, null)).toBe(t);
      expect(settleSelfGender(t, 'female')).toBe(t);
    }
  });

  it('makes Me’s own verbs agree with Me’s gender when the model slips', () => {
    // Told Me is a woman, the model still wrote the masculine.
    expect(settleSelfGender('show bata de, main book kar leta hu 🙏', 'female')).toBe('show bata de, main book kar leti hu 🙏');
    expect(settleSelfGender('Office se free ho jaunga, shaam tak bata dunga', 'female')).toBe('Office se free ho jaungi, shaam tak bata dungi');
    expect(settleSelfGender('मैं आ रही हूँ, कल बताऊँगी', 'male')).toBe('मैं आ रहा हूँ, कल बताऊँगा');
    expect(settleSelfGender('Raha hu yaar', 'female')).toBe('Rahi hu yaar');
    // Unknown gender: the gender-free respectful form.
    expect(settleSelfGender('जी सर, टिप्पणी भेज देंगे। बैठक के लिए तैयार रहूँगा।', null)).toBe('जी सर, टिप्पणी भेज देंगे। बैठक के लिए तैयार रहेंगे।');
    expect(settleSelfGender('main sochta hoon wo aate hain', null)).toBe('hum sochte hain wo aate hain');
    expect(settleSelfGender('kal aaunga pakka', null)).toBe('kal aayenge pakka');
    // Already right, or not a first-person verb: untouched.
    for (const t of ['main bhi hu', 'main yahi hu', 'main uska pati hu', 'wo aa raha hai', 'nayi lungi li hai', 'bhej denge, aa rahe hain', 'thak gaya yaar']) {
      expect(settleSelfGender(t, 'female')).toBe(t);
      expect(settleSelfGender(t, null)).toBe(t);
    }
    expect(settleSelfGender('main aa rahi hu', 'female')).toBe('main aa rahi hu');
  });
});

describe('emoji-only messages', () => {
  it('spots reactions', () => {
    expect(isEmojiOnly('😂😂😂')).toBe(true);
    expect(isEmojiOnly(' ❤️ ')).toBe(true);
    expect(isEmojiOnly('👍🏽')).toBe(true);
    expect(isEmojiOnly('haha 😂')).toBe(false);
    expect(isEmojiOnly('ok')).toBe(false);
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
