# Privacy policy

**My WhatsApp Reply AI** · Effective 4 December 2026

My WhatsApp Reply AI ("Reply AI", "the extension") is a free Chrome extension that suggests replies in WhatsApp Web. It is built to be private by design: it has no servers, no accounts, no analytics and no advertising. This policy explains exactly what the extension handles, where it goes, and the choices you have.

## The short version

- Everything Reply AI learns about you is stored **only in your browser** on your computer.
- The developer of Reply AI **never receives** your messages, contacts, style profile, API key or usage. There is no server to send them to.
- When you ask for suggestions (and when your style is analysed), text is sent **directly from your browser to Groq**, the AI provider you connect with your own API key. Phone numbers, e-mail and UPI ids, links, card numbers and one-time codes are masked first (you can turn this off).
- Style learning is **off until you allow it**, and you can pause, export or delete everything at any time.
- Reply AI **never sends WhatsApp messages** for you. You always press Enter yourself.

## What the extension handles

### Messages in the chat you have open

To suggest replies, Reply AI reads the recent messages of the WhatsApp Web conversation that is open on your screen, together with the chat's name. It does this when you ask for suggestions (clicking "Replies" or pressing the shortcut) and, depending on the "When to suggest" setting, when a new message arrives in the open chat. It only ever reads the chat that is open on screen, never your other chats, and never reads chats you have paused.

### Your style profile (only with your permission)

If you turn on style learning, Reply AI stores:

- **Examples of your own messages**: messages you wrote in chats you open, messages you send while the extension is active, and messages from chat exports you choose to import. Each example is kept with the message it answered, shortened to at most 400 characters each, and the collection is capped at 4,000 examples (the oldest are dropped first).
- **Statistics** computed from those examples, such as typical message length, language mix, favourite emojis and punctuation habits.
- **A written style guide**, created by the AI from a sample of your messages or written by you.
- **Edit patterns**: how you changed suggestions before sending them (for example removing full stops or swapping words).

You can choose separately whether it learns from chats you open, from what you send, and from your edits.

### Chat settings

If you add them, Reply AI stores the names of chats you have used it in, a relationship note ("college friend"), a preferred tone, free-text notes, and whether the chat is paused.

### Your Groq API key

Your key is encrypted with a key that never leaves your browser (AES-GCM, held by the browser as non-extractable) and stored in the extension's local storage. It is only ever sent to api.groq.com, to authorise your requests.

### Settings and usage counts

Your preferences, and simple counters such as how many suggestions you requested today, are stored locally so the popup can show them. They are never sent anywhere.

## What is sent to Groq, and when

Reply AI uses [Groq](https://groq.com) to generate text. Requests go from your browser straight to Groq's API using **your own** API key; they do not pass through any server run by the developer.

- **When suggestions are made** (see "Messages in the chat you have open" above): the recent messages of the open chat (with sender names in group chats), your style guide and habits, a few of your past messages as examples, the chat's relationship note and tone, and any instruction you typed in "Tell it what to say…".
- **When your style is analysed**: a sample of up to 160 of your own messages and their statistics. This happens when you click "Analyse my style", and automatically (if "Refresh my style profile automatically" is on) once enough messages have been learned, then about once a day at most as the collection grows.

With **Mask personal details** on (the default), phone numbers, e-mail and UPI ids, links, card numbers and one-time codes are replaced with placeholders before anything is sent. Groq processes this data to return a response under its own terms and privacy policy, which you accept when you create your Groq account: see [groq.com/privacy-policy](https://groq.com/privacy-policy/).

## What Reply AI never does

- It never sends your data to the developer or to any party other than Groq.
- It never sells, rents or shares your data, and never uses it for advertising or credit-worthiness.
- It never sends WhatsApp messages, reads chats in the background, or accesses your phone.
- It never loads or runs code from the internet; everything it runs is inside the extension.
- It uses no cookies, analytics, tracking pixels or crash reporters.

## Permissions

- **Storage**: to keep your settings, style profile and encrypted key on your computer.
- **Access to web.whatsapp.com**: to read the open conversation when you ask and to show the reply panel.
- **Access to api.groq.com**: to send requests to the AI provider you connected.

## Your choices and control

- **Consent**: style learning is off until you allow it during setup or in Settings → Learning. You can turn each source on or off at any time.
- **Pause a chat**: from the panel's ⋯ menu or Settings → Chats. Paused chats are never read or learned from.
- **See and edit**: Settings → My style shows your style profile and guide, which you can edit or clear; Settings → Learning lists learned examples, which you can delete.
- **Export**: Settings → Privacy & data → Export my data (your API key is never included).
- **Delete**: Settings → Privacy & data → Delete all data erases everything from this browser. Uninstalling the extension also removes all its data.
- **Groq data**: to manage data held by Groq, or to revoke your key, use your Groq account at console.groq.com.

## Children

Reply AI is not directed at children under 13 and does not knowingly process their data. Groq's own terms set a minimum age for creating an API account.

## Security

Data is kept in the browser's extension storage, which other websites cannot read, and is limited to the extension's own trusted pages. The API key is encrypted at rest. No security measure is perfect: anyone with access to your unlocked computer and browser profile could open the extension's settings.

## Changes

If this policy changes, the new version will be published on this page with a new effective date. Material changes will also be noted in the extension's release notes.

## Contact

Reply AI is an independent project and is not affiliated with, endorsed by or sponsored by WhatsApp or Meta. For questions about this policy, use the developer contact on the extension's Chrome Web Store listing.
