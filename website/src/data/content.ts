/** Copy shared by several pages. Keep it in step with the extension's behaviour. */

export const TONES = [
  { emoji: '✨', label: 'Auto', hint: 'Match the chat, like you normally would' },
  { emoji: '😊', label: 'Friendly', hint: 'Warm, easy-going' },
  { emoji: '😎', label: 'Casual', hint: 'Chill, low-effort texting' },
  { emoji: '😂', label: 'Funny', hint: 'Witty, playful, teasing' },
  { emoji: '🤗', label: 'Caring', hint: 'Affectionate and supportive' },
  { emoji: '💼', label: 'Professional', hint: 'Clear and polite, still you' },
  { emoji: '🎩', label: 'Formal', hint: 'Respectful, for elders or officials' },
  { emoji: '🫶', label: 'Empathetic', hint: 'Supportive when they are going through something' },
  { emoji: '🎉', label: 'Excited', hint: 'High energy, hyped' },
  { emoji: '🙏', label: 'Sorry', hint: 'Own it and make it right' },
  { emoji: '✋', label: 'Firm', hint: 'Polite but clear boundaries' },
  { emoji: '😉', label: 'Flirty', hint: 'Playful and charming' },
  { emoji: '⚡', label: 'One-liner', hint: 'As short as possible' },
] as const;

export interface Faq {
  q: string;
  a: string[];
  group: 'Basics' | 'Privacy & safety' | 'Groq & cost' | 'Using it' | 'Troubleshooting';
}

export const FAQS: Faq[] = [
  {
    group: 'Basics',
    q: 'What does My WhatsApp Reply AI do?',
    a: [
      'It adds a small “Replies” button above the message box in WhatsApp Web. Tap it (or press Alt+R) and it reads the open conversation and suggests three replies written the way you text: your words, your Hinglish, your emojis. Drag the panel by its title bar to put it anywhere.',
      'Click one and it goes into the message box. You can edit it and you press Enter yourself. It never sends anything on its own.',
    ],
  },
  {
    group: 'Basics',
    q: 'Is it really free?',
    a: [
      'Yes. The extension is free, with no account, subscription or ads. The AI runs on Groq, which gives every developer account a free API key with a generous daily allowance, more than enough for personal chatting.',
    ],
  },
  {
    group: 'Basics',
    q: 'Does it work on the WhatsApp phone app?',
    a: ['No. It works in WhatsApp Web (web.whatsapp.com) in Google Chrome and other Chromium browsers such as Edge, Brave and Arc on a computer.'],
  },
  {
    group: 'Basics',
    q: 'How does it learn my style?',
    a: [
      'Only if you allow it. With your permission it remembers your own messages from chats you open, the messages you send, and how you edit its suggestions. From those it builds a style profile: language mix, typical length, emojis, casing, punctuation, slang and favourite phrases. It also picks a few of your real past replies as examples each time.',
      'You can speed this up by importing a WhatsApp chat export (.txt or .zip) on the welcome screen or in settings. You can see, edit or delete everything it learned in Settings → My style.',
    ],
  },
  {
    group: 'Privacy & safety',
    q: 'Where are my chats stored?',
    a: [
      'Only in your browser on your computer (Chrome’s extension storage). There is no server, no account and no analytics. We never see your chats, your style profile or your key.',
    ],
  },
  {
    group: 'Privacy & safety',
    q: 'What is sent to Groq?',
    a: [
      'Only when you ask for suggestions: the recent messages of the open chat, your style notes and a few of your past replies as examples. Phone numbers, e-mail and UPI ids, links, card numbers and OTP codes are replaced with placeholders first. Groq processes the request to write the replies; see Groq’s own privacy policy for how they handle API data.',
    ],
  },
  {
    group: 'Privacy & safety',
    q: 'Can I keep it away from some chats?',
    a: ['Yes. Use “Pause for this chat” in the panel’s ⋯ menu, or the Chats page in settings. Paused chats are never read and nothing is learned from them.'],
  },
  {
    group: 'Privacy & safety',
    q: 'Can I use it for office or government work?',
    a: [
      'Check your organisation’s rules on AI tools first. Groq is a US company, and the open chat’s recent messages go to it when you ask for replies (phone numbers, e-mails and links are masked, but names and the rest of the text are not). For confidential chats, use “Pause for this chat” so Reply AI never reads them. For everyday office messages, the Formal and Professional tones keep replies respectful: “Ji sir”, “आप”, no slang.',
    ],
  },
  {
    group: 'Privacy & safety',
    q: 'Will WhatsApp ban me for using it?',
    a: [
      'Reply AI does not automate WhatsApp: it never sends messages, never reads chats in the background, and never touches your phone. It only fills the message box when you click a suggestion, the same as pasting text. That said, it is an independent tool, not made or approved by WhatsApp, so use it the way you would type normally.',
    ],
  },
  {
    group: 'Groq & cost',
    q: 'How do I get a Groq API key?',
    a: [
      'Go to console.groq.com/keys, sign in (Google works), click “Create API Key”, name it “Reply AI” and copy it. Paste it in the welcome screen. It takes about a minute and needs no card. The Setup guide has screenshots.',
    ],
  },
  {
    group: 'Groq & cost',
    q: 'Which AI model does it use?',
    a: [
      'GPT-OSS 120B by default: OpenAI’s open-weight model, which writes the most natural, nuanced replies on Groq’s free plan. GPT-OSS 20B is the faster backup. You can switch in Settings → Groq & model, which lists every chat model your key can use.',
    ],
  },
  {
    group: 'Groq & cost',
    q: 'What happens if I hit Groq’s free limit?',
    a: [
      'Usually nothing you notice: Groq’s free limits are per model, so when one model’s minute is used up Reply AI asks another free model instead. Only if every model is busy does the panel say so, count down the cool-down (usually seconds) and retry on its own. Each suggestion is one short request, so normal use stays well inside the free limits.',
    ],
  },
  {
    group: 'Using it',
    q: 'What are the keyboard shortcuts?',
    a: [
      'Alt+R opens the suggestions (or refreshes them). Alt+1, Alt+2 and Alt+3 insert a suggestion. Alt+N opens the next chat waiting for your reply (chats that @mention you first, muted ones skipped), and Alt+C catches you up on the open chat. Alt+click a message to pick it for your reply even with the panel closed (with it open, a plain click does it). Esc closes the panel. Alt+Shift+R opens the suggestions too, and from any other tab it jumps to WhatsApp Web. You can change it at chrome://extensions/shortcuts.',
    ],
  },
  {
    group: 'Using it',
    q: 'I get hundreds of messages a day. How does it help?',
    a: [
      'Three ways. “Catch me up” (the ✓ list button, or Alt+C) reads a busy chat and tells you what’s going on, what people are asking you, and any plans or dates, with a Reply button next to each ask. “Next” (Alt+N) opens the next chat waiting for your reply, chats that @mention you first and muted groups skipped, with suggestions already on their way: Alt+1, Enter, Alt+N, and on to the next one. And in groups, add the names people call you in Settings → My style: a question tagged to you twenty messages ago still gets answered, not the chatter after it.',
      'It never sends anything by itself. Every message still goes out only when you press Enter, which keeps your WhatsApp account safe.',
    ],
  },
  {
    group: 'Using it',
    q: 'Can it reply to an older message, not just the last one?',
    a: [
      'Yes. Pick WhatsApp’s own Reply on that message (hover it, open the little arrow menu, choose Reply, or swipe it on a touchscreen). The panel shows “Replying to …” and all three suggestions answer that message, even in a busy group where newer messages came after it. Cancel the Reply and it goes back to the newest message.',
    ],
  },
  {
    group: 'Using it',
    q: 'Can one reply answer several messages?',
    a: [
      'Yes. With the panel open, just click every message the reply should cover: Rohit’s question from the morning, Neha’s request after lunch, even something you said earlier (click again to unpick). They get numbers in the chat, and a moment after your last click all three suggestions answer them together in one message, leaving out the chatter you didn’t pick. Links, photos and copying text work as usual, and sending the reply clears the picks. Prefer clicks to stay WhatsApp’s? Turn off “Click a message to reply to it” in Settings and use the pick button or Alt+click instead.',
    ],
  },
  {
    group: 'Using it',
    q: 'Can I tell it what to say?',
    a: [
      'Yes. Type an instruction in the “Tell it what to say…” box, like “say yes but after 7” or “politely decline”, and it rewrites all three replies around it. You can also pick one of 13 tones, set a default tone per chat, and note who someone is to you (“college friend”, “boss”, “mom”).',
    ],
  },
  {
    group: 'Using it',
    q: 'Does it understand Hindi and Hinglish?',
    a: [
      'Yes, that is what it was designed around. It replies in whatever mix you use: English, Hinglish, Roman Hindi or Devanagari, and it copies your spellings (“nhi”, “kr”, “acha”) rather than correcting them. A chat in Devanagari gets Devanagari replies from day one. Set “In Hindi, I say” in Settings → My style so verbs match you (“aa rahi hu” or “aa raha hu”); until it knows, replies stay neutral (“bhej denge”). The extension’s own screens are in English for now.',
    ],
  },
  {
    group: 'Troubleshooting',
    q: 'I don’t see the Replies button.',
    a: [
      'Open a chat in web.whatsapp.com (the button sits above the message box). If you installed or updated the extension while WhatsApp Web was open, refresh that tab once. Also check that “Show on WhatsApp Web” is on in the extension’s popup.',
    ],
  },
  {
    group: 'Troubleshooting',
    q: 'It says my key isn’t working.',
    a: ['Copy the whole key again from console.groq.com/keys (it starts with gsk_) and paste it in Settings → Groq & model. If you deleted the key in Groq’s console, create a new one.'],
  },
];
