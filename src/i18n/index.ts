// Translations. English is the source text: tr('Hello') returns the English
// string itself when no translation exists, so the core, the MCP server and
// the tests never need to know about languages. Each other language is a flat
// JSON file { "English text": "translated text" } loaded on demand.
//
// Placeholders look like {n}; they must appear in every translation.

export type Lang = 'en' | 'de' | 'fr' | 'es' | 'sv' | 'it';

export const LANGS: { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
  { id: 'fr', name: 'Français' },
  { id: 'es', name: 'Español' },
  { id: 'sv', name: 'Svenska' },
  { id: 'it', name: 'Italiano' },
];

const LOADERS: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Record<string, string> }>> = {
  de: () => import('./locales/de.json'),
  fr: () => import('./locales/fr.json'),
  es: () => import('./locales/es.json'),
  sv: () => import('./locales/sv.json'),
  it: () => import('./locales/it.json'),
};

const KEY = 'sparkwright.lang';
let dict: Record<string, string> = Object.create(null);
let current: Lang = 'en';

export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.id === x);
export const getLang = (): Lang => current;

/** Saved choice first, then the browser / operating-system language, then English. */
export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLang(saved)) return saved;
  } catch { /* storage blocked */ }
  for (const code of (typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [])) {
    const base = String(code).toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return 'en';
}

export async function setLang(lang: Lang, remember = true): Promise<void> {
  const next: Record<string, string> = Object.create(null);
  if (lang !== 'en') {
    try { Object.assign(next, (await LOADERS[lang]()).default); } catch { lang = 'en'; }
  }
  dict = next;
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  if (remember) { try { localStorage.setItem(KEY, lang); } catch { /* storage blocked */ } }
}

/** Translate an English string. `vars` fills {placeholders}. Unknown text is returned unchanged. */
export function tr(en: string, vars?: Record<string, string | number>): string {
  let s = dict[en] ?? en;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return s;
}
