# Changelog

## 1.1.0 · 2026-12-04

Built around Groq's free limits, and tested with chats from across India.

- Works with WhatsApp Web's new page layout (December 2026), on which 1.0.0 found no messages: messages and who sent them, groups (communities too), stickers and photo albums, the Send button, and the chat list's unread counts, @mentions and muted chats are read again. The older layout still works.
- The panel stays above WhatsApp's own preview of the message you're replying to, instead of covering it.
- Fixed: right after switching chats, Alt+1–3 could put a reply meant for the previous chat into the new one.
- Esc closes the panel and leaves the chat open; the next Esc is WhatsApp's again.
- Catch me up and the line above the suggestions call you “you” and the other person by name, and “Asked of you” lists only real questions and requests.
- A chat written in Devanagari, Bengali, Tamil or another Indian script gets replies in that script from day one, before Reply AI has learned anything about you.
- Hindi verbs about you match you: once Reply AI knows you say “aa rahi hu” (or you set it in Settings → My style), a reply the AI wrote as “book kar leta hu” is shown as “book kar leti hu”. Until it knows, replies stay neutral (“bhej denge”, “भेज देंगे”) instead of defaulting to the masculine form or writing both with a slash (“leta/leti”). Tested on formal office and government chats in Hindi and Hinglish.
- Plainer for everyone: the box under the suggestions says “Tell it what to say…”, Hindi is labelled हिंदी in Settings, light grey text is darker (WCAG AA contrast) and the smallest labels are a little larger.
- The welcome page and Settings say exactly what goes to Groq and when, and suggest checking your organisation's rules before using Reply AI for office or government chats.

- Stays inside the free limits whatever the language: a request is about 1,000–1,600 tokens, token counts are now estimated per script (Hindi, Bengali, Tamil, Punjabi and other Indian scripts cost 2–3 times more than English), so Indian-language chats and the style analysis no longer outgrow Groq's per-minute limit.
- Groq's free limits are per model: when the chosen model's minute is used up, the request goes to another free model (Qwen, then GPT-OSS 20B) instead of waiting. The countdown only appears when every model is busy, and says when it is the daily limit.
- The background style analysis runs on the backup model, and only when you haven't asked for replies for a while. Switching chats with the panel open waits a moment, so flicking through chats doesn't spend the quota; automatic requests are spaced out.
- An emoji or sticker gets emoji replies. Greetings, good-morning forwards and festival wishes get short, warm answers. Sad news (a loss, an illness, an accident) gets only gentle, supportive replies. Photos, voice notes, stickers, GIFs and forwarded messages are recognised.
- Replies keep the chat's language and script: Hinglish, Marathi, Tamil, Bengali, Punjabi, Gujarati, Telugu, Kannada, Malayalam, Assamese, Odia, in Latin letters or their own script. Hindi-type replies say "aa rahi hu" or "aa raha hu" correctly: read from your own verbs (or how the other person writes to you), neutral when unsure, or set it yourself with “In Hindi, I say” in Settings → My style. Replies never assume a religion or invent plans and facts.
- Replying to a specific message: pick WhatsApp's Reply on any message, in a group or a one-to-one chat, and the suggestions answer that message (even with newer ones below it). The panel shows “Replying to …”, and cancelling the Reply goes back to the newest message.
- Pick the messages to reply to: with the panel open, just click the messages a reply should cover, from different people and from different times, your own included (click again to unpick). They are numbered in the chat, and a moment after the last click all three suggestions answer them together in one message, without a pick button or a Done. Clicks on links, photos, voice notes and buttons, on the background beside a message, double-clicks and selecting text to copy still do what they do in WhatsApp. With the panel closed, the chat looks and works as usual, and the picks come back with the panel. “Click a message to reply to it” in Settings turns this off. The pick button and Alt+click still work too, Edit and Clear change the picks, and sending the reply lets them go.
- Understands the whole conversation, not just the last few lines: threads are read (who replied to whom), the picked message comes with what was said around it, and older messages that tag you or reply to you stay in context however much chatter followed. Add the names people call you (Settings → My style) and a question tagged to you 20 messages ago still gets the answer, not the lunch plans after it. When someone asks several things at once, every option answers all of them.
- Catch me up (Alt+C, or the hint when a chat has many unread messages): what's going on, what is asked of you, with a Reply button for each, and the plans, dates and deadlines. Later suggestions in that chat use the summary as background.
- Next chat (Alt+N, or “Next” in the panel): opens the next chat waiting for your reply, @mentions first, muted groups skipped, with suggestions on their way. After you send, the toast offers the next one. Nothing is ever sent for you.
- Fixed: pressing Enter right after Alt+1 could put the reply back in the message box after sending it.
- The panel can be dragged anywhere by its title bar (double-click or the ⤓ button puts it back), it is shorter when docked, and the chat keeps its newest messages visible above it.
- Small-context models (under 8K) are no longer offered.

## 1.0.0 · 2026-12-04

First release.

- Three reply suggestions for the open WhatsApp Web chat, each a different way to answer, with a one-line summary of what the other person is asking.
- Style learning (opt-in): learns from your messages in chats you open, from what you send and from how you edit suggestions; optional import of WhatsApp chat exports (.txt/.zip, Android and iPhone formats).
- AI-written style guide you can read and edit; language mix, length, emoji and punctuation statistics.
- 13 tones, per-chat default tone, relationship and notes; “Steer it” instructions; follow-ups and conversation starters.
- One-click insertion that never sends, Undo for replaced drafts, clipboard fallback; shortcuts Alt+R, Alt+1–3, Esc and Alt+Shift+R.
- Groq: GPT-OSS 120B by default with GPT-OSS 20B backup and any chat model on the key; strict JSON output with fallbacks; clear rate-limit countdown with automatic retry.
- Privacy: everything stored locally, API key encrypted, personal details masked before sending, per-chat pause, export/restore and delete-all.
- Onboarding, popup and settings pages; light and dark themes.
