// Lists JSX text / UI attribute strings that are not wrapped in tr() yet (to review by eye).
import ts from 'typescript'; import fs from 'node:fs';
const ATTR = new Set(['title', 'aria-label', 'placeholder', 'alt', 'titel', 'label', 'text', 'kopf', 'hinweis', 'tip']);
for (const f of process.argv.slice(2)) {
  const src = fs.readFileSync(f, 'utf8'); const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const visit = (n) => {
    const line = () => sf.getLineAndCharacterOfPosition(n.getStart()).line + 1;
    if (ts.isJsxText(n) && /\p{L}{2}/u.test(n.text)) out.push(`${line()} jsx: ${n.text.trim().slice(0, 60)}`);
    else if (ts.isJsxAttribute(n) && ATTR.has(n.name.text) && n.initializer && ts.isStringLiteral(n.initializer)) out.push(`${line()} attr ${n.name.text}: ${n.initializer.text.slice(0, 60)}`);
    else if ((ts.isPropertyAssignment(n)) && ['label', 'text', 'titel', 'name', 'info', 'hinweis', 'kopf', 'title', 'beschreibung', 'tip'].includes(n.name.getText()) && ts.isStringLiteral(n.initializer) && /\p{L}{2}/u.test(n.initializer.text)) out.push(`${line()} prop ${n.name.getText()}: ${n.initializer.text.slice(0, 60)}`);
    ts.forEachChild(n, visit);
  };
  visit(sf); if (out.length) console.log(`## ${f}\n` + out.join('\n'));
}
