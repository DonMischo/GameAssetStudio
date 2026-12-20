// Finds tr("…") keys in the code that are missing from src/i18n/source.json and adds them (use after writing new UI text).
// Prints the keys that still need an English entry in src/i18n/locales/en.json. Dynamic keys (kreaturen.json) are kept.
import ts from 'typescript'; import fs from 'node:fs'; import path from 'node:path';
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []);
const found = new Set();
for (const f of walk('src')) {
  const sf = ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => { if (ts.isCallExpression(n) && n.expression.getText() === 'tr' && n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]))) found.add(n.arguments[0].text); ts.forEachChild(n, visit); };
  visit(sf);
}
const srcPath = 'src/i18n/source.json', enPath = 'src/i18n/locales/en.json';
const src = new Set(JSON.parse(fs.readFileSync(srcPath, 'utf8'))), en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
const added = [...found].filter(k => !src.has(k)); added.forEach(k => src.add(k));
fs.writeFileSync(srcPath, JSON.stringify([...src].sort(), null, 1));
const missing = [...src].filter(k => !(k in en));
console.log(`${added.length} keys added to source.json; ${missing.length} still need English:`); for (const k of missing) console.log(JSON.stringify(k));
