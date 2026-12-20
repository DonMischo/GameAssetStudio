import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import en from "@/i18n/locales/en.json";
import { tr, useLangForTest } from "@/i18n";

const source: string[] = JSON.parse(readFileSync(new URL("../src/i18n/source.json", import.meta.url), "utf8"));
const ph = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join(",");

describe("i18n", () => {
  it("English covers every source string, with the same placeholders", () => {
    const table = en as Record<string, string>;
    const missing = source.filter(k => !(k in table) || !table[k].trim());
    expect(missing, `untranslated: ${missing.slice(0, 5).join(" | ")}`).toEqual([]);
    const bad = source.filter(k => ph(k) !== ph(table[k] ?? ""));
    expect(bad, `placeholder mismatch: ${bad.slice(0, 5).join(" | ")}`).toEqual([]);
  });
  it("has no stale English entries", () => {
    const stale = Object.keys(en).filter(k => !source.includes(k));
    expect(stale.slice(0, 5)).toEqual([]);
  });
  it("tr fills placeholders and falls back to the source text", () => {
    useLangForTest("de");
    expect(tr("Bild {0} von {1}", 2, 5)).toBe("Bild 2 von 5");
    useLangForTest("en");
    expect(tr("Nicht übersetzt {0}", 1)).toBe("Nicht übersetzt 1");
    useLangForTest("de");
  });
});
