/**
 * Serves the built website (website/out) locally and saves full-page screenshots of every page at
 * desktop and phone widths to reports/site/, for visual review.
 *
 *   npm run website:build && node scripts/site-shots.ts
 */
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'website', 'out');
const SHOTS = join(ROOT, 'reports', 'site');
const PAGES = ['/', '/features/', '/how-it-works/', '/setup/', '/faq/', '/privacy/', '/terms/', '/nope/'];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.json': 'application/json',
};

if (!existsSync(OUT)) throw new Error('Build the website first: npm run website:build');
mkdirSync(SHOTS, { recursive: true });

const server = createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  let file = normalize(join(OUT, url));
  if (!file.startsWith(OUT)) {
    res.writeHead(403).end();
    return;
  }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404, { 'content-type': TYPES['.html'] as string });
    createReadStream(join(OUT, '404.html')).pipe(res);
    return;
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});

await new Promise<void>((r) => server.listen(4319, '127.0.0.1', r));
const browser = await chromium.launch();
const errors: string[] = [];
try {
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ] as const) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    for (const path of PAGES) {
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(`${label} ${path}: ${e.message}`));
      page.on('response', (r) => {
        if (r.status() >= 400 && path !== '/nope/') errors.push(`${label} ${path}: ${r.status()} ${r.url()}`);
      });
      page.on('console', (m) => {
        if (m.type() === 'error' && path !== '/nope/') errors.push(`${label} ${path}: ${m.text()}`);
      });
      await page.goto(`http://127.0.0.1:4319${path}`, { waitUntil: 'networkidle' });
      // Scroll through so reveal-on-scroll sections render, then let the hero demo reach its suggestions.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 300) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 160));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(path === '/' ? 3400 : 900);
      const name = path === '/' ? 'home' : path.replace(/\//g, '');
      await page.screenshot({ path: join(SHOTS, `${label}-${name}.png`), fullPage: true });
      await page.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(errors.length ? `Errors:\n${errors.join('\n')}` : 'No page errors');
console.log(`Screenshots in ${SHOTS}`);
