/** Shared building blocks for the popup, settings and onboarding pages. */
import { BusError } from '../../shared/messages.ts';
import type { ThemePref } from '../../shared/types.ts';
import { h } from '../../ui/dom.ts';
import { icon, type IconName } from '../../ui/icons.ts';

export function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function watchSystemTheme(get: () => ThemePref): void {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(get()));
}

let toastTimer = 0;

export function toast(message: string, kind: 'ok' | 'error' = 'ok', ms = 2800): void {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { attrs: { id: 'toast', role: 'status', 'aria-live': 'polite' } });
    document.body.appendChild(el);
  }
  el.dataset.kind = kind;
  el.replaceChildren(icon(kind === 'ok' ? 'check' : 'alert', 18, 2.4), h('span', { text: message }));
  el.dataset.show = 'true';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (el) el.dataset.show = 'false';
  }, ms);
}

export function errorText(err: unknown): string {
  if (err instanceof BusError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

export function switchEl(checked: boolean, onChange: (checked: boolean) => void, label: string, disabled = false): HTMLLabelElement {
  const input = h('input', {
    type: 'checkbox',
    checked,
    disabled,
    attrs: { role: 'switch', 'aria-label': label },
    on: { change: (e) => onChange((e.currentTarget as HTMLInputElement).checked) },
  });
  return h('label', { class: 'switch' }, input, h('span', { class: 'track' }), h('span', { class: 'thumb' }));
}

export function setting(title: string, help: string | Node | null, control: Node): HTMLElement {
  return h(
    'div',
    { class: 'setting' },
    h('div', { class: 's-body' }, h('div', { class: 's-title', text: title }), help ? h('div', { class: 's-help' }, help) : null),
    control,
  );
}

export function seg<T extends string>(options: readonly { value: T; label: string }[], value: T, onChange: (v: T) => void, label: string): HTMLDivElement {
  const el = h('div', { class: 'seg', attrs: { role: 'group', 'aria-label': label } });
  const render = (current: T): void => {
    el.replaceChildren(
      ...options.map((o) =>
        h('button', {
          type: 'button',
          text: o.label,
          attrs: { 'aria-pressed': String(o.value === current) },
          on: {
            click: () => {
              render(o.value);
              onChange(o.value);
            },
          },
        }),
      ),
    );
  };
  render(value);
  return el;
}

export function chip(label: string, pressed: boolean, onToggle: (pressed: boolean) => void): HTMLButtonElement {
  const el = h('button', {
    type: 'button',
    class: 'chip',
    text: label,
    attrs: { 'aria-pressed': String(pressed) },
    on: {
      click: () => {
        const next = el.getAttribute('aria-pressed') !== 'true';
        el.setAttribute('aria-pressed', String(next));
        onToggle(next);
      },
    },
  });
  return el;
}

export function confirmDialog(opts: { title: string; text: string; confirm: string; danger?: boolean; extra?: Node }): Promise<boolean> {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'modal' });
    const done = (ok: boolean): void => {
      dlg.close();
      dlg.remove();
      resolve(ok);
    };
    dlg.append(
      h('h3', { text: opts.title }),
      h('p', { class: 'muted', text: opts.text }),
      opts.extra ?? '',
      h(
        'div',
        { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancel', on: { click: () => done(false) } }),
        h('button', { type: 'button', class: `btn ${opts.danger ? 'btn-danger' : 'btn-primary'}`, text: opts.confirm, on: { click: () => done(true) } }),
      ),
    );
    dlg.addEventListener('cancel', () => done(false));
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

export function busy(button: HTMLButtonElement, label: string): () => void {
  const prev = Array.from(button.childNodes);
  button.disabled = true;
  button.replaceChildren(h('span', { class: 'spinner' }), label);
  return () => {
    button.disabled = false;
    button.replaceChildren(...prev);
  };
}

export function iconLabel(name: IconName, text: string, size = 16): DocumentFragment {
  const frag = document.createDocumentFragment();
  frag.append(icon(name, size), text);
  return frag;
}

export function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

/** "1 message", "2 messages", "1,204 messages". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

export function timeAgo(ts: number): string {
  if (!ts) return 'never';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const hrs = Math.round(m / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const d = Math.round(hrs / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function download(filename: string, data: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
