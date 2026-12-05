/**
 * "Pick messages": the user clicks the messages a reply should cover (just clicking them while the
 * panel is open, in pick mode, or with Alt+click at any time) and the suggestions answer all of
 * them together. Picked messages get a numbered highlight drawn in a layer of our own, so
 * WhatsApp's page is never changed.
 */
import { LIMITS } from '../shared/constants.ts';
import type { ChatMessage } from '../shared/types.ts';
import { h } from '../ui/dom.ts';
import * as wa from './wa.ts';

/** How a pick happened: in pick mode, with Alt+click, or with a plain click while the panel is open. */
export type PickedBy = 'mode' | 'alt' | 'click';

export interface PickerEvents {
  /** The user picked or unpicked a message (`row`) in the chat. */
  changed(picked: readonly ChatMessage[], by: PickedBy, row: HTMLElement): void;
  /** A click could not pick a message: why, for a toast. */
  refused(reason: string): void;
  /** Whether Alt+click picks right now (extension on, shortcuts on, a chat open). */
  altAllowed(): boolean;
  /** Whether a plain click on a message picks it right now (the panel is open, the setting is on). */
  clickAllowed(): boolean;
}

/**
 * Parts of a message that do something of their own in WhatsApp: a plain click there is left to
 * WhatsApp (links open, photos and voice notes play, the message menu opens, quotes jump).
 */
const OWN_CLICK = `a[href], button, [role="button"], [role="checkbox"], [role="link"], input, textarea, select, img, video, audio, canvas, [contenteditable="true"], ${wa.SELECTORS.quoted}`;

/** A plain click is the second of a double-click when the next one comes this soon (selects a word). */
const DOUBLE_CLICK_MS = 260;

const CSS = `
:host { all: initial; }
.box {
  position: fixed;
  box-sizing: border-box;
  border-radius: 10px;
  pointer-events: none;
}
.pick {
  background: rgba(109, 94, 246, 0.14);
  box-shadow: inset 0 0 0 2px rgba(109, 94, 246, 0.75);
}
.hover {
  box-shadow: inset 0 0 0 2px rgba(109, 94, 246, 0.45);
  background: rgba(109, 94, 246, 0.06);
}
.hover.soft {
  box-shadow: inset 0 0 0 1.5px rgba(109, 94, 246, 0.3);
  background: rgba(109, 94, 246, 0.03);
}
.n {
  position: fixed;
  display: grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  box-sizing: border-box;
  border-radius: 999px;
  background: #6d5ef6;
  color: #fff;
  font: 600 12px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 2px 8px rgba(30, 20, 120, 0.35);
  pointer-events: none;
}
[hidden] { display: none !important; }
`;

export class Picker {
  private readonly host: HTMLElement;
  private readonly layer: HTMLDivElement;
  private readonly hoverBox: HTMLDivElement;
  private readonly events: PickerEvents;
  private picked: ChatMessage[] = [];
  private active = false;
  private shown = true;
  /** Highlights stop here: the top of the reply panel when it is docked over the messages. */
  private floor: number | null = null;
  private raf = 0;
  private hoverRow: HTMLElement | null = null;
  /** A plain click waits a moment, so a double-click that selects a word doesn't pick and unpick. */
  private clickTimer = 0;

  constructor(events: PickerEvents) {
    this.events = events;
    this.host = document.createElement('mwra-picks');
    this.host.style.cssText = 'position:fixed;z-index:899;left:0;top:0;width:0;height:0;';
    const shadow = this.host.attachShadow({ mode: __E2E__ ? 'open' : 'closed' });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
      shadow.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = CSS;
      shadow.appendChild(style);
    }
    this.layer = h('div', { class: 'layer' });
    this.hoverBox = h('div', { class: 'box hover', attrs: { hidden: true } });
    shadow.append(this.layer, this.hoverBox);

    // Capture phase, so a click that picks a message never reaches WhatsApp (no link opens, no menu).
    document.addEventListener('click', (e) => this.onClick(e), true);
    document.addEventListener(
      'dblclick',
      (e) => {
        if (this.active && wa.rowOf(e.target instanceof Element ? e.target : null)) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
    document.addEventListener('pointermove', (e) => this.onHover(e), { capture: true, passive: true });
    document.addEventListener('scroll', () => this.schedule(), { capture: true, passive: true });
    window.addEventListener('resize', () => this.schedule());
  }

  mount(): void {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  /** The picked messages, oldest first (as far as the chat shows). */
  list(): ChatMessage[] {
    return [...this.picked];
  }

  count(): number {
    return this.picked.length;
  }

  isActive(): boolean {
    return this.active;
  }

  /** Pick mode: a plain click on a message picks it. */
  setActive(active: boolean): void {
    this.active = active;
    if (!active) this.setHover(null);
    this.schedule();
  }

  /** Hides the highlights while WhatsApp covers the chat (media viewer, drawers). */
  setShown(shown: boolean): void {
    if (this.shown === shown) return;
    this.shown = shown;
    this.schedule();
  }

  setFloor(y: number | null): void {
    if (this.floor === y) return;
    this.floor = y;
    this.schedule();
  }

  clear(): void {
    this.picked = [];
    this.schedule();
  }

  /** A different chat opened: nothing picked, pick mode off. */
  reset(): void {
    clearTimeout(this.clickTimer);
    this.picked = [];
    this.active = false;
    this.setHover(null);
    this.schedule();
  }

  private onClick(e: MouseEvent): void {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const viaAlt = e.altKey;
    if (!this.active && !viaAlt) {
      this.onPlainClick(e);
      return;
    }
    if (!this.active && !this.events.altAllowed()) return;
    const row = wa.rowOf(e.target instanceof Element ? e.target : null);
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    this.toggle(row, this.active ? 'mode' : 'alt');
  }

  /**
   * Outside pick mode, while the panel is open, clicking a message picks it. The click still
   * reaches WhatsApp, and clicks that mean something else are left alone: beside the bubble, on
   * links, photos and buttons, the end of selecting text, a double-click, or WhatsApp's own
   * "Select messages".
   */
  private onPlainClick(e: MouseEvent): void {
    clearTimeout(this.clickTimer);
    const target = e.target instanceof Element ? e.target : null;
    const row = wa.rowOf(target);
    if (e.detail > 1 || !this.events.clickAllowed()) return;
    if (!row || !target || !this.onBubble(target, row) || this.ownClick(target, row)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim()) return;
    this.clickTimer = window.setTimeout(() => {
      if (row.isConnected && this.events.clickAllowed()) this.toggle(row, 'click');
    }, DOUBLE_CLICK_MS);
  }

  /** On the bubble itself, not the empty chat background beside it (which is part of the row). */
  private onBubble(target: Element, row: HTMLElement): boolean {
    const bubble = target.closest(wa.SELECTORS.bubble);
    if (bubble) return row.contains(bubble);
    return row.querySelector(wa.SELECTORS.bubble) === null; // no bubble marker on this page: the whole row
  }

  private ownClick(target: Element, row: HTMLElement): boolean {
    const own = target.closest(OWN_CLICK);
    // An emoji drawn as an image inside the text is still the text.
    if (own && row.contains(own) && !(own.tagName === 'IMG' && own.closest(wa.SELECTORS.text))) return true;
    const line = row.closest('[role="row"]') ?? row;
    return line.querySelector('[role="checkbox"], input[type="checkbox"]') !== null;
  }

  private toggle(row: HTMLElement, by: PickedBy): void {
    const id = row.dataset.id ?? '';
    const at = this.picked.findIndex((m) => m.id === id);
    if (at >= 0) {
      this.picked.splice(at, 1);
    } else {
      if (this.picked.length >= LIMITS.pickedMessages) {
        this.events.refused(`You can pick up to ${LIMITS.pickedMessages} messages`);
        return;
      }
      const msg = wa.readRow(row);
      if (!msg) {
        this.events.refused('That message has no text to reply to');
        return;
      }
      // Keep chat order: before the first picked message that comes later in the chat.
      const main = wa.getMain();
      const later = main
        ? this.picked.findIndex((p) => {
            const other = wa.findRow(main, p.id);
            return other !== null && (row.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
          })
        : -1;
      if (later >= 0) this.picked.splice(later, 0, msg);
      else this.picked.push(msg);
    }
    this.render();
    this.events.changed(this.list(), by, row);
  }

  private onHover(e: PointerEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    let row: HTMLElement | null = null;
    if (this.active) row = wa.rowOf(target);
    else if (this.events.clickAllowed()) {
      // A light outline shows that clicking the message picks it (not over its links and photos).
      row = wa.rowOf(target);
      if (row && target && (!this.onBubble(target, row) || this.ownClick(target, row))) row = null;
    }
    if (row !== this.hoverRow) this.setHover(row);
  }

  private setHover(row: HTMLElement | null): void {
    this.hoverRow = row;
    this.schedule();
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.render();
    });
  }

  /** Draws the highlights where the picked messages are now (they move as the chat scrolls). */
  render(): void {
    const main = wa.getMain();
    const list = main ? wa.messageList(main) : null;
    const boxes: HTMLElement[] = [];
    this.hoverBox.hidden = true;
    // The outline under the mouse: in pick mode, or while a plain click would pick (panel open).
    const hover = this.hoverRow && (this.active || this.events.clickAllowed()) ? this.hoverRow : null;
    if (main && list && this.shown && (this.picked.length > 0 || this.active || hover)) {
      const area = list.getBoundingClientRect();
      const clip = { top: area.top, left: area.left, right: area.right, width: area.width, bottom: this.floor === null ? area.bottom : Math.min(area.bottom, this.floor - 4) };
      const place = (row: HTMLElement, el: HTMLElement): boolean => {
        const r = row.getBoundingClientRect();
        const top = Math.max(r.top - 2, clip.top);
        const bottom = Math.min(r.bottom + 2, clip.bottom);
        if (bottom - top < 6) return false;
        Object.assign(el.style, { left: `${clip.left + 6}px`, top: `${top}px`, width: `${clip.width - 12}px`, height: `${bottom - top}px` });
        return true;
      };
      const rows = this.picked.length > 0 ? new Map(wa.getRows(main).map((r) => [r.dataset.id ?? '', r])) : new Map<string, HTMLElement>();
      this.picked.forEach((m, i) => {
        const row = rows.get(m.id);
        if (!row) return;
        const box = h('div', { class: 'box pick' });
        if (!place(row, box)) return;
        boxes.push(box);
        // The number goes on the empty side: right of their messages, left of Me's.
        const r = row.getBoundingClientRect();
        const y = Math.min(Math.max(r.top + Math.min(r.height / 2, 18) - 11, clip.top + 2), clip.bottom - 24);
        const n = h('div', { class: 'n', text: String(i + 1) });
        n.style.top = `${y}px`;
        if (m.fromMe) n.style.left = `${clip.left + 14}px`;
        else n.style.left = `${clip.right - 40}px`;
        boxes.push(n);
      });
      if (hover && hover.isConnected && !this.picked.some((m) => m.id === hover.dataset.id)) {
        this.hoverBox.hidden = !place(hover, this.hoverBox);
        this.hoverBox.classList.toggle('soft', !this.active);
      }
    }
    this.layer.replaceChildren(...boxes);
  }
}
