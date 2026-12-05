/**
 * The in-WhatsApp reply panel: a floating button above the composer that expands into three
 * reply cards, a tone picker, a "steer" box and per-chat settings. Rendered in a closed shadow
 * root so WhatsApp's styles and ours never interfere.
 */
import { TONES, toneInfo } from '../shared/constants.ts';
import type { AppError, ChatSummary, Suggestion, SuggestionResult, Tone } from '../shared/types.ts';
import { clear, h, replace } from '../ui/dom.ts';
import { icon, logo, type IconName } from '../ui/icons.ts';

export type PanelAction =
  | 'setup'
  | 'settings'
  | 'learning-settings'
  | 'learn-chat'
  | 'pause-chat'
  | 'resume-chat'
  | 'reload'
  | 'chat-settings'
  | 'catch-up'
  | 'next-chat'
  /** Start picking messages to reply to, finish picking, or forget the picked ones. */
  | 'pick'
  | 'pick-done'
  | 'pick-clear';

/** A message the suggestions answer (picked in Reply AI, or with WhatsApp's Reply). */
export interface PanelTarget {
  fromMe: boolean;
  sender?: string;
  text: string;
}

export interface PanelHandlers {
  generate(force: boolean): void;
  insert(index: number): void;
  copy(index: number): void;
  tone(tone: Tone, remember: boolean): void;
  guide(text: string): void;
  openChanged(open: boolean): void;
  action(action: PanelAction): void;
  saveChat(patch: { relationship: string; tone: Tone | 'default'; notes: string }): void;
  /** The user dragged the panel somewhere (or docked it again with null). */
  moved(pos: FloatPos | null): void;
}

/** Top-left corner of a panel the user dragged away from the message box, in viewport pixels. */
export interface FloatPos {
  x: number;
  y: number;
}

interface DockRect {
  left: number;
  width: number;
  bottom: number;
}

const px = (n: number): string => `${Math.round(n)}px`;
const INTERACTIVE = 'button, input, select, textarea, a, label';

export interface ChatInfo {
  name: string;
  isGroup: boolean;
  excluded: boolean;
  relationship: string;
  tone: Tone | 'default';
  notes: string;
  learning: boolean;
}

const LOADING_STEPS = ['Reading the chat…', 'Matching your style…', 'Writing like you…'];

type StatusKind = 'idle' | 'loading' | 'result' | 'error';

const ERROR_COPY: Record<AppError['code'], { title: string; icon: IconName; tone: 'info' | 'warn' | 'error' }> = {
  NO_KEY: { title: 'Connect Groq to start', icon: 'key', tone: 'info' },
  INVALID_KEY: { title: 'Your Groq key isn’t working', icon: 'key', tone: 'error' },
  RATE_LIMIT: { title: 'Taking a quick breather', icon: 'history', tone: 'warn' },
  NETWORK: { title: 'You seem to be offline', icon: 'globe', tone: 'warn' },
  TIMEOUT: { title: 'Groq is slow right now', icon: 'history', tone: 'warn' },
  MODEL: { title: 'Model unavailable', icon: 'cpu', tone: 'error' },
  BAD_OUTPUT: { title: 'That didn’t come out right', icon: 'alert', tone: 'warn' },
  SERVER: { title: 'Groq hit a snag', icon: 'alert', tone: 'warn' },
  EXCLUDED: { title: 'Paused for this chat', icon: 'pause', tone: 'info' },
  DISABLED: { title: 'Reply AI was updated', icon: 'refresh', tone: 'info' },
  INVALID: { title: 'Can’t do that here', icon: 'info', tone: 'warn' },
  UNKNOWN: { title: 'Something went wrong', icon: 'alert', tone: 'error' },
};

export class Panel {
  readonly host: HTMLElement;
  private readonly shadow: ShadowRoot;
  private readonly root: HTMLDivElement;
  private readonly fab: HTMLButtonElement;
  private readonly fabLabel: HTMLSpanElement;
  private readonly fabBadge: HTMLSpanElement;
  private readonly panel: HTMLElement;
  private readonly status: HTMLDivElement;
  private readonly statusText: HTMLSpanElement;
  private readonly toneBtn: HTMLButtonElement;
  private readonly toneLabel: HTMLSpanElement;
  private readonly toneEmoji: HTMLSpanElement;
  private readonly regenBtn: HTMLButtonElement;
  private readonly moreBtn: HTMLButtonElement;
  private readonly dockBtn: HTMLButtonElement;
  private readonly bar: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly replying: HTMLDivElement;
  private readonly replyingText: HTMLSpanElement;
  private readonly catchHint: HTMLButtonElement;
  private readonly catchBtn: HTMLButtonElement;
  private readonly pickBtn: HTMLButtonElement;
  private readonly stripActions: HTMLSpanElement;
  private replyTarget: PanelTarget | null = null;
  private picked: readonly PanelTarget[] = [];
  private picking = false;
  private clickToPick = true;
  /** The status line from before picking started, put back when picking ends with nothing new. */
  private statusBefore: { text: string; kind: StatusKind; title: string } | null = null;
  private readonly nextBtn: HTMLButtonElement;
  private readonly nextCount: HTMLSpanElement;
  private unread = 0;
  private summaryShown = false;
  private readonly steer: HTMLFormElement;
  private readonly steerInput: HTMLInputElement;
  private readonly toneMenu: HTMLDivElement;
  private readonly moreMenu: HTMLDivElement;
  private readonly sheet: HTMLFormElement;
  private readonly toast: HTMLDivElement;
  private readonly live: HTMLDivElement;

  private open = false;
  private tone: Tone = 'auto';
  private chat: ChatInfo | null = null;
  private suggestions: Suggestion[] = [];
  private timers: number[] = [];
  private toastTimer = 0;
  private countdownTimer = 0;
  private setupNeeded = false;
  private docked: DockRect | null = null;
  private floatPos: FloatPos | null = null;
  private drag: { id: number; px: number; py: number; offX: number; offY: number; moved: boolean } | null = null;

  private readonly handlers: PanelHandlers;

  constructor(handlers: PanelHandlers, css: string) {
    this.handlers = handlers;
    this.host = document.createElement('mwra-root');
    // CSSOM (not a style attribute or <style> tag) so WhatsApp's Content-Security-Policy never blocks it.
    this.host.style.cssText = 'position:fixed;z-index:900;left:0;bottom:0;width:0;height:0;display:none;';
    this.shadow = this.host.attachShadow({ mode: __E2E__ ? 'open' : 'closed' });
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      this.shadow.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = css;
      this.shadow.appendChild(style);
    }

    this.live = h('div', { class: 'sr-only', attrs: { 'aria-live': 'polite', role: 'status' } });

    // FAB
    this.fabLabel = h('span', { class: 'fab-label', text: 'Replies' });
    this.fabBadge = h('span', { class: 'badge', text: '3 ready' });
    this.fab = h(
      'button',
      {
        class: 'fab',
        attrs: { type: 'button', 'aria-label': 'Suggest replies (Alt+R)' },
        on: { click: () => this.handleFab() },
      },
      h('span', { class: 'fab-mark' }, icon('sparkles', 15, 2.2)),
      this.fabLabel,
      this.fabBadge,
      h('span', { class: 'dot' }),
      h('span', { class: 'tip' }, 'Suggest replies ', h('kbd', { text: 'Alt' }), ' ', h('kbd', { text: 'R' })),
    );

    // Header
    this.statusText = h('span', { class: 'text', text: '' });
    this.status = h('div', { class: 'status' }, this.statusText);
    this.toneEmoji = h('span', { class: 'tone-emoji', text: '✨' });
    this.toneLabel = h('span', { class: 'tone-label', text: 'Auto' });
    this.toneBtn = h(
      'button',
      {
        class: 'tone-btn',
        attrs: { type: 'button', 'aria-haspopup': 'menu', 'aria-label': 'Tone' },
        on: { click: (e) => this.toggleMenu(this.toneMenu, e.currentTarget as HTMLElement) },
      },
      this.toneEmoji,
      this.toneLabel,
      icon('chevronDown', 14),
    );
    this.regenBtn = this.iconButton('refresh', 'New suggestions (Alt+R)', () => this.handlers.generate(true));
    this.moreBtn = this.iconButton('more', 'More options', (e) => this.toggleMenu(this.moreMenu, e.currentTarget as HTMLElement));
    const closeBtn = this.iconButton('x', 'Close (Esc)', () => this.setOpen(false));
    this.dockBtn = this.iconButton('dock', 'Put back above the message box', () => this.dock());
    this.dockBtn.hidden = true;
    this.catchBtn = this.iconButton('listChecks', 'Catch me up: what’s going on and what’s asked of you (Alt+C)', () => this.handlers.action('catch-up'));
    this.pickBtn = this.iconButton('pointer', this.pickTitle(), () => this.handlers.action(this.picking ? 'pick-done' : 'pick'));
    this.pickBtn.classList.add('pick-btn');
    this.pickBtn.setAttribute('aria-pressed', 'false');
    this.nextCount = h('span', { class: 'next-count', text: '' });
    this.nextBtn = h(
      'button',
      { class: 'next-btn', attrs: { type: 'button', 'aria-label': 'Next chat waiting for a reply (Alt+N)' }, on: { click: () => this.handlers.action('next-chat') } },
      h('span', { class: 'next-label', text: 'Next' }),
      this.nextCount,
      icon('chevronRight', 14, 2.4),
    );
    this.nextBtn.hidden = true;

    this.bar = h(
      'div',
      { class: 'bar', attrs: { title: 'Drag to move · double-click to put back' } },
      h('div', { class: 'brand' }, logo(20), h('span', { class: 'name', text: 'Reply AI' })),
      h('span', { class: 'sep' }),
      this.status,
      h('div', { class: 'actions' }, this.nextBtn, this.toneBtn, this.regenBtn, this.pickBtn, this.catchBtn, this.moreBtn, this.dockBtn, closeBtn),
    );
    this.bar.addEventListener('pointerdown', (e) => this.dragStart(e));
    this.bar.addEventListener('pointermove', (e) => this.dragMove(e));
    this.bar.addEventListener('pointerup', (e) => this.dragEnd(e));
    this.bar.addEventListener('pointercancel', (e) => this.dragEnd(e));
    this.bar.addEventListener('dblclick', (e) => {
      if (this.floatPos && !(e.target instanceof Element && e.target.closest(INTERACTIVE))) this.dock();
    });

    this.body = h('div', { class: 'body' });

    // What the suggestions answer: the messages picked (or being picked), or the one picked with
    // WhatsApp's Reply.
    this.replyingText = h('span', { class: 'replying-text' });
    this.stripActions = h('span', { class: 'strip-actions' });
    this.replying = h('div', { class: 'replying', attrs: { hidden: true } }, icon('reply', 14), this.replyingText, this.stripActions);

    // A busy chat with many unread messages: offer a summary before replying.
    this.catchHint = h(
      'button',
      { class: 'catch-hint', attrs: { type: 'button', hidden: true }, on: { click: () => this.handlers.action('catch-up') } },
      icon('listChecks', 14),
      h('span', { class: 'catch-text', text: '' }),
      h('span', { class: 'catch-cta', text: 'Catch me up' }),
    );

    // Steer
    this.steerInput = h('input', {
      type: 'text',
      maxLength: 300,
      placeholder: 'Tell it what to say… e.g. “say yes but after 7”',
      attrs: { 'aria-label': 'Tell Reply AI what the reply should say', autocomplete: 'off', spellcheck: 'true' },
      on: { input: () => this.syncSteer() },
    });
    const clearGuide = h(
      'button',
      {
        class: 'icon-btn clear-guide',
        attrs: { type: 'button', 'aria-label': 'Clear' },
        on: {
          click: () => {
            this.steerInput.value = '';
            this.syncSteer();
            this.steerInput.focus();
          },
        },
      },
      icon('x', 14),
    );
    this.steer = h(
      'form',
      {
        class: 'steer',
        on: {
          submit: (e) => {
            e.preventDefault();
            const text = this.steerInput.value.trim();
            if (text) this.handlers.guide(text);
            else this.handlers.generate(true);
          },
        },
      },
      icon('pencil', 15),
      this.steerInput,
      clearGuide,
      h('button', { class: 'go', attrs: { type: 'submit', 'aria-label': 'Write replies with this instruction' } }, icon('arrowRight', 15, 2.4)),
    );

    this.sheet = h('form', { class: 'sheet', attrs: { hidden: true } });

    this.panel = h('section', { class: 'panel', attrs: { role: 'dialog', 'aria-label': 'Reply suggestions' } }, this.bar, this.replying, this.catchHint, this.body, this.sheet, this.steer);

    this.toneMenu = h('div', { class: 'menu', attrs: { role: 'menu', hidden: true } });
    this.moreMenu = h('div', { class: 'menu', attrs: { role: 'menu', hidden: true } });
    this.toast = h('div', { class: 'toast', attrs: { hidden: true, role: 'status' } });

    this.root = h('div', { class: 'root', dataset: { open: 'false', theme: 'light', float: 'false' } }, this.panel, this.fab, this.toneMenu, this.moreMenu, this.toast, this.live);
    this.root.addEventListener('keydown', (e) => this.onKey(e));
    this.shadow.appendChild(this.root);

    // Close menus on outside clicks.
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!e.composedPath().includes(this.host)) this.closeMenus();
      },
      true,
    );
    this.renderToneMenu();
    this.showIdle();
  }

  private iconButton(name: IconName, label: string, onClick: (e: MouseEvent) => void): HTMLButtonElement {
    return h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': label, title: label }, on: { click: onClick } }, icon(name, 16));
  }

  mount(): void {
    if (!this.host.isConnected) document.documentElement.appendChild(this.host);
  }

  destroy(): void {
    this.host.remove();
  }

  /** Positions the panel just above WhatsApp's composer; null hides it. */
  place(rect: DockRect | null): void {
    this.docked = rect;
    this.layout();
  }

  /** Restores where the user last dragged the panel (null: above the message box). */
  setFloat(pos: FloatPos | null): void {
    this.floatPos = pos;
    this.layout();
  }

  /** Puts a dragged panel back above the message box. */
  dock(): void {
    if (!this.floatPos) return;
    this.floatPos = null;
    this.layout();
    this.handlers.moved(null);
    if (this.open) this.regenBtn.focus();
  }

  /**
   * How many pixels above the message box the panel covers, so the chat can keep its newest
   * messages visible above it (0 when hidden or dragged elsewhere).
   */
  /** Top edge of the open panel while it is docked over the messages, else null. */
  dockedTop(): number | null {
    if (!this.docked || this.floatPos || !this.open || this.host.style.display === 'none') return null;
    const r = this.panel.getBoundingClientRect();
    return r.height > 0 ? r.top : null;
  }

  coverage(): number {
    if (!this.docked || this.host.style.display === 'none') return 0;
    if (!this.open) return 48; // the floating button
    return this.floatPos ? 0 : this.panel.offsetHeight + 16;
  }

  private floatWidth(): number {
    return Math.round(Math.max(300, Math.min(660, this.docked?.width ?? 660, window.innerWidth - 16)));
  }

  private clamp(pos: FloatPos, width: number): FloatPos {
    return {
      x: Math.min(Math.max(8, pos.x), Math.max(8, window.innerWidth - width - 8)),
      y: Math.min(Math.max(8, pos.y), Math.max(8, window.innerHeight - 160)),
    };
  }

  private layout(): void {
    const s = this.host.style;
    const rect = this.docked;
    this.dockBtn.hidden = this.floatPos === null;
    if (!rect) {
      s.display = 'none';
      return;
    }
    s.display = 'block';
    const floating = this.floatPos !== null && this.open;
    this.root.dataset.float = String(floating);
    if (floating && this.floatPos) {
      const width = this.floatWidth();
      const pos = this.clamp(this.floatPos, width);
      s.left = px(pos.x);
      s.top = px(pos.y);
      s.bottom = 'auto';
      s.width = px(width);
      this.panel.style.maxHeight = px(Math.max(200, Math.min(430, window.innerHeight - pos.y - 12)));
    } else {
      s.top = 'auto';
      s.left = px(rect.left);
      s.width = px(rect.width);
      s.bottom = px(rect.bottom);
      this.panel.style.maxHeight = '';
    }
  }

  // ------------------------------------------------------------------ dragging

  private dragStart(e: PointerEvent): void {
    if (e.button !== 0 || !this.open) return;
    if (e.target instanceof Element && e.target.closest(INTERACTIVE)) return;
    const r = this.panel.getBoundingClientRect();
    this.drag = { id: e.pointerId, px: e.clientX, py: e.clientY, offX: e.clientX - r.left, offY: e.clientY - r.top, moved: false };
    this.bar.setPointerCapture(e.pointerId);
  }

  private dragMove(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.px, e.clientY - d.py) < 4) return;
      d.moved = true;
      this.root.dataset.dragging = 'true';
      this.closeMenus();
      // Leaving the dock can make the panel narrower: keep the grab point inside the bar.
      d.offX = Math.min(d.offX, this.floatWidth() - 80);
    }
    e.preventDefault();
    this.floatPos = this.clamp({ x: e.clientX - d.offX, y: e.clientY - d.offY }, this.floatWidth());
    this.layout();
  }

  private dragEnd(e: PointerEvent): void {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (this.bar.hasPointerCapture(e.pointerId)) this.bar.releasePointerCapture(e.pointerId);
    delete this.root.dataset.dragging;
    if (d.moved && this.floatPos) this.handlers.moved({ x: Math.round(this.floatPos.x), y: Math.round(this.floatPos.y) });
  }

  setTheme(dark: boolean): void {
    this.root.dataset.theme = dark ? 'dark' : 'light';
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(open: boolean, focus = false): void {
    if (this.open === open) return;
    this.open = open;
    this.root.dataset.open = String(open);
    this.closeMenus();
    this.layout();
    if (open) {
      this.setBadge(null);
      if (focus) requestAnimationFrame(() => (this.body.querySelector<HTMLElement>('.card-main') ?? this.regenBtn).focus());
    }
    this.handlers.openChanged(open);
  }

  containsFocus(): boolean {
    return this.shadow.activeElement !== null;
  }

  setBadge(kind: 'new' | 'ready' | null): void {
    if (kind === null) delete this.fab.dataset.badge;
    else this.fab.dataset.badge = kind;
  }

  setSetupNeeded(needed: boolean): void {
    this.setupNeeded = needed;
    this.fab.dataset.state = needed ? 'setup' : '';
    this.fabLabel.textContent = needed ? 'Set up Reply AI' : 'Replies';
  }

  getGuidance(): string {
    return this.steerInput.value.trim();
  }

  hasResults(): boolean {
    return this.suggestions.length > 0;
  }

  setTone(tone: Tone): void {
    this.tone = tone;
    const info = toneInfo(tone);
    this.toneEmoji.textContent = info.emoji;
    this.toneLabel.textContent = info.label;
    this.renderToneMenu();
  }

  /** The message picked with WhatsApp's Reply, if any: the suggestions answer it. */
  setReplyTarget(target: PanelTarget | null): void {
    this.replyTarget = target;
    this.renderStrip();
  }

  /**
   * The messages the suggestions answer together (picked in Reply AI, with WhatsApp's Reply one
   * merged in), and whether the user is picking them right now.
   */
  setPicked(picked: readonly PanelTarget[], picking: boolean): void {
    if (picking && !this.picking) {
      this.statusBefore = { text: this.statusText.textContent ?? '', kind: (this.status.dataset.kind as StatusKind | undefined) ?? 'idle', title: this.status.title };
      this.setStatus('Picking messages', 'idle');
    } else if (!picking && this.picking && this.statusBefore && this.statusText.textContent === 'Picking messages') {
      this.setStatus(this.statusBefore.text, this.statusBefore.kind, this.statusBefore.title);
    }
    if (!picking) this.statusBefore = null;
    this.picked = picked;
    this.picking = picking;
    this.root.dataset.picking = String(picking);
    this.pickBtn.setAttribute('aria-pressed', String(picking));
    this.pickBtn.title = picking ? 'Done picking' : this.pickTitle();
    this.renderStrip();
  }

  /** Whether a plain click on a message picks it while the panel is open (Settings → Replies). */
  setClickToPick(on: boolean): void {
    this.clickToPick = on;
    if (!this.picking) this.pickBtn.title = this.pickTitle();
  }

  private pickTitle(): string {
    return this.clickToPick ? 'Pick messages to reply to: just click them in the chat while this panel is open' : 'Pick the messages to reply to (or Alt+click them)';
  }

  isPicking(): boolean {
    return this.picking;
  }

  private stripButton(label: string, action: PanelAction, primary = false): HTMLButtonElement {
    return h('button', { class: `strip-btn${primary ? ' primary' : ''}`, attrs: { type: 'button' }, on: { click: () => this.handlers.action(action) } }, label);
  }

  private renderStrip(): void {
    const short = (t: string, max: number): string => {
      const s = t.replace(/\s+/g, ' ').trim();
      return s.length > max ? `${s.slice(0, max - 1)}…` : s;
    };
    const who = (t: PanelTarget): string => (t.fromMe ? 'you' : (t.sender ?? '').trim() || 'them');
    const iconEl = this.replying.querySelector('.icon');
    const setIcon = (name: IconName): void => {
      const next = icon(name, 14);
      if (iconEl) iconEl.replaceWith(next);
    };
    this.replying.dataset.kind = this.picking ? 'picking' : this.picked.length > 0 ? 'picked' : 'reply';
    if (this.picking) {
      const n = this.picked.length;
      setIcon('pointer');
      this.replying.hidden = false;
      this.replyingText.replaceChildren(h('b', { text: 'Click the messages to reply to' }), ` · ${n === 0 ? 'none picked yet' : `${n} picked`}`);
      this.replying.title = 'Click messages in the chat to pick or unpick them. Alt+click works any time.';
      this.stripActions.replaceChildren(...(n > 0 ? [this.stripButton('Clear', 'pick-clear')] : []), this.stripButton(n > 0 ? 'Done' : 'Cancel', 'pick-done', n > 0));
      return;
    }
    if (this.picked.length > 0) {
      const n = this.picked.length;
      const people = [...new Set(this.picked.map(who))];
      const from = people.length <= 3 ? people.join(', ') : `${people.slice(0, 3).join(', ')} +${people.length - 3}`;
      setIcon('reply');
      this.replying.hidden = false;
      this.replyingText.replaceChildren(
        h('b', { text: n === 1 ? `Replying to ${who(this.picked[0] as PanelTarget)}` : `Replying to ${n} messages` }),
        n === 1 ? ` · ${short((this.picked[0] as PanelTarget).text, 140)}` : ` · from ${from}`,
      );
      this.replying.title = `Suggestions answer ${n === 1 ? 'this message' : 'these messages together'}:\n${this.picked.map((t, i) => `${i + 1}. ${who(t)}: ${short(t.text, 160)}`).join('\n')}`;
      this.stripActions.replaceChildren(this.stripButton('Edit', 'pick'), this.stripButton('Clear', 'pick-clear'));
      return;
    }
    this.stripActions.replaceChildren();
    setIcon('reply');
    const target = this.replyTarget;
    this.replying.hidden = target === null;
    if (!target) {
      this.replyingText.textContent = '';
      return;
    }
    const name = target.fromMe ? 'your message' : (target.sender ?? '').trim() || 'their message';
    this.replyingText.replaceChildren(h('b', { text: `Replying to ${name}` }), ` · ${short(target.text, 140)}`);
    this.replying.title = `Suggestions answer this message:\n${target.text.slice(0, 600)}`;
  }

  /** How many unread messages the open chat had (WhatsApp's divider): many → offer "Catch me up". */
  setUnread(count: number): void {
    this.unread = count;
    this.syncCatchHint();
  }

  private syncCatchHint(): void {
    const show = this.unread >= 8 && !this.summaryShown;
    this.catchHint.hidden = !show;
    if (show) (this.catchHint.querySelector('.catch-text') as HTMLElement).textContent = `${this.unread} unread messages`;
  }

  /** Chats in the list waiting for a reply, and the one "Next" opens. */
  setWaiting(count: number, nextName: string): void {
    this.nextBtn.hidden = count === 0;
    this.nextCount.textContent = count > 0 ? String(count) : '';
    const label = count > 0 ? `Next chat waiting for a reply: ${nextName} (Alt+N) · ${count} waiting` : 'No chats waiting';
    this.nextBtn.title = label;
    this.nextBtn.setAttribute('aria-label', label);
  }

  showSummaryLoading(count: number): void {
    this.clearTimers();
    this.summaryShown = true;
    this.syncCatchHint();
    this.regenBtn.dataset.spin = 'true';
    this.setStatus(count > 0 ? `Reading ${count} messages…` : 'Reading the chat…', 'loading');
    this.timers.push(window.setTimeout(() => this.setStatus('Finding what’s asked of you…', 'loading'), 1400));
    replace(
      this.body,
      h('div', { class: 'summary', attrs: { 'aria-busy': 'true' } }, h('div', { class: 'sk w90' }), h('div', { class: 'sk w70' }), h('div', { class: 'sk w50' }), h('div', { class: 'sk w70' })),
    );
    this.announce('Catching you up on this chat');
  }

  private leaveSummary(): void {
    this.summaryShown = false;
    this.syncCatchHint();
  }

  /** "Catch me up": what is going on, what is asked of Me (each with a Reply button), plans and dates. */
  showSummary(summary: ChatSummary): void {
    this.clearTimers();
    this.summaryShown = true;
    this.syncCatchHint();
    this.suggestions = [];
    this.regenBtn.dataset.spin = 'false';
    this.setStatus(`Caught up on ${summary.messages} messages`, 'result', `Caught up on ${summary.messages} messages · ${summary.model}`);
    const section = (title: string, iconName: IconName, body: HTMLElement): HTMLElement =>
      h('section', { class: 'sum-sec' }, h('h4', {}, icon(iconName, 14), title), body);
    const list = (items: readonly string[]): HTMLElement => h('ul', {}, items.map((t) => h('li', { text: t })));
    const asks = h(
      'ul',
      { class: 'asks' },
      summary.forYou.map((t) =>
        h(
          'li',
          {},
          h('span', { class: 'ask-text', text: t }),
          h(
            'button',
            {
              class: 'btn ghost small',
              attrs: { type: 'button', 'aria-label': `Write a reply to: ${t}` },
              on: {
                click: () => {
                  this.steerInput.value = `Answer this: ${t}`;
                  this.syncSteer();
                  this.handlers.guide(this.steerInput.value);
                },
              },
            },
            icon('reply', 13),
            'Reply',
          ),
        ),
      ),
    );
    replace(
      this.body,
      h(
        'div',
        { class: 'summary' },
        summary.forYou.length > 0 ? section('Asked of you', 'user', asks) : section('Asked of you', 'user', h('p', { class: 'none', text: 'Nothing aimed at you.' })),
        summary.gist.length > 0 ? section('What’s going on', 'message', list(summary.gist)) : null,
        summary.todo.length > 0 ? section('Plans, dates & to-dos', 'history', list(summary.todo)) : null,
        h(
          'div',
          { class: 'sum-actions' },
          h('button', { class: 'btn primary', attrs: { type: 'button' }, on: { click: () => this.handlers.generate(false) } }, icon('sparkles', 14), 'Suggest replies'),
          h('span', { class: 'sum-note', text: 'Replies in this chat now use this summary too.' }),
        ),
      ),
    );
    this.announce(`Caught up. ${summary.forYou.length} things asked of you.`);
  }

  setChat(info: ChatInfo | null): void {
    this.chat = info;
    this.replyTarget = null;
    this.setPicked([], false);
    this.unread = 0;
    this.summaryShown = false;
    this.syncCatchHint();
    this.suggestions = [];
    this.steerInput.value = '';
    this.syncSteer();
    this.closeSheet();
    this.renderMoreMenu();
    this.showIdle();
  }

  // ------------------------------------------------------------------ body states

  private clearTimers(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    clearInterval(this.countdownTimer);
  }

  private setStatus(text: string, kind: StatusKind = 'idle', title = ''): void {
    this.statusText.textContent = text;
    this.status.dataset.kind = kind;
    this.status.title = title || text;
  }

  showIdle(): void {
    this.clearTimers();
    this.leaveSummary();
    this.suggestions = [];
    this.regenBtn.dataset.spin = 'false';
    this.setStatus(this.chat?.name ? `Chatting with ${this.chat.name}` : 'Ready when you are');
    replace(
      this.body,
      this.notice('sparkles', 'Replies that sound like you', 'Press Alt+R or the refresh button to get 3 suggestions.', 'info', [
        h('button', { class: 'btn primary', attrs: { type: 'button' }, on: { click: () => this.handlers.generate(false) } }, icon('sparkles', 14), 'Suggest'),
      ]),
    );
  }

  showLoading(): void {
    this.clearTimers();
    this.leaveSummary();
    this.suggestions = [];
    this.regenBtn.dataset.spin = 'true';
    LOADING_STEPS.forEach((step, i) => {
      this.timers.push(window.setTimeout(() => this.setStatus(step, 'loading'), i * 750));
    });
    const skeleton = (): HTMLElement =>
      h(
        'div',
        { class: 'card skeleton' },
        h('div', { class: 'sk label-sk' }),
        h('div', { class: 'sk w90' }),
        h('div', { class: 'sk w70' }),
        h('div', { class: 'sk w50' }),
      );
    replace(this.body, h('div', { class: 'cards', attrs: { 'aria-busy': 'true' } }, skeleton(), skeleton(), skeleton()));
    this.announce('Writing reply suggestions');
  }

  showResult(result: SuggestionResult): void {
    this.clearTimers();
    this.leaveSummary();
    this.regenBtn.dataset.spin = 'false';
    this.suggestions = result.suggestions;
    const meta = result.cached ? 'from a moment ago' : `${(result.latencyMs / 1000).toFixed(1)}s · ${result.model}`;
    this.setStatus(result.understanding || 'Here’s what you could say', 'result', `${result.understanding}\n${meta}`);
    const cards = result.suggestions.map((s, i) =>
      h(
        'div',
        { class: 'card' },
        h(
          'button',
          {
            class: 'card-main',
            attrs: { type: 'button', 'aria-label': `Insert reply ${i + 1}: ${s.text}` },
            on: { click: () => this.handlers.insert(i) },
          },
          h('span', { class: 'label', text: s.label }),
          h('span', { class: 'reply', text: s.text }),
          h(
            'span',
            { class: 'foot' },
            h('kbd', { text: `Alt ${i + 1}` }),
            h('span', { class: 'cta' }, icon('arrowRight', 13, 2.4), 'Insert'),
          ),
        ),
        h(
          'button',
          {
            class: 'copy',
            attrs: { type: 'button', 'aria-label': 'Copy', title: 'Copy' },
            on: {
              click: (e) => {
                e.stopPropagation();
                this.handlers.copy(i);
              },
            },
          },
          icon('copy', 14),
        ),
      ),
    );
    replace(this.body, h('div', { class: 'cards', attrs: { role: 'list' } }, cards));
    this.announce(`${result.suggestions.length} suggestions ready. Alt 1 to ${result.suggestions.length} inserts one.`);
    if (!this.open) this.setBadge('ready');
  }

  markInserted(index: number): void {
    const card = this.body.querySelectorAll<HTMLElement>('.card')[index];
    if (!card) return;
    card.dataset.done = 'true';
    const cta = card.querySelector('.cta');
    if (cta) replace(cta, icon('check', 13, 2.6), 'Inserted');
  }

  showError(error: AppError): void {
    this.clearTimers();
    this.leaveSummary();
    this.regenBtn.dataset.spin = 'false';
    this.suggestions = [];
    const copy = ERROR_COPY[error.code] ?? ERROR_COPY.UNKNOWN;
    this.setStatus(copy.title, 'error');
    const actions: HTMLElement[] = [];
    const btn = (label: string, iconName: IconName, primary: boolean, fn: () => void): HTMLButtonElement =>
      h('button', { class: `btn ${primary ? 'primary' : 'ghost'}`, attrs: { type: 'button' }, on: { click: fn } }, icon(iconName, 14), label);

    let text = error.message;
    switch (error.code) {
      case 'NO_KEY':
        text = 'It’s free and takes about a minute. Your key stays on this device.';
        actions.push(btn('Set up now', 'arrowRight', true, () => this.handlers.action('setup')));
        break;
      case 'INVALID_KEY':
      case 'MODEL':
        actions.push(btn('Open settings', 'settings', true, () => this.handlers.action('settings')));
        break;
      case 'EXCLUDED':
        text = 'Reply AI won’t read or suggest anything in this chat.';
        actions.push(btn('Resume', 'play', true, () => this.handlers.action('resume-chat')));
        break;
      case 'DISABLED':
        actions.push(btn('Refresh page', 'refresh', true, () => this.handlers.action('reload')));
        break;
      case 'RATE_LIMIT': {
        const retry = btn('Retry now', 'refresh', false, () => this.handlers.generate(true));
        actions.push(retry);
        const total = Math.max(1, Math.ceil(error.retryAfter ?? 20));
        if (total <= 120) {
          let left = total;
          retry.disabled = true;
          const textEl = h('span', { text: '' });
          const update = (): void => {
            textEl.textContent = `${error.message} Retrying in ${left}s…`;
          };
          update();
          this.countdownTimer = window.setInterval(() => {
            left -= 1;
            if (left <= 0) {
              clearInterval(this.countdownTimer);
              retry.disabled = false;
              if (this.open) this.handlers.generate(true);
              return;
            }
            update();
          }, 1000);
          replace(this.body, this.notice(copy.icon, copy.title, textEl, copy.tone, actions));
          return;
        }
        text = `${error.message} Try again in about ${Math.ceil(total / 60)} min.`;
        break;
      }
      default:
        actions.push(btn('Try again', 'refresh', true, () => this.handlers.generate(true)));
    }
    replace(this.body, this.notice(copy.icon, copy.title, text, copy.tone, actions));
    this.announce(`${copy.title}. ${text}`);
  }

  private notice(iconName: IconName, title: string, text: string | Node, tone: 'info' | 'warn' | 'error', actions: HTMLElement[]): HTMLElement {
    return h(
      'div',
      { class: 'notice', dataset: { tone } },
      h('div', { class: 'n-icon' }, icon(iconName, 20)),
      h('div', { class: 'n-body' }, h('div', { class: 'n-title', text: title }), h('div', { class: 'n-text' }, text)),
      actions,
    );
  }

  // ------------------------------------------------------------------ toast

  showToast(text: string, action?: { label: string; run: () => void }, ms = 3200): void {
    clearTimeout(this.toastTimer);
    replace(
      this.toast,
      icon('check', 15, 2.6),
      h('span', { text }),
      action
        ? h(
            'button',
            {
              attrs: { type: 'button' },
              on: {
                click: () => {
                  this.toast.hidden = true;
                  action.run();
                },
              },
            },
            action.label,
          )
        : null,
    );
    const s = this.toast.style;
    if (this.root.dataset.float === 'true') {
      // Above a dragged panel, or below it when it sits at the top of the screen.
      const roomAbove = this.host.getBoundingClientRect().top > 60;
      s.top = roomAbove ? 'auto' : px(this.panel.offsetHeight + 10);
      s.bottom = roomAbove ? '10px' : 'auto';
    } else {
      s.top = 'auto';
      s.bottom = px(this.open ? this.panel.offsetHeight + 10 : 46);
    }
    this.toast.hidden = false;
    this.toastTimer = window.setTimeout(() => (this.toast.hidden = true), ms);
    this.announce(text);
  }

  private announce(text: string): void {
    this.live.textContent = '';
    requestAnimationFrame(() => (this.live.textContent = text));
  }

  // ------------------------------------------------------------------ menus

  private renderToneMenu(): void {
    const items = TONES.map((t) =>
      h(
        'button',
        {
          class: 'menu-item',
          attrs: { type: 'button', role: 'menuitemradio', 'aria-checked': String(t.id === this.tone) },
          on: {
            click: () => {
              const remember = this.toneMenu.querySelector<HTMLInputElement>('input[name="remember"]')?.checked ?? false;
              this.closeMenus();
              this.handlers.tone(t.id, remember);
            },
          },
        },
        h('span', { class: 'emoji', text: t.emoji }),
        h('span', { class: 'mi-body' }, t.label, h('span', { class: 'mi-hint', text: t.hint })),
        h('span', { class: 'tick' }, icon('check', 15, 2.6)),
      ),
    );
    const remembered = this.chat?.tone !== undefined && this.chat.tone !== 'default';
    const foot = this.chat
      ? h(
          'label',
          { class: 'menu-foot' },
          h('input', { type: 'checkbox', name: 'remember', checked: remembered }),
          `Always use for ${this.chat.isGroup ? 'this group' : this.chat.name || 'this chat'}`,
        )
      : null;
    replace(this.toneMenu, items, foot ? [h('div', { class: 'menu-sep' }), foot] : null);
  }

  private renderMoreMenu(): void {
    const item = (iconName: IconName, label: string, hint: string, fn: () => void): HTMLButtonElement =>
      h(
        'button',
        {
          class: 'menu-item',
          attrs: { type: 'button', role: 'menuitem' },
          on: {
            click: () => {
              this.closeMenus();
              fn();
            },
          },
        },
        icon(iconName, 16),
        h('span', { class: 'mi-body' }, label, hint ? h('span', { class: 'mi-hint', text: hint }) : null),
      );
    const chat = this.chat;
    const items: (HTMLElement | null)[] = [
      chat?.learning
        ? item('bulb', 'Learn from this chat', 'Scan older messages to learn your style', () => this.handlers.action('learn-chat'))
        : item('bulb', 'Turn on style learning', 'Let Reply AI learn how you text', () => this.handlers.action('learning-settings')),
      chat ? item('user', chat.isGroup ? 'About this group…' : `About ${chat.name || 'this chat'}…`, 'Relationship, tone and notes', () => this.openSheet()) : null,
      chat
        ? chat.excluded
          ? item('play', 'Resume for this chat', '', () => this.handlers.action('resume-chat'))
          : item('pause', 'Pause for this chat', 'Never read or suggest here', () => this.handlers.action('pause-chat'))
        : null,
      h('div', { class: 'menu-sep' }),
      item('settings', 'Settings', '', () => this.handlers.action('settings')),
    ];
    replace(this.moreMenu, items);
  }

  private toggleMenu(menu: HTMLDivElement, anchor: HTMLElement): void {
    const wasHidden = menu.hidden;
    this.closeMenus();
    if (!wasHidden) return;
    if (menu === this.moreMenu) this.renderMoreMenu();
    menu.hidden = false;
    const rootRect = this.root.getBoundingClientRect();
    const a = anchor.getBoundingClientRect();
    const below = window.innerHeight - a.bottom;
    menu.style.right = px(Math.max(8, rootRect.right - a.right));
    if (a.top < 220 && below > a.top) {
      // A panel dragged to the top of the screen: open the menu downwards.
      menu.style.top = px(a.bottom - rootRect.top + 6);
      menu.style.bottom = 'auto';
      menu.style.maxHeight = px(Math.max(160, Math.min(360, below - 16)));
    } else {
      menu.style.top = 'auto';
      menu.style.bottom = px(rootRect.bottom - a.top + 6);
      menu.style.maxHeight = px(Math.max(160, Math.min(360, a.top - 16)));
    }
    menu.querySelector<HTMLElement>('[aria-checked="true"], .menu-item')?.focus();
  }

  private closeMenus(): void {
    this.toneMenu.hidden = true;
    this.moreMenu.hidden = true;
  }

  // ------------------------------------------------------------------ per-chat sheet

  private openSheet(): void {
    const chat = this.chat;
    if (!chat) return;
    const rel = h('input', { type: 'text', maxLength: 80, value: chat.relationship, placeholder: 'e.g. best friend, boss, mom' });
    const toneSel = h(
      'select',
      null,
      h('option', { value: 'default', text: 'Use my default' }),
      TONES.map((t) => h('option', { value: t.id, text: `${t.emoji} ${t.label}` })),
    );
    toneSel.value = chat.tone;
    const notes = h('textarea', {
      maxLength: 400,
      value: chat.notes,
      placeholder: 'e.g. we talk in Hindi; keep it respectful; inside joke about “chai”',
    });
    replace(
      this.sheet,
      h('h3', { text: chat.isGroup ? `About ${chat.name || 'this group'}` : `About ${chat.name || 'this chat'}` }),
      h('p', { class: 'hint', text: 'Helps Reply AI pitch replies right. Saved only on this device.' }),
      h(
        'div',
        { class: 'grid2' },
        h('label', { class: 'field' }, chat.isGroup ? 'What is this group?' : 'Who are they to you?', rel),
        h('label', { class: 'field' }, 'Tone for this chat', toneSel),
      ),
      h('label', { class: 'field' }, 'Anything to keep in mind?', notes),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn ghost', attrs: { type: 'button' }, on: { click: () => this.closeSheet() } }, 'Cancel'),
        h('button', { class: 'btn primary', attrs: { type: 'submit' } }, icon('check', 14, 2.6), 'Save'),
      ),
    );
    this.sheet.onsubmit = (e) => {
      e.preventDefault();
      this.handlers.saveChat({ relationship: rel.value.trim(), tone: toneSel.value as Tone | 'default', notes: notes.value.trim() });
      this.closeSheet();
    };
    this.sheet.hidden = false;
    this.body.hidden = true;
    this.steer.hidden = true;
    if (!this.open) this.setOpen(true);
    rel.focus();
  }

  private closeSheet(): void {
    this.sheet.hidden = true;
    this.body.hidden = false;
    this.steer.hidden = false;
    clear(this.sheet);
  }

  // ------------------------------------------------------------------ events

  private handleFab(): void {
    if (this.setupNeeded) {
      this.handlers.action('setup');
      return;
    }
    this.setOpen(true, true);
  }

  private syncSteer(): void {
    this.steer.dataset.filled = String(this.steerInput.value.trim().length > 0);
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!this.toneMenu.hidden || !this.moreMenu.hidden) this.closeMenus();
      else if (!this.sheet.hidden) this.closeSheet();
      else if (this.picking) this.handlers.action('pick-done');
      else this.setOpen(false);
      return;
    }
    // Keep WhatsApp's global shortcuts from firing while typing in our inputs.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) e.stopPropagation();
  }
}
