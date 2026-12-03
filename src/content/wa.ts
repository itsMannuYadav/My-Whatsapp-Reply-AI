/**
 * WhatsApp Web DOM adapter. WhatsApp's markup is obfuscated and changes often, so every lookup
 * relies on the most stable hooks available (element ids, data-id, data-pre-plain-text, ARIA
 * roles, contenteditable) with fallbacks, and every selector lives in this one file.
 */
import { jidKeyOf, nameKeyOf } from '../shared/learning.ts';
import { canonical, similarity } from '../shared/text.ts';
import type { ChatMessage, ChatSnapshot } from '../shared/types.ts';

const ROW_ID = /^(true|false)_/;

export const SELECTORS = {
  main: '#main',
  header: 'header',
  footer: 'footer',
  composer: ['div[contenteditable="true"][role="textbox"]', 'div[contenteditable="true"][data-tab]', 'div[contenteditable="true"]'],
  row: '[data-id]',
  copyable: '.copyable-text[data-pre-plain-text]',
  text: 'span.selectable-text, [data-testid="selectable-text"]',
  quoted: '[aria-label*="uoted" i], .quoted-mention, [data-testid="quoted-message"]',
  sendButton: '[data-icon*="send" i], button[aria-label="Send"], [data-testid="compose-btn-send"]',
} as const;

export function getMain(): HTMLElement | null {
  return document.querySelector<HTMLElement>(SELECTORS.main);
}

export function getFooter(main: HTMLElement | null = getMain()): HTMLElement | null {
  return main?.querySelector<HTMLElement>(SELECTORS.footer) ?? null;
}

export function getComposer(main: HTMLElement | null = getMain()): HTMLElement | null {
  if (!main) return null;
  const scope = getFooter(main) ?? main;
  for (const sel of SELECTORS.composer) {
    const el = scope.querySelector<HTMLElement>(sel);
    if (el) return el;
  }
  return null;
}

export function getChatName(main: HTMLElement): string {
  const header = main.querySelector<HTMLElement>(SELECTORS.header);
  if (!header) return '';
  const candidates = header.querySelectorAll<HTMLElement>(
    '[data-testid="conversation-info-header-chat-title"], span[dir="auto"], div[role="button"] span[title]',
  );
  for (const el of candidates) {
    const t = (el.getAttribute('title') || el.textContent || '').trim();
    if (t && t.length <= 120) return t;
  }
  return '';
}

/** Visible text of a node: text nodes, emoji images (via alt), line breaks and block boundaries. */
export function nodeText(root: Node, skip?: (el: Element) => boolean): string {
  let out = '';
  const walk = (n: Node): void => {
    if (n.nodeType === Node.TEXT_NODE) {
      out += n.nodeValue ?? '';
      return;
    }
    if (!(n instanceof Element)) return;
    if (skip?.(n)) return;
    const tag = n.tagName;
    if (tag === 'IMG') {
      out += n.getAttribute('alt') ?? '';
      return;
    }
    if (tag === 'BR') {
      out += '\n';
      return;
    }
    if (tag === 'BUTTON' || tag === 'SCRIPT' || tag === 'STYLE') return;
    const block = tag === 'P' || tag === 'DIV';
    if (block && out && !out.endsWith('\n')) out += '\n';
    for (const c of Array.from(n.childNodes)) walk(c);
  };
  walk(root);
  return out.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** Message rows currently rendered in the open chat, oldest first, outermost elements only. */
export function getRows(main: HTMLElement): HTMLElement[] {
  const all = Array.from(main.querySelectorAll<HTMLElement>(SELECTORS.row)).filter((el) => ROW_ID.test(el.dataset.id ?? ''));
  return all.filter((el) => {
    const parent = el.parentElement?.closest<HTMLElement>(SELECTORS.row);
    return !parent || !ROW_ID.test(parent.dataset.id ?? '');
  });
}

function parsePre(pre: string): { time?: string; sender?: string } {
  // "[10:32 pm, 03/12/2026] Rahul Sharma: "
  const m = /^\[([^,\]]+),[^\]]*\]\s*(.*?):\s*$/.exec(pre.trim());
  if (!m) return {};
  const out: { time?: string; sender?: string } = {};
  if (m[1]) out.time = m[1].trim();
  if (m[2]) out.sender = m[2].trim();
  return out;
}

function placeholderFor(row: HTMLElement): string {
  const text = row.textContent ?? '';
  if (/this message was deleted|you deleted this message/i.test(text)) return '';
  if (row.querySelector('[data-icon*="audio" i], [data-icon*="ptt" i], [aria-label*="voice message" i]')) return '[voice message]';
  if (row.querySelector('video, [data-icon*="video" i]')) return '[video]';
  if (row.querySelector('[data-icon*="document" i], [data-icon*="doc-" i]')) return '[document]';
  if (row.querySelector('[data-icon*="sticker" i]')) return '[sticker]';
  if (row.querySelector('img[src^="blob:"], img[src^="data:image"]')) return '[photo]';
  return '';
}

export function readRow(row: HTMLElement): ChatMessage | null {
  const id = row.dataset.id ?? '';
  const fromMe = id.startsWith('true_');
  const copyables = row.querySelectorAll<HTMLElement>(SELECTORS.copyable);
  const copyable = copyables[copyables.length - 1];
  let text = '';
  let meta: { time?: string; sender?: string } = {};
  if (copyable) {
    meta = parsePre(copyable.getAttribute('data-pre-plain-text') ?? '');
    const isQuoted = (el: Element): boolean => el.closest(SELECTORS.quoted) !== null && el !== copyable;
    const parts = Array.from(copyable.querySelectorAll<HTMLElement>(SELECTORS.text)).filter((el) => !isQuoted(el));
    // Nested matches (span inside span) would double the text: keep outermost.
    const outer = parts.filter((el) => !parts.some((p) => p !== el && p.contains(el)));
    const main = outer[outer.length - 1];
    text = main ? nodeText(main) : nodeText(copyable, (el) => el.matches(SELECTORS.quoted));
  }
  if (!text) text = placeholderFor(row);
  if (!text) return null;
  const msg: ChatMessage = { id, fromMe, text };
  if (meta.time) msg.time = meta.time;
  if (meta.sender && !fromMe) msg.sender = meta.sender;
  return msg;
}

export function readMessages(main: HTMLElement, limit = 60): ChatMessage[] {
  const rows = getRows(main);
  const out: ChatMessage[] = [];
  for (const row of rows.slice(-limit * 2)) {
    const m = readRow(row);
    if (m) out.push(m);
  }
  return out.slice(-limit);
}

function identity(rows: readonly HTMLElement[], name: string): { chatKey: string; nameKey: string; isGroup: boolean } {
  const nameKey = nameKeyOf(name || 'unknown');
  for (let i = rows.length - 1; i >= Math.max(0, rows.length - 8); i--) {
    const id = rows[i]?.dataset.id ?? '';
    const jid = id.split('_')[1] ?? '';
    if (jid.includes('@')) return { chatKey: jidKeyOf(jid), nameKey, isGroup: jid.endsWith('@g.us') };
  }
  return { chatKey: nameKey, nameKey, isGroup: false };
}

export function snapshot(limit = 60): ChatSnapshot | null {
  const main = getMain();
  if (!main) return null;
  const chatName = getChatName(main);
  const rows = getRows(main);
  const messages = readMessages(main, limit);
  return { ...identity(rows, chatName), chatName, messages };
}

/** Cheap signature of the open chat, used to detect chat switches. */
export function chatSignature(): string {
  const main = getMain();
  if (!main) return '';
  const rows = getRows(main);
  return `${getChatName(main)}|${identity(rows, '').chatKey}`;
}

export function readComposer(box: HTMLElement | null = getComposer()): string {
  return box ? nodeText(box) : '';
}

function selectAll(box: HTMLElement): void {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(box);
  sel.removeAllRanges();
  sel.addRange(range);
}

function caretToEnd(box: HTMLElement): void {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(box);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));

function sameText(a: string, b: string): boolean {
  const x = canonical(a);
  const y = canonical(b);
  return x === y || (y.length > 0 && similarity(x, y) >= 0.92);
}

function viaExecCommand(text: string): void {
  // Deprecated but still the most faithful way to "type" into WhatsApp's rich-text editor:
  // it fires the same beforeinput/input events as real typing.
  document.execCommand('insertText', false, text);
}

function viaPaste(box: HTMLElement, text: string): void {
  const data = new DataTransfer();
  data.setData('text/plain', text);
  box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}

/**
 * Replaces the composer's content with `text`. Never sends: the user always reviews and presses
 * Enter themselves. Returns false if WhatsApp's editor did not accept the text.
 */
export async function setComposerText(text: string): Promise<boolean> {
  const box = getComposer();
  if (!box) return false;
  box.focus();
  if (text === '') {
    selectAll(box);
    document.execCommand('delete', false);
    await frame();
    return readComposer(box) === '';
  }
  const attempts = text.includes('\n') ? [() => viaPaste(box, text), () => viaExecCommand(text)] : [() => viaExecCommand(text), () => viaPaste(box, text)];
  for (const attempt of attempts) {
    box.focus();
    selectAll(box);
    attempt();
    await frame();
    if (sameText(readComposer(box), text)) {
      caretToEnd(box);
      return true;
    }
  }
  return false;
}

/** Finds the row of a just-sent message so learning can use WhatsApp's own message id. */
export function findOutgoingRow(text: string): string | null {
  const main = getMain();
  if (!main) return null;
  const rows = getRows(main).slice(-6).reverse();
  for (const row of rows) {
    if (!(row.dataset.id ?? '').startsWith('true_')) continue;
    const msg = readRow(row);
    if (msg && sameText(msg.text, text)) return row.dataset.id ?? null;
  }
  return null;
}

/** Nearest scrollable ancestor of the message list (for "Learn from this chat"). */
export function messageScroller(main: HTMLElement): HTMLElement | null {
  let el: HTMLElement | null = getRows(main)[0] ?? null;
  while (el && el !== main) {
    const style = getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 10) return el;
    el = el.parentElement;
  }
  return null;
}

function luminance(color: string): number | null {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(color);
  if (!m) return null;
  if (m[4] !== undefined && Number(m[4]) < 0.5) return null;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** True when WhatsApp is in dark mode. */
export function isDarkTheme(): boolean {
  const cls = `${document.documentElement.className} ${document.body?.className ?? ''}`;
  if (/\bdark\b/.test(cls)) return true;
  let el: HTMLElement | null = getFooter() ?? getMain() ?? document.body;
  while (el) {
    const lum = luminance(getComputedStyle(el).backgroundColor);
    if (lum !== null) return lum < 0.45;
    el = el.parentElement;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

/** False when a WhatsApp overlay (media viewer, modal, drawer) covers the composer. */
export function composerVisible(footer: HTMLElement): boolean {
  const r = footer.getBoundingClientRect();
  if (r.width < 200 || r.height < 20) return false;
  const x = r.left + r.width / 2;
  const y = r.top + Math.min(r.height / 2, 24);
  if (y < 0 || y > window.innerHeight) return false;
  const hit = document.elementFromPoint(x, y);
  return hit === null || footer.contains(hit) || hit.closest('mwra-root') !== null;
}
