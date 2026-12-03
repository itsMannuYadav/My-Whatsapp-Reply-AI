/**
 * Chrome Web Store screenshots (1280×800) from the real screenshots the end-to-end tests save in
 * reports/e2e/. Each one is a framed screenshot with a short headline, rendered by Chromium.
 *
 *   npm run screenshots     (runs the e2e tests first, then writes assets/store/screenshot-*.png)
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = join(import.meta.dirname, '..');
const SRC = join(ROOT, 'reports', 'e2e');
const OUT = join(ROOT, 'assets', 'store');

const SLIDES = [
  { shot: '11-chat-suggestions', anchor: 'bottom', kicker: 'One click, three replies', title: 'Replies that sound <em>exactly like you</em>', text: 'Tap Replies above the message box. Pick one, tweak it, press Enter.' },
  { shot: '30-options-style', anchor: 'top', kicker: 'Learns your style', title: 'Your Hinglish, emojis <em>and tone</em>', text: 'It learns from your own messages and every edit, only with your permission.' },
  { shot: '15-dark-mode', anchor: 'bottom', kicker: '13 tones · light & dark', title: 'Funny, caring, formal… <em>your call</em>', text: 'Pick a tone per reply or per chat. It follows WhatsApp’s theme.' },
  { shot: '13-chat-sheet', anchor: 'bottom', kicker: 'Knows who’s who', title: 'Pitched right for <em>every chat</em>', text: 'Tell it who someone is to you. Pause it for private chats.' },
  { shot: '35-options-privacy', anchor: 'top', kicker: 'Private by design', title: 'Your chats stay <em>on your device</em>', text: 'No account, no servers. Personal details are masked before reaching Groq.' },
] as const;

function page(img: string, s: (typeof SLIDES)[number]): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0}
  body{width:1280px;height:800px;overflow:hidden;font-family:'Segoe UI Variable Display','Segoe UI',system-ui,sans-serif;color:#16151f;
    background:radial-gradient(900px 500px at 0% 0%,rgba(139,92,246,.22),transparent 70%),radial-gradient(800px 500px at 100% 10%,rgba(20,184,166,.18),transparent 70%),#f7f6fc}
  .head{position:absolute;left:72px;top:44px;width:1136px;display:flex;align-items:flex-end;justify-content:space-between;gap:40px}
  .kicker{display:inline-block;font-size:17px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#5546dc;background:#efedfe;border:1px solid rgba(109,94,246,.25);padding:6px 14px;border-radius:999px}
  h1{margin-top:14px;font-size:46px;line-height:1.08;letter-spacing:-.02em;font-weight:750}
  h1 em{font-style:normal;background:linear-gradient(100deg,#8b5cf6,#6366f1 45%,#14b8a6);-webkit-background-clip:text;background-clip:text;color:transparent}
  p{font-size:21px;line-height:1.45;color:#5f5e75;max-width:420px;padding-bottom:6px}
  .frame{position:absolute;left:72px;top:232px;width:1136px;height:532px;border-radius:22px;overflow:hidden;background:#fff;border:1px solid #e7e5f1;
    box-shadow:0 40px 90px -30px rgba(40,30,110,.45)}
  .bar{height:38px;display:flex;align-items:center;gap:8px;padding:0 16px;background:#f2f1fa;border-bottom:1px solid #e7e5f1}
  .bar i{width:12px;height:12px;border-radius:50%;display:block}
  .shot{position:relative;height:calc(100% - 38px);overflow:hidden}
  .shot img{position:absolute;left:0;width:100%;display:block}
  </style></head><body>
  <div class="head"><div><span class="kicker">${s.kicker}</span><h1>${s.title}</h1></div><p>${s.text}</p></div>
  <div class="frame"><div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i></div><div class="shot"><img src="${img}" style="${s.anchor}:0"></div></div>
  </body></html>`;
}

const missing = SLIDES.filter((s) => !existsSync(join(SRC, `${s.shot}.png`)));
if (missing.length) {
  console.error(`Missing ${missing.map((s) => s.shot).join(', ')} in reports/e2e: run "npm run test:e2e" first.`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
for (const [i, s] of SLIDES.entries()) {
  const img = `data:image/png;base64,${readFileSync(join(SRC, `${s.shot}.png`)).toString('base64')}`;
  await tab.setContent(page(img, s), { waitUntil: 'load' });
  await tab.screenshot({ path: join(OUT, `screenshot-${i + 1}.png`) });
}
await browser.close();
console.log(`[screenshots] wrote ${SLIDES.length} store screenshots to assets/store/`);
