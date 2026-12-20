// Browser side of the translations: language choice, text lookup and filling the page.
// Static markup is translated through data attributes:
//   data-i18n="key"              text content          data-i18n-html="key"    trusted markup
//   data-i18n-title="key"        tooltip               data-i18n-placeholder="key"
//   data-i18n-aria="key"         aria-label
// The English text in the HTML stays as the no-script fallback.
import { LANGS, LANG_NAMES, pickLang, translate, translateOr, type Key, type Lang, type Vars } from './locales';

const STORE = 'synthforge.lang';
let lang: Lang = pickLang([
  new URLSearchParams(location.search).get('lang'),
  safeGet(),
  ...(navigator.languages ?? []),
  navigator.language,
]);
let globals: Vars = {};
const listeners: (() => void)[] = [];

function safeGet(): string | null {
  try { return localStorage.getItem(STORE); } catch { return null; }
}

export const getLang = (): Lang => lang;
export const t = (key: Key, vars?: Vars): string => translate(lang, key, { ...globals, ...vars });
/** For names that come from data (styles, ...): the translation when there is one, otherwise `fallback`. */
export const tOr = (key: string, fallback: string): string => translateOr(lang, key, fallback);
/** Values every text may use, e.g. the number of tones in the bank. */
export function setVars(v: Vars): void { globals = { ...globals, ...v }; }
export function onLangChange(fn: () => void): void { listeners.push(fn); }

export function applyStatic(root: ParentNode = document): void {
  document.documentElement.lang = lang;
  document.title = t('doc.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('doc.desc'));
  const each = (attr: string, fn: (el: HTMLElement, text: string) => void) =>
    root.querySelectorAll<HTMLElement>(`[${attr}]`).forEach((el) => fn(el, t(el.getAttribute(attr) as Key)));
  each('data-i18n', (el, s) => { el.textContent = s; });
  each('data-i18n-html', (el, s) => { el.innerHTML = s; });
  each('data-i18n-title', (el, s) => { el.title = s; });
  each('data-i18n-placeholder', (el, s) => { (el as HTMLInputElement).placeholder = s; });
  each('data-i18n-aria', (el, s) => { el.setAttribute('aria-label', s); });
}

export function setLang(next: Lang): void {
  lang = next;
  try { localStorage.setItem(STORE, next); } catch { /* private mode: the choice just is not remembered */ }
  applyStatic();
  listeners.forEach((fn) => fn());
}

/** Fills the language <select> and wires it up. */
export function mountLangSelect(select: HTMLSelectElement): void {
  for (const l of LANGS) select.add(new Option(LANG_NAMES[l], l));
  select.value = lang;
  select.addEventListener('change', () => setLang(select.value as Lang));
}
