// Locale registry. No DOM access here, so the tests can import it.
import { en } from './en';
import { de } from './de';
import { es } from './es';
import { fr } from './fr';
import { it } from './it';
import { sv } from './sv';

export type Key = keyof typeof en;
export type Dict = Record<Key, string>;
export type Vars = Record<string, string | number>;

export const LANGS = ['en', 'de', 'fr', 'es', 'it', 'sv'] as const;
export type Lang = (typeof LANGS)[number];

export const LANG_NAMES: Record<Lang, string> = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  sv: 'Svenska',
};

export const LOCALES: Record<Lang, Dict> = { en, de, fr, es, it, sv };

export function fill(text: string, vars?: Vars): string {
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** Text for `key` in `lang`; English fills any gap, the key itself is the last resort. */
export function translate(lang: Lang, key: string, vars?: Vars): string {
  const text = (LOCALES[lang] as Record<string, string>)[key] ?? (LOCALES.en as Record<string, string>)[key] ?? key;
  return fill(text, vars);
}

/** Like `translate`, but returns `fallback` when no locale knows the key (for names that come from data). */
export function translateOr(lang: Lang, key: string, fallback: string): string {
  const d = LOCALES[lang] as Record<string, string>;
  return d[key] ?? (LOCALES.en as Record<string, string>)[key] ?? fallback;
}

export function pickLang(candidates: readonly (string | null | undefined)[]): Lang {
  for (const c of candidates) {
    const base = (c ?? '').toLowerCase().split(/[-_]/)[0];
    if ((LANGS as readonly string[]).includes(base)) return base as Lang;
  }
  return 'en';
}
