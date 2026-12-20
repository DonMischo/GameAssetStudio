// Translations. The source text in the code is German (the app's original language): tr("Zur Bibliothek") returns
// the German string itself unless a translation exists. Other languages are flat JSON files { "German text": "translation" }.
// Placeholders are positional: tr("Bild {0} von {1}", a, b). They must appear in every translation.
// The language is fixed when the app starts (switching saves the choice and reloads), so module-level tables
// built from tr() calls are always in the right language.
import en from "./locales/en.json";

export type Lang = "de" | "en";
export const LANGS: { id: Lang; name: string }[] = [{ id: "en", name: "English" }, { id: "de", name: "Deutsch" }];
const KEY = "pixelweave.lang";
const TABLES: Record<Lang, Record<string, string>> = { de: {}, en: en as Record<string, string> };

export const isLang = (x: unknown): x is Lang => LANGS.some(l => l.id === x);

/** Saved choice, then the browser language (English unless German), else German outside a browser (tests, MCP). */
export function detectLang(): Lang {
  if (typeof window === "undefined") return "de";
  try { const s = localStorage.getItem(KEY); if (isLang(s)) return s; } catch { /* storage blocked */ }
  const first = String((navigator.languages ?? [navigator.language])[0] ?? "en").toLowerCase();
  return first.startsWith("de") ? "de" : "en";
}

let current: Lang = detectLang();
let dict = TABLES[current];
if (typeof document !== "undefined") document.documentElement.lang = current;

export const getLang = (): Lang => current;

/** Saves the language and reloads (projects autosave, so nothing is lost). */
export function setLang(lang: Lang) {
  try { localStorage.setItem(KEY, lang); } catch { /* storage blocked */ }
  if (typeof location !== "undefined") location.reload();
}
/** For tests. */
export function useLangForTest(lang: Lang) { current = lang; dict = TABLES[lang]; }

/** Translate a German source string; {0}, {1} … are replaced by the extra arguments. */
export function tr(de: string, ...args: (string | number)[]): string {
  const s = dict[de] ?? de;
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (args[+i] !== undefined ? String(args[+i]) : m)) : s;
}
