import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOCALES, SOURCE_FILE, collectKeys, localeFile } from './i18n-keys';
import { LANGS, setLang, tr } from '../src/i18n';

const keys = collectKeys();

// `npm run i18n:extract` sets this and rewrites src/i18n/source.json
if (process.env.WRITE_I18N) fs.writeFileSync(SOURCE_FILE, JSON.stringify(keys, null, 1) + '\n');

const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
const lead = (s: string) => (s.match(/^[\p{So}\p{Sm}\p{Sk}\p{Sc}\u200d\ufe0f\s]*/u)?.[0] ?? '').replace(/\s+/g, '');

describe('translations', () => {
  it('source.json lists every string the UI can show (run npm run i18n:extract if this fails)', () => {
    const saved = JSON.parse(fs.readFileSync(SOURCE_FILE, 'utf8')) as string[];
    expect(saved).toEqual(keys);
  });

  it('the language menu and the loaders agree', () => {
    expect(LANGS.map((l) => l.id).sort()).toEqual(['en', ...LOCALES].sort());
  });

  for (const lang of LOCALES) {
    describe(lang, () => {
      const dict = JSON.parse(fs.readFileSync(localeFile(lang), 'utf8')) as Record<string, string>;
      it('has every key and nothing extra', () => {
        expect(keys.filter((k) => !(k in dict))).toEqual([]);
        expect(Object.keys(dict).filter((k) => !keys.includes(k))).toEqual([]);
      });
      it('keeps {placeholders} and the leading emoji or symbol', () => {
        const wrongPh = keys.filter((k) => ph(k) !== ph(dict[k] ?? ''));
        expect(wrongPh).toEqual([]);
        const wrongLead = keys.filter((k) => lead(k) !== lead(dict[k] ?? ''));
        expect(wrongLead).toEqual([]);
      });
      it('has no empty or multi-line entries, and is really translated', () => {
        const vals = keys.map((k) => dict[k] ?? '');
        expect(vals.filter((v) => !v.trim() || /\n/.test(v))).toEqual([]);
        const same = keys.filter((k) => dict[k] === k).length;
        expect(same / keys.length).toBeLessThan(0.35);
      });
    });
  }
});

describe('tr()', () => {
  it('returns English for unknown text and fills placeholders', async () => {
    await setLang('en', false);
    expect(tr('No such string')).toBe('No such string');
    expect(tr('{n} powers', { n: 3 })).toBe('3 powers');
    expect(tr('Hi {name}', { name: 'Ada' })).toBe('Hi Ada');
  });
  it('translates after setLang and falls back to English for gaps', async () => {
    await setLang('de', false);
    const de = JSON.parse(fs.readFileSync(localeFile('de'), 'utf8')) as Record<string, string>;
    const k = keys.find((x) => de[x] && de[x] !== x)!;
    expect(tr(k)).toBe(de[k]);
    expect(tr('Zzz not a key')).toBe('Zzz not a key');
    await setLang('en', false);
  });
});
