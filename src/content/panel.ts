/**
 * The in-WhatsApp reply panel: a floating button above the composer that expands into three
 * reply cards, a tone picker, a "steer" box and per-chat settings. Rendered in a closed shadow
 * root so WhatsApp's styles and ours never interfere.
 */
import { TONES, toneInfo } from '../shared/constants.ts';
import type { AppError, Suggestion, SuggestionResult, Tone } from '../shared/types.ts';
import { clear, h, replace } from '../ui/dom.ts';
import { icon, logo, type IconName } from '../ui/icons.ts';

export type PanelAction = 'setup' | 'settings' | 'learning-settings' | 'learn-chat' | 'pause-chat' | 'resume-chat' | 'reload' | 'chat-settings';

export interface PanelHandlers {
  generate(force: boolean): void;
  insert(index: number): void;
  copy(index: number): void;
  tone(tone: Tone, remember: boolean): void;
  guide(text: string): void;
  openChanged(open: boolean): void;
  action(action: PanelAction): void;
  saveChat(patch: { relationship: string; tone: Tone | 'default'; notes: string }): void;
}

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
  private readonly body: HTMLDivElement;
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

    const bar = h(
      'div',
      { class: 'bar' },
      h('div', { class: 'brand' }, logo(20), h('span', { class: 'name', text: 'Reply AI' })),
      h('span', { class: 'sep' }),
      this.status,
      h('div', { class: 'actions' }, this.toneBtn, this.regenBtn, this.moreBtn, closeBtn),
    );

    this.body = h('div', { class: 'body' });

    // Steer
    this.steerInput = h('input', {
      type: 'text',
      maxLength: 300,
      placeholder: 'Steer it… e.g. “say yes but after 7”',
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

    this.panel = h('section', { class: 'panel', attrs: { role: 'dialog', 'aria-label': 'Reply suggestions' } }, bar, this.body, this.sheet, this.steer);

    this.toneMenu = h('div', { class: 'menu', attrs: { role: 'menu', hidden: true } });
    this.moreMenu = h('div', { class: 'menu', attrs: { role: 'menu', hidden: true } });
    this.toast = h('div', { class: 'toast', attrs: { hidden: true, role: 'status' } });

    this.root = h('div', { class: 'root', dataset: { open: 'false', theme: 'light' } }, this.panel, this.fab, this.toneMenu, this.moreMenu, this.toast, this.live);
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
  place(rect: { left: number; width: number; bottom: number } | null): void {
    if (!rect) {
      this.host.style.display = 'none';
      return;
    }
    const s = this.host.style;
    s.display = 'block';
    s.left = `${Math.round(rect.left)}px`;
    s.width = `${Math.round(rect.width)}px`;
    s.bottom = `${Math.round(rect.bottom)}px`;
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

  setChat(info: ChatInfo | null): void {
    this.chat = info;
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

  private setStatus(text: string, kind: 'idle' | 'loading' | 'result' | 'error' = 'idle', title = ''): void {
    this.statusText.textContent = text;
    this.status.dataset.kind = kind;
    this.status.title = title || text;
  }

  showIdle(): void {
    this.clearTimers();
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
    this.toast.style.bottom = `${this.open ? this.panel.offsetHeight + 10 : 46}px`;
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
    menu.style.bottom = `${rootRect.bottom - a.top + 6}px`;
    menu.style.right = `${Math.max(8, rootRect.right - a.right)}px`;
    menu.style.maxHeight = `${Math.max(160, Math.min(360, a.top - 16))}px`;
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
      else this.setOpen(false);
      return;
    }
    // Keep WhatsApp's global shortcuts from firing while typing in our inputs.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) e.stopPropagation();
  }
}
