/**
 * WhatsApp Web DOM adapter. WhatsApp's markup is obfuscated and changes often, so every lookup
 * relies on the most stable hooks available (element ids, data-id, data-pre-plain-text, ARIA
 * roles, contenteditable) with fallbacks, and every selector lives in this one file.
 */
import { jidKeyOf, nameKeyOf } from '../shared/learning.ts';
import { canonical, similarity } from '../shared/text.ts';
import type { ChatMessage, ChatSnapshot, Quote, ReplyTarget } from '../shared/types.ts';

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

/** The message row an element belongs to (the outermost one), or null outside the messages. */
export function rowOf(el: Element | null, main: HTMLElement | null = getMain()): HTMLElement | null {
  if (!el || !main || !main.contains(el)) return null;
  let found: HTMLElement | null = null;
  let row = el.closest<HTMLElement>(SELECTORS.row);
  while (row && main.contains(row)) {
    if (ROW_ID.test(row.dataset.id ?? '')) found = row;
    row = row.parentElement?.closest<HTMLElement>(SELECTORS.row) ?? null;
  }
  return found;
}

/** The rendered row of a message, by WhatsApp's id. */
export function findRow(main: HTMLElement, id: string): HTMLElement | null {
  return getRows(main).find((r) => r.dataset.id === id) ?? null;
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

const STICKER = '[data-icon*="sticker" i], [data-testid*="sticker" i], [aria-label*="sticker" i], img[alt*="sticker" i]';
const GIF = '[data-icon*="gif" i], [data-testid*="gif" i], [aria-label*="gif" i]';

/** Stickers have no bubble: a small, square picture (animated ones are drawn on a canvas). */
function looksLikeSticker(row: HTMLElement): boolean {
  const pics = row.querySelectorAll<HTMLElement>('img[src^="blob:"], img[src^="data:image"], canvas');
  for (const pic of pics) {
    const r = pic.getBoundingClientRect();
    if (r.width >= 60 && r.width <= 210 && Math.abs(r.width - r.height) <= 8) return true;
  }
  return false;
}

/**
 * A real picture in a message. WhatsApp draws every emoji as a tiny <img> with a data: URL (the
 * emoji itself is its alt text), so small images and emoji images don't count.
 */
function hasPicture(row: HTMLElement): boolean {
  for (const img of row.querySelectorAll<HTMLImageElement>('img[src^="blob:"], img[src^="data:image"]')) {
    if (img.classList.contains('emoji') || img.hasAttribute('data-plain-text')) continue;
    const r = img.getBoundingClientRect();
    if (r.width >= 48 && r.height >= 48) return true;
  }
  return false;
}

function placeholderFor(row: HTMLElement): string {
  const text = row.textContent ?? '';
  if (/this message was deleted|you deleted this message/i.test(text)) return '';
  if (row.querySelector('[data-icon*="audio" i], [data-icon*="ptt" i], [aria-label*="voice message" i]')) return '[voice message]';
  if (row.querySelector(STICKER)) return '[sticker]';
  if (row.querySelector(GIF)) return '[GIF]';
  if (row.querySelector('video, [data-icon*="video" i]')) return '[video]';
  if (row.querySelector('[data-icon*="document" i], [data-icon*="doc-" i]')) return '[document]';
  if (looksLikeSticker(row)) return '[sticker]';
  if (hasPicture(row)) return '[photo]';
  return '';
}

/** WhatsApp marks forwarded messages with a small "Forwarded" label. */
function isForwarded(row: HTMLElement): boolean {
  return row.querySelector('[data-icon*="forwarded" i], [data-testid*="forwarded" i], [aria-label^="forwarded" i]') !== null;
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
  if (isForwarded(row)) text = `[forwarded] ${text}`;
  const msg: ChatMessage = { id, fromMe, text };
  if (meta.time) msg.time = meta.time;
  if (meta.sender && !fromMe) msg.sender = meta.sender;
  const quote = readQuote(row);
  if (quote) msg.quote = quote;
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

// ---------------------------------------------------------------------------------------------
// Replying to a specific message (WhatsApp's "Reply")

const QUOTE_HINT = '.quoted-mention, [aria-label*="uoted" i], [data-testid*="quoted" i]';

/**
 * The "replying to" preview WhatsApp shows above the message box after the user picks Reply on a
 * message: its first line is the author, the rest the (shortened) message. Null when not replying.
 */
export function replyPreview(main: HTMLElement | null = getMain()): { sender: string; text: string } | null {
  const footer = getFooter(main);
  const composer = getComposer(main);
  if (!main || !footer || !composer) return null;
  // Not the message box itself, and not a quote inside a message bubble in the chat.
  const usable = (el: HTMLElement): boolean => !el.contains(composer) && !composer.contains(el) && el.closest(SELECTORS.row) === null;
  let hit = Array.from(footer.querySelectorAll<HTMLElement>(QUOTE_HINT)).find(usable);
  if (!hit) {
    // Some layouts draw the preview just above the footer rather than inside it.
    const top = footer.getBoundingClientRect().top;
    hit = Array.from(main.querySelectorAll<HTMLElement>(QUOTE_HINT)).find((el) => {
      if (footer.contains(el) || !usable(el)) return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom <= top + 4 && r.bottom >= top - 160;
    });
  }
  if (!hit) return null;
  // Widen to the whole preview block (author + text), stopping before the part holding the message
  // box or any message of the chat.
  let block = hit;
  for (let p = block.parentElement; p && p !== footer && p !== main && !p.contains(composer) && !p.querySelector(SELECTORS.row); p = p.parentElement) block = p;
  return quoteParts(block);
}

/**
 * Author and text of a quoted message, as WhatsApp draws it both in the reply preview and inside
 * a message that replies to another: the text in .quoted-mention, the author on the line above.
 */
function quoteParts(block: HTMLElement): { sender: string; text: string } | null {
  const linesOf = (text: string): string[] =>
    text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  let parts: { sender: string; text: string };
  const mention = block.matches('.quoted-mention') ? block : block.querySelector<HTMLElement>('.quoted-mention');
  if (mention && nodeText(mention)) {
    // The quoted text has its own element; the author is the first line of the rest.
    parts = { sender: mention === block ? '' : (linesOf(nodeText(block, (el) => el === mention))[0] ?? ''), text: nodeText(mention) };
  } else {
    const lines = linesOf(nodeText(block));
    if (lines.length === 0) return null;
    const [first, ...rest] = lines;
    parts = rest.length > 0 ? { sender: first ?? '', text: rest.join('\n') } : { sender: '', text: first ?? '' };
  }
  // A quoted photo, sticker… shows only its kind ("Photo"): name it the way messages are read.
  const media = /^(photo|video|sticker|gif|voice message|audio|document)$/i.exec(parts.text.trim());
  if (media?.[1]) parts.text = media[1].toLowerCase() === 'gif' ? '[GIF]' : `[${media[1].toLowerCase()}]`;
  return parts.text.length > 0 && parts.text.length <= 2000 ? parts : null;
}

/** WhatsApp labels the user's own messages "You" when quoting them. */
const YOU = /^(you|आप)$/i;

/** The message a chat message replies to, when it was sent with Reply. */
function readQuote(row: HTMLElement): Quote | null {
  const box =
    row.querySelector<HTMLElement>('[aria-label*="uoted" i], [data-testid*="quoted" i]') ??
    row.querySelector<HTMLElement>('.quoted-mention')?.closest<HTMLElement>('[role="button"]') ??
    row.querySelector<HTMLElement>('.quoted-mention');
  const parts = box ? quoteParts(box) : null;
  if (!parts) return null;
  const quote: Quote = { fromMe: YOU.test(parts.sender), text: parts.text.slice(0, 600) };
  if (parts.sender && !quote.fromMe) quote.sender = parts.sender.slice(0, 60);
  return quote;
}

// ---------------------------------------------------------------------------------------------
// Unread messages and chats waiting for a reply

const UNREAD_DIVIDER = /^(\d+)\s+(?:unread messages?|अपठित संदेश)$/i;

/**
 * WhatsApp's "N unread messages" divider in the open chat (shown until the chat is left): how many,
 * and the first unread message, when it is rendered.
 */
export function unreadDivider(main: HTMLElement | null = getMain()): { count: number; firstId: string } | null {
  const list = main ? messageList(main) : null;
  if (!main || !list) return null;
  const walker = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const m = UNREAD_DIVIDER.exec((n.nodeValue ?? '').trim());
    const host = n.parentElement?.closest<HTMLElement>(SELECTORS.row);
    if (!m || (host && ROW_ID.test(host.dataset.id ?? ''))) continue; // a message that says it
    const divider = n;
    const first = getRows(main).find((r) => divider.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { count: Number(m[1]), firstId: first?.dataset.id ?? '' };
  }
  return null;
}

/** Scrolls the open chat to its newest message and waits for WhatsApp to render what it loads. */
export async function loadNewest(main: HTMLElement): Promise<void> {
  const scroller = messageScroller(main);
  if (!scroller) return;
  let count = -1;
  for (let i = 0; i < 6; i++) {
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise((r) => setTimeout(r, i === 0 ? 150 : 350));
    const now = getRows(main).length;
    if (now === count && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40) return;
    count = now;
  }
}

export interface WaitingChat {
  name: string;
  unread: number;
  /** Someone @mentioned the user there. */
  mention: boolean;
  muted: boolean;
  el: HTMLElement;
}

/** Chats in the chat list with unread messages, top (newest) first. Only rendered rows count. */
export function waitingChats(): WaitingChat[] {
  const pane = document.querySelector<HTMLElement>('#pane-side');
  if (!pane) return [];
  const out: WaitingChat[] = [];
  const seen = new Set<HTMLElement>();
  for (const badge of pane.querySelectorAll<HTMLElement>('[aria-label*="unread" i], [aria-label*="अपठित"]')) {
    const item = badge.closest<HTMLElement>('[role="listitem"], [role="row"]');
    if (!item || seen.has(item)) continue;
    seen.add(item);
    const name = item.querySelector<HTMLElement>('span[title]')?.getAttribute('title')?.trim() ?? '';
    if (!name) continue;
    out.push({
      name,
      unread: Number.parseInt(badge.textContent ?? '', 10) || 1,
      mention: item.querySelector('[data-icon*="mention" i], [aria-label*="mention" i]') !== null,
      muted: item.querySelector('[data-icon*="mute" i], [aria-label*="muted" i]') !== null,
      el: item,
    });
  }
  return out;
}

/**
 * The chat to answer next: where the user was @mentioned first, then the newest unmuted chat with
 * unread messages. Muted chats only count when they mention the user.
 */
export function nextWaitingChat(current = ''): { next: WaitingChat | null; waiting: number } {
  const chats = waitingChats().filter((c) => c.name !== current && (c.mention || !c.muted));
  return { next: chats.find((c) => c.mention) ?? chats[0] ?? null, waiting: chats.length };
}

/** Opens a chat from the chat list the way a click does. */
export function openChatItem(item: HTMLElement): void {
  const target = item.querySelector<HTMLElement>('[role="gridcell"]') ?? item;
  const opts = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 };
  target.dispatchEvent(new PointerEvent('pointerdown', opts));
  target.dispatchEvent(new MouseEvent('mousedown', opts));
  target.dispatchEvent(new PointerEvent('pointerup', opts));
  target.dispatchEvent(new MouseEvent('mouseup', opts));
  target.dispatchEvent(new MouseEvent('click', opts));
}

/** Cheap fingerprint of the reply preview, to notice when the user picks or cancels a Reply. */
export function replyKey(main: HTMLElement | null = getMain()): string {
  const p = replyPreview(main);
  return p ? `${p.sender}|${p.text}` : '';
}

function comparable(text: string): string {
  return canonical(text.replace(/^\[forwarded\]\s*/i, '').replace(/(?:…|\.\.\.)\s*$/, '')).toLowerCase();
}

/**
 * The message the user is replying to: found in the chat when it is on screen (full text, author,
 * id), otherwise what the preview shows.
 */
export function replyTarget(main: HTMLElement | null = getMain()): ReplyTarget | null {
  const preview = replyPreview(main);
  if (!preview || !main) return null;
  // The preview's first line is usually the author; if it isn't, the whole preview is the text.
  const wants = [comparable(preview.text), comparable(`${preview.sender}\n${preview.text}`)].filter((w) => w.length > 0);
  const messages = readMessages(main, 120);
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as ChatMessage;
    const have = comparable(m.text);
    if (have && wants.some((w) => have.startsWith(w) || (w.length >= 16 && have.includes(w.slice(0, 60))))) {
      const target: ReplyTarget = { id: m.id, fromMe: m.fromMe, text: m.text };
      const sender = m.sender ?? (m.fromMe ? undefined : preview.sender || undefined);
      if (sender) target.sender = sender;
      return target;
    }
  }
  const target: ReplyTarget = { fromMe: /^(you|आप)$/i.test(preview.sender), text: preview.text };
  if (preview.sender && !target.fromMe) target.sender = preview.sender;
  return target;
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

/** When Enter was last pressed (it sends in WhatsApp), so an insert in progress can tell. */
let lastEnterAt = 0;
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Enter' && !e.shiftKey) lastEnterAt = performance.now();
  },
  true,
);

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
  const started = performance.now();
  for (const attempt of attempts) {
    box.focus();
    selectAll(box);
    attempt();
    await frame();
    // Enter pressed straight after inserting sends it before we look: the box is empty because the
    // message went out, and trying again would put the same text back (and risk sending it twice).
    if (lastEnterAt > started && readComposer(box) === '') return true;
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
  const list = messageList(main);
  return list && list.scrollHeight > list.clientHeight + 10 ? list : null;
}

/** The element that scrolls the message list, even when the chat is too short to scroll yet. */
export function messageList(main: HTMLElement): HTMLElement | null {
  let el: HTMLElement | null = getRows(main)[0] ?? null;
  while (el && el !== main) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY)) return el;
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
