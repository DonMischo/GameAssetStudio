// Tiny DOM helper: h('div.card', { onclick }, child, 'text')
import { tr } from '../i18n';

type Child = Node | string | number | false | null | undefined | Child[];
type Props = Record<string, any> | null;

// Returns any so call sites can use element-specific props (value, disabled, select...) without casts.
export function h(sel: string, props?: Props, ...kids: Child[]): any {
  const [tagRaw, ...classes] = sel.split('.');
  const tag = tagRaw || 'div';
  const el = document.createElement(tag) as any;
  if (classes.length) el.className = classes.join(' ');
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && k !== 'list') { try { el[k] = v; } catch { el.setAttribute(k, String(v)); } }
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, kids);
  return el;
}

function append(el: HTMLElement, kids: Child[]) {
  for (const k of kids) {
    if (Array.isArray(k)) append(el, k);
    else if (k === false || k === null || k === undefined) continue;
    else el.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k)));
  }
}

export function clear(el: HTMLElement) { while (el.firstChild) el.removeChild(el.firstChild); }

export function toast(msg: string, ms = 3200) {
  const host: HTMLElement = document.getElementById('toasts') ?? (() => { const e: HTMLElement = h('div'); e.id = 'toasts'; document.body.appendChild(e); return e; })();
  const t = h('div.toast', null, msg);
  host.appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

export function modal(title: string, body: HTMLElement, opts: { wide?: boolean; onClose?: () => void } = {}): () => void {
  const close = () => { back.remove(); opts.onClose?.(); document.removeEventListener('keydown', esc); };
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  const back = h('div.modal-back', { onmousedown: (e: MouseEvent) => { if (e.target === back) close(); } },
    h('div.modal' + (opts.wide ? '.wide' : ''), { role: 'dialog', 'aria-label': title },
      h('div.modal-head', null, h('h2', null, title), h('button.icon-btn', { title: tr('Close'), onclick: close }, '✕')),
      body,
    ),
  );
  document.addEventListener('keydown', esc);
  document.body.appendChild(back);
  return close;
}
