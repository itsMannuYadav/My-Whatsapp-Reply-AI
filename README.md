# My WhatsApp Reply AI

A Chrome extension (Manifest V3) that suggests three replies for the chat you have open on
WhatsApp Web, written the way **you** text: your tone, your Hinglish, your emojis, your spellings.
It runs on Groq's free API with your own key, keeps everything it learns in your browser, and never
sends a message by itself.

- **Website:** `website/` (Next.js, static export): home, features, how it works, setup guide, FAQ,
  privacy, terms
- **Store listing copy and permission justifications:** [docs/STORE_LISTING.md](docs/STORE_LISTING.md)
- **Publishing checklist:** [docs/PUBLISHING.md](docs/PUBLISHING.md)
- **Privacy policy (single source, rendered by the website):** [PRIVACY_POLICY.md](PRIVACY_POLICY.md)

## Try it locally

Needs Node.js 22.18+ (the build scripts are TypeScript run directly by Node).

```powershell
npm install
```

```powershell
npm run build
```

Open `chrome://extensions`, switch on **Developer mode**, click **Load unpacked** and pick the
`dist` folder. The welcome page opens: paste a free Groq key from
https://console.groq.com/keys, choose whether it may learn your style, then open
https://web.whatsapp.com/ and press **Alt+R** in any chat.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development build of `dist/` that rebuilds on save (reload the extension after changes) |
| `npm run build` | Production build of `dist/` (minified, no source maps) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm test` | Unit tests (Vitest): prompt building, reply parsing, style analysis, learning, retrieval, chat-export import, Groq client |
| `npm run test:e2e` | Browser tests (Playwright): loads the real extension into Chromium against a local WhatsApp-like page with a mocked Groq API, and saves screenshots to `reports/e2e/` |
| `npm run package` | Production build, release checks and `release/my-whatsapp-reply-ai-v<version>.zip` for the Web Store |
| `npm run verify` | All of the above, in order; stops at the first failure |
| `npm run icons` | Renders the extension icons, store icon and promo tiles from `scripts/icons.ts` |
| `npm run screenshots` | Runs the browser tests and turns their screenshots into the 1280×800 store screenshots in `assets/store/` |
| `npm run website:dev` / `npm run website:build` | Website dev server / static build into `website/out/` |

The e2e tests need Chromium for Playwright once: `npx playwright install chromium`.

## How it works

```
WhatsApp Web tab                         Extension service worker               Groq
┌──────────────────────────┐  message   ┌──────────────────────────────┐  HTTPS  ┌──────────────┐
│ content script           │ ─────────▶ │ engine: prompt + examples    │ ──────▶ │ GPT-OSS 120B │
│  reads the open chat     │            │  mask personal details       │         │ (20B backup) │
│  panel (closed shadow)   │ ◀───────── │  parse + repair JSON replies │ ◀────── │              │
│  inserts, never sends    │  replies   │ store: settings, style,      │         └──────────────┘
│  notices what you send   │ ─────────▶ │  examples, encrypted key     │
└──────────────────────────┘  learning  └──────────────────────────────┘
```

1. **Reading.** `src/content/wa.ts` finds the open conversation, its name and whether it's a group,
   up to 80 recent messages with who sent them and which message each one replied to (threads), and
   the message you picked WhatsApp's Reply on, if any (the suggestions then answer that one).
   `src/content/picker.ts` lets you pick several messages (a click while the panel is open, or Alt+click) for one reply
   that answers them all, numbering them in a layer of its own without touching WhatsApp's page. It
   also reads the chat list for **Next chat** (Alt+N: the next chat waiting for a reply, @mentions
   first, muted ones skipped) and the "N unread messages" divider for **Catch me up** (Alt+C).
   All WhatsApp DOM knowledge lives in this one file, with several fallbacks per element, so a
   WhatsApp redesign means fixing one place.
2. **Context.** `src/background/engine.ts` builds the request (`src/shared/prompt.ts`): your style
   guide and statistics, the chat's relationship, notes and tone, the tone you picked, any "Tell it what to say"
   instruction, and a handful of your past replies to similar messages
   (`src/shared/retrieval.ts`). The conversation is picked to fit the token budget: the newest
   messages, the picked message with what was said around it, its thread, and older messages meant
   for you (your names from Settings → My style, @mentions, replies to you) are kept, and filler is
   dropped first. A "Catch me up" summary of the chat (kept in session storage for 6 hours) is added
   as background. Phone numbers, e-mail/UPI ids, card numbers, links and one-time codes are masked
   first (`src/shared/privacy.ts`).
3. **Generating.** `src/background/groq.ts` calls Groq's OpenAI-compatible API with a strict JSON
   schema, falling back to JSON mode and then plain text for models that don't support it.
   Groq's free limits are per model, so `src/background/quota.ts` tracks each model's remaining
   per-minute budget and a request goes to another free model when the chosen one is out; only when
   every model is busy does the panel show a countdown with an automatic retry. `src/shared/parse.ts` turns whatever comes back into exactly three clean replies.
4. **Inserting.** Clicking a suggestion (or Alt+1–3) types it into WhatsApp's message box the way a
   paste would, with Undo if it replaced a draft. Sending is always the user's Enter.
5. **Learning** (only with consent). `src/shared/learning.ts` keeps your own messages from chats you
   open, what you send after a suggestion (marked as accepted or edited) and imported chat exports.
   `src/shared/style.ts` computes language mix, length, emoji and punctuation statistics locally;
   Groq writes a short style guide from a sample of up to 160 masked messages, refreshed about once
   a day when enough is new.

### Layout

```
src/
  manifest.json          MV3 manifest (version is filled from package.json at build time)
  background/            service worker: message router, engine, Groq client, storage, key encryption
  content/               WhatsApp Web: DOM adapter (wa.ts), panel UI (panel.ts/.css), controller (index.ts)
  pages/                 welcome (onboarding), popup, options (settings), shared importer
  shared/                pure logic shared by all parts: types, constants, prompt, parsing,
                         style analysis, learning, retrieval, privacy, chat-export parser
  ui/                    design tokens, icon set, tiny DOM helper
scripts/                 build (esbuild), icons, package checks + zip, store screenshots, site screenshots
tests/unit/              Vitest
tests/e2e/               Playwright + a WhatsApp-like fixture page and a mocked Groq API
website/                 Next.js 16 static site (see website/README.md)
```

## Security and privacy

- **No servers, no analytics.** The only network destination is `https://api.groq.com`, with the
  user's own key. Permissions: `storage`, host access to `api.groq.com`, and a content script on
  `web.whatsapp.com`.
- **API key at rest:** AES-GCM with a non-extractable key held in the extension's own IndexedDB;
  `chrome.storage` only ever holds ciphertext, and the key never reaches the WhatsApp tab.
- **Isolation:** the panel lives in a closed shadow root, text is rendered with `textContent` only,
  and extension pages have a strict CSP (`script-src 'self'`). `npm run package` refuses to ship
  `eval`, `new Function`, remote imports or source maps.
- **Control:** learning is off until allowed, can be paused per chat or globally, and everything can
  be exported, restored or deleted from Settings → Privacy & data.

## Limitations

- WhatsApp Web changes its markup from time to time. The e2e tests run against a fixture that
  mirrors WhatsApp's DOM hooks, not the live site, so check the real site after a WhatsApp update;
  `src/content/wa.ts` is the place to fix.
- Groq's free tier allows about 8,000 tokens a minute and 1,000 requests a day per model. A
  suggestion uses about 1,000–1,600 tokens, and the extension spreads requests over the free
  models, but very heavy use can still hit the limits. `npm run eval` measures token use and reply
  quality against a real key (`scripts/eval`).
- Not affiliated with WhatsApp or Meta. "WhatsApp" is a trademark of WhatsApp LLC, used here only to
  describe what the extension works with.
