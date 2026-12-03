/**
 * Tiny DOM builder used by every UI surface. Text is always set through textContent, never
 * parsed as HTML, so chat messages and model output can never inject markup.
 */

export type Child = Node | string | number | null | undefined | false | readonly Child[];

type Handlers = { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void };

export interface Props {
  class?: string;
  text?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  on?: Handlers;
  style?: Record<string, string>;
  dataset?: Record<string, string>;
  [prop: string]: unknown;
}

const RESERVED = new Set(['class', 'text', 'attrs', 'on', 'style', 'dataset']);

export function append(parent: Node, ...children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(parent, ...(child as Child[]));
    else if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) {
    if (props.class) el.className = props.class;
    if (props.text !== undefined) el.textContent = props.text;
    if (props.attrs) {
      for (const [k, v] of Object.entries(props.attrs)) {
        if (v === false || v === null || v === undefined) continue;
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (props.style) {
      for (const [k, v] of Object.entries(props.style)) el.style.setProperty(k.startsWith('--') ? k : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), v);
    }
    if (props.dataset) Object.assign(el.dataset, props.dataset);
    if (props.on) {
      for (const [event, handler] of Object.entries(props.on)) {
        if (handler) el.addEventListener(event, handler as EventListener);
      }
    }
    for (const [k, v] of Object.entries(props)) {
      if (RESERVED.has(k) || v === undefined) continue;
      (el as unknown as Record<string, unknown>)[k] = v;
    }
  }
  append(el, ...children);
  return el;
}

export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

export function replace(el: Element, ...children: Child[]): void {
  clear(el);
  append(el, ...children);
}

export function $(selector: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  return el;
}
