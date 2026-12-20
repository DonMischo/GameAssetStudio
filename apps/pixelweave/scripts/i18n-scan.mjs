import ts from 'typescript'; import fs from 'node:fs';
const files = process.argv.slice(2); const stat = {}; const ex = {};
const add = (k, f, t) => { stat[k] = (stat[k] || 0) + 1; (ex[k] ||= []).length < 6 && ex[k].push(t.slice(0, 70)); };
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8'); const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (ts.isJsxText(n) && n.text.trim() && /\p{L}{2}/u.test(n.text)) add('jsxText', f, n.text.trim());
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      const p = n.parent; const t = n.text;
      if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) {}
      else if (ts.isJsxAttribute(p)) { const nm = p.name.text; if (nm !== 'className' && nm !== 'style' && nm !== 'role' && nm !== 'type' && nm !== 'key' && nm !== 'id' && nm !== 'accept' && /\p{L}{2}/u.test(t)) add('attr:' + nm, f, t); }
      else if (/[äöüßÄÖÜ]|\s/.test(t) && /\p{L}{3}/u.test(t) && !/^[a-z0-9 :;.,#%_/()+\-\[\]]*$/.test(t)) add('literal', f, t);
    } else if (ts.isTemplateExpression(n)) { const t = n.head.text + n.templateSpans.map(s => s.literal.text).join(''); if (/\p{L}{3}/u.test(t) && ts.isJsxExpression(n.parent) || /[äöüß]/.test(t)) add('template', f, t); }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
console.log(stat); for (const k in ex) console.log(k, ex[k]);
