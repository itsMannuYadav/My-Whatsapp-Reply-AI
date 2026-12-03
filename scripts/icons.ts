/**
 * Generates the extension icons and Chrome Web Store graphics from SVG sources defined here.
 * Original artwork (speech bubble + spark on a violet→teal gradient); deliberately unlike
 * WhatsApp's logo so the listing never looks like an official WhatsApp product.
 *
 * Output (committed):
 *   assets/icons/icon-{16,32,48,128}.png     toolbar / extension icons
 *   assets/icons/icon.svg                    editable source
 *   assets/store/store-icon-128.png          Web Store icon (96px art + 16px transparent padding)
 *   assets/store/promo-small-440x280.png     small promo tile
 *   assets/store/promo-marquee-1400x560.png  marquee promo tile
 *   website/public/icon.svg, website/src/app/icon.svg, website/public/og.png
 *   website/src/components/icon-data.ts      the UI icon set (src/ui/icons.ts) for the website
 *
 * Usage: node scripts/icons.ts
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { ICON_NAMES, iconShapes } from '../src/ui/icons.ts';

const ROOT = join(import.meta.dirname, '..');
const ICONS = join(ROOT, 'assets/icons');
const STORE = join(ROOT, 'assets/store');
const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

function gradient(id: string): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8B5CF6"/><stop offset="0.55" stop-color="#6366F1"/><stop offset="1" stop-color="#14B8A6"/>
  </linearGradient>`;
}

/** The mark on a 128×128 grid. `detail` adds the gloss and the small dot (hidden at 16px). */
function mark(id: string, detail: boolean): string {
  return `
  <rect x="4" y="4" width="120" height="120" rx="32" fill="url(#${id})"/>
  ${detail ? `<rect x="4" y="4" width="120" height="60" rx="32" fill="#fff" opacity="0.08"/>` : ''}
  <path d="M40 34h48a16 16 0 0 1 16 16v24a16 16 0 0 1-16 16H62l-17 14a2 2 0 0 1-3.3-1.5V90H40a16 16 0 0 1-16-16V50a16 16 0 0 1 16-16z" fill="#fff"/>
  <path transform="translate(0 5)" d="M64 46.5c1.2 6.8 3.7 9.3 10.5 10.5-6.8 1.2-9.3 3.7-10.5 10.5-1.2-6.8-3.7-9.3-10.5-10.5 6.8-1.2 9.3-3.7 10.5-10.5z" fill="url(#${id})"/>
  ${detail ? '<circle cx="100" cy="26" r="6" fill="#fff" opacity="0.85"/>' : ''}`;
}

function iconSvg(detail = true): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><defs>${gradient('g')}</defs>${mark('g', detail)}</svg>`;
}

function render(svg: string, width: number, outFile: string): void {
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' },
  })
    .render()
    .asPng();
  writeFileSync(outFile, png);
}

function card(x: number, y: number, w: number, h: number, label: string, text: string, scale: number, accent = false): string {
  const r = 14 * scale;
  return `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${accent ? '#ffffff' : '#ffffff'}" opacity="${accent ? 1 : 0.96}"/>
    <rect x="${x + 14 * scale}" y="${y + 14 * scale}" width="${label.length * 7.2 * scale + 16 * scale}" height="${20 * scale}" rx="${6 * scale}" fill="#6D5EF6" opacity="0.12"/>
    <text x="${x + 22 * scale}" y="${y + 28.5 * scale}" font-family="${FONT}" font-size="${11 * scale}" font-weight="700" fill="#5B4CE0" letter-spacing="${0.6 * scale}">${label.toUpperCase()}</text>
    <text x="${x + 16 * scale}" y="${y + 72 * scale}" font-family="${FONT}" font-size="${22 * scale}" fill="#17161F">${text}</text>
  </g>`;
}

function promo(w: number, h: number): string {
  const s = h / 560;
  const big = w >= 1000;
  const iconSize = (big ? 150 : 84) * s * (big ? 1 : 2.1);
  const ix = big ? 110 * s : 28;
  const iy = big ? 120 * s : 30;
  const tx = big ? ix + iconSize + 44 * s : 28;
  const ty = big ? 205 * s : 160;
  const cards = big
    ? [
        card(110 * s, 350 * s, 370 * s, 120 * s, 'Say yes', 'haan bro pakka, 8 baje milte', s),
        card(510 * s, 350 * s, 370 * s, 120 * s, 'Ask when', 'kab tak free hoga tu?', s),
        card(910 * s, 350 * s, 380 * s, 120 * s, 'Tease', 'tu fir late aayega na', s),
      ].join('')
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    ${gradient('g')}
    <radialGradient id="glow1" cx="0.15" cy="0.1" r="0.8"><stop offset="0" stop-color="#8B5CF6" stop-opacity="0.55"/><stop offset="1" stop-color="#8B5CF6" stop-opacity="0"/></radialGradient>
    <radialGradient id="glow2" cx="0.95" cy="0.95" r="0.7"><stop offset="0" stop-color="#14B8A6" stop-opacity="0.45"/><stop offset="1" stop-color="#14B8A6" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="#0E0C1D"/>
  <rect width="${w}" height="${h}" fill="url(#glow1)"/>
  <rect width="${w}" height="${h}" fill="url(#glow2)"/>
  <g transform="translate(${ix} ${iy}) scale(${iconSize / 128})">${mark('g', true)}</g>
  <text x="${tx}" y="${ty}" font-family="${FONT}" font-size="${(big ? 92 : 40) * (big ? s : 1)}" font-weight="800" fill="#FFFFFF" letter-spacing="-1">Reply AI</text>
  <text x="${tx}" y="${ty + (big ? 62 * s : 34)}" font-family="${FONT}" font-size="${big ? 34 * s : 17}" fill="#C9C5F5">Replies that sound exactly like you.</text>
  ${big ? '' : `<text x="28" y="${ty + 64}" font-family="${FONT}" font-size="13" fill="#8F8AB8">Learns your tone · Hinglish · emojis</text>`}
  ${cards}
</svg>`;
}

function main(): void {
  mkdirSync(ICONS, { recursive: true });
  mkdirSync(STORE, { recursive: true });
  writeFileSync(join(ICONS, 'icon.svg'), iconSvg());
  for (const size of [16, 32, 48, 128]) render(iconSvg(size >= 32), size, join(ICONS, `icon-${size}.png`));

  // Store icon: 128×128 canvas, 96×96 artwork, transparent padding (Chrome Web Store guidelines).
  const padded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><defs>${gradient('g')}</defs><g transform="translate(16 16) scale(0.75)">${mark('g', true)}</g></svg>`;
  render(padded, 128, join(STORE, 'store-icon-128.png'));
  render(promo(440, 280), 440, join(STORE, 'promo-small-440x280.png'));
  render(promo(1400, 560), 1400, join(STORE, 'promo-marquee-1400x560.png'));

  const site = join(ROOT, 'website');
  if (existsSync(site)) {
    mkdirSync(join(site, 'public'), { recursive: true });
    mkdirSync(join(site, 'src/app'), { recursive: true });
    writeFileSync(join(site, 'public/icon.svg'), iconSvg());
    writeFileSync(join(site, 'src/app/icon.svg'), iconSvg());
    // Social preview (1200×630): the marquee artwork centred on the same background.
    const inner = promo(1400, 560).replace(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="560"',
      '<svg x="0" y="75" width="1200" height="480"',
    );
    const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#0E0C1D"/>${inner}</svg>`;
    render(og, 1200, join(site, 'public/og.png'));

    // The extension's UI icons, so the website and the extension share one icon set.
    const shapes = Object.fromEntries(ICON_NAMES.map((name) => [name, iconShapes(name)]));
    writeFileSync(
      join(site, 'src/components/icon-data.ts'),
      [
        '// Generated from src/ui/icons.ts (Lucide-style shapes, ISC licence) so the website and the extension share one icon set.',
        '// Do not edit: run `npm run icons` in the repository root.',
        `export const ICONS = ${JSON.stringify(shapes, null, 2)} as const satisfies Record<string, readonly (readonly [string, Record<string, string>])[]>;`,
        '',
        'export type IconName = keyof typeof ICONS;',
        '',
      ].join('\n'),
    );
  }
  console.log('[icons] wrote icons, store graphics and website icons');
}

main();
