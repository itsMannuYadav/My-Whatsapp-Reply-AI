# Chrome Web Store listing

Copy-paste material for the Chrome Web Store developer dashboard. Keep it in step with the
extension: if a permission or a data flow changes, update this file and `PRIVACY_POLICY.md`.

## Store listing tab

**Name** (from the manifest): `My WhatsApp Reply AI`

> ⚠️ Store review may reject a name that starts with another company's trademark. If it does,
> rename it to something like **Reply AI for WhatsApp Web** (descriptive use, which the
> branding policy allows) in `src/manifest.json` → `name`, `src/shared/constants.ts` →
> `PRODUCT_NAME`, and `website/src/lib/site.ts`.

**Summary** (manifest `description`, max 132 characters):

> Smart reply suggestions on WhatsApp Web that sound exactly like you. Learns your tone, Hinglish & emojis. Free with Groq.

**Category:** Productivity → Communication · **Language:** English

**Description:**

```
Replies that sound exactly like you, right inside WhatsApp Web.

Reply AI reads the conversation you have open and suggests three replies, each a different way to answer, written the way YOU text: your words, your Hinglish, your emojis, your tone. Click one, tweak it if you like, and press Enter yourself. It never sends anything on its own.

HOW IT WORKS
• Open any chat on web.whatsapp.com and tap "Replies" above the message box (or press Alt+R)
• Get three suggestions in about a second, with a one-line summary of what they're asking
• Click one (or press Alt+1, Alt+2, Alt+3) to put it in the message box, edit, and send

SOUNDS LIKE YOU, NOT LIKE A CHATBOT
• Learns your style from your own messages, only with your permission
• Gets better every time you edit a suggestion before sending
• Import a WhatsApp chat export to sound like you from day one
• Fluent in English, Hinglish, Roman Hindi and हिंदी, and keeps your spellings (nhi, kr, acha)

MADE FOR REAL CONVERSATIONS
• 13 tones: Auto, Friendly, Casual, Funny, Caring, Professional, Formal, Empathetic, Excited, Sorry, Firm, Flirty, One-liner
• "Steer it": type what the reply should say ("say yes but after 7") and all three are rewritten around it
• Tell it who someone is to you (mom, boss, college group) and set a tone per chat
• Pick WhatsApp's Reply on any message and the suggestions answer that one
• Or pick several messages (Alt+click) and one reply answers them all together
• Group chats: reads threads, and a question tagged to you 20 messages ago still gets the answer
• Follow-ups and conversation starters
• Light and dark mode, keyboard shortcuts, Undo

FOR BUSY INBOXES
• Catch me up (Alt+C): what's going on in a busy chat, what's asked of you and the plans and dates, with a Reply button for each ask
• Next chat (Alt+N): opens the next chat waiting for your reply, @mentions first, muted groups skipped
• You still press Enter for every message: nothing is ever sent for you

PRIVATE BY DESIGN
• No account, no servers, no analytics, no ads
• Everything it learns stays in your browser
• Text goes directly from your browser to Groq only when suggestions are made, with phone numbers, e-mails, UPI ids, links and OTPs masked first
• Learning is off until you allow it. Pause it for any chat. Export or delete everything in one click
• Your Groq API key is encrypted on your device

FREE, THANKS TO GROQ
Reply AI runs on Groq's fast AI models (GPT-OSS 120B by default) using your own free Groq API key. Getting one takes about a minute at console.groq.com and needs no card. The setup screen walks you through it.

Setup guide and FAQ: https://replyai.mannuyadav.me/setup/
Privacy policy: https://replyai.mannuyadav.me/privacy/

My WhatsApp Reply AI is an independent project, not affiliated with, endorsed by or sponsored by WhatsApp or Meta.
```

**Graphic assets** (all in `assets/store/`, regenerate with `npm run icons` and `npm run screenshots`):

| Asset | File | Size |
| --- | --- | --- |
| Store icon | `store-icon-128.png` | 128×128 (96×96 artwork + padding) |
| Screenshots (5) | `screenshot-1.png` … `screenshot-5.png` | 1280×800 |
| Small promo tile | `promo-small-440x280.png` | 440×280 |
| Marquee promo tile | `promo-marquee-1400x560.png` | 1400×560 |

**Homepage URL:** `https://replyai.mannuyadav.me/` · **Support URL:** `https://replyai.mannuyadav.me/faq/`

**Official URL:** leave as *None* unless `replyai.mannuyadav.me` is verified for your account in
Google Search Console (the dropdown only lists verified sites).

**Mature content:** No.

## Privacy practices tab

**Single purpose:**

> Suggests personalised replies for the conversation open in WhatsApp Web, written in the user's own texting style, which the user can insert into the message box and send themselves.

**Permission justifications** (the dashboard shows one box per item):

**storage justification**

```
Saves the user's settings, their style profile (learned only with consent), per-chat preferences and their encrypted Groq API key locally in the browser. Nothing is stored on any server.
```

**Host permission justification** (covers both `https://api.groq.com/*` and the content script on
`https://web.whatsapp.com/*`)

```
web.whatsapp.com: the content script reads the conversation that is open on screen when the user asks for suggestions, shows the suggestion panel above the message box, and inserts the reply the user picks into the message box. It never sends messages.
api.groq.com: the open conversation (with personal details masked) and the user's style notes are sent to Groq's API with the user's own API key to generate the reply suggestions. This is the extension's only network destination.
```

**Remote code:** No, I am not using remote code. All JavaScript is packaged in the extension; the only network requests are JSON API calls to api.groq.com.

**Data usage**, what the extension handles (tick these):

- ☑ **Personal communications**: messages of the open WhatsApp Web chat are sent to Groq to generate suggestions; with consent, examples of the user's own messages are stored locally to learn their style.
- ☑ **Website content**: the text of the open WhatsApp Web conversation.
- ☐ Personally identifiable information, health, financial, authentication, location, web history, user activity: not collected. (Phone numbers, e-mail/UPI ids, card numbers and one-time codes found in messages are masked before sending by default.)

Certify all three statements:

- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases (the transfer to Groq is required for the single purpose).
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** `https://replyai.mannuyadav.me/privacy/` (rendered from `PRIVACY_POLICY.md`).

## Distribution tab

- Visibility: Public
- Regions: All regions
- Pricing: Free

## Notes for the reviewer (Test instructions field)

```
1. The extension needs a free Groq API key: create one at https://console.groq.com/keys (sign in with Google, "Create API Key"). Paste it on the welcome page that opens after install.
2. Open https://web.whatsapp.com/ and log in with any WhatsApp account, then open any chat.
3. Click "Replies" above the message box (or press Alt+R). Three suggestions appear; clicking one inserts it into the message box. Nothing is ever sent automatically.
Style learning is off until the user allows it on the welcome page (Step 2).
```
