// One-off codemod: wraps German UI strings in tr("…") and writes src/i18n/source.json (the key list).
// Usage: node scripts/i18n-codemod.mjs <files...>   (add --dry to only report)
import ts from 'typescript'; import fs from 'node:fs';
const dry = process.argv.includes('--dry'); const lenient = process.argv.includes('--lenient');
const STOP = new Set(['ms','px','ok','Enter','pico-8','lospec.com','GBA','NES','SNES','DS','PICO-8','TT 16','GIF','PNG','x','y']);
const lenientOk = s => letters(s.replace(/\{\d+\}/g, '')) >= 2 && !STOP.has(s) && !/^[\d\s.:׷/%-]+$/.test(s); const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
const SKIP_ATTR = new Set(['className', 'style', 'role', 'type', 'key', 'id', 'accept', 'href', 'target', 'rel', 'fill', 'stroke', 'strokeLinecap', 'strokeLinejoin', 'focusable', 'vectorEffect', 'breite', 'start', 'value', 'd', 'viewBox', 'xmlns', 'transform', 'width', 'height', 'name', 'htmlFor', 'autoComplete', 'inputMode', 'ref', 'tabIndex', 'min', 'max', 'step', 'src', 'points', 'cx', 'cy', 'r', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'preserveAspectRatio', 'crossOrigin', 'loading', 'pattern', 'dir', 'lang', 'method', 'action', 'wrap', 'spellCheck', 'autoCapitalize', 'list', 'form', 'as']);
const SKIP_PROP = new Set(['id', 'key', 'art', 'typ', 'type', 'modus', 'kind', 'slug', 'gruppe', 'icon', 'font', 'fill', 'color', 'farbe', 'stroke', 'cursor', 'mime', 'format', 'ext', 'className', 'class', 'style', 'background', 'border', 'display', 'position', 'transform', 'font-family', 'fontFamily', 'fontWeight', 'textAlign', 'imageRendering', 'objectFit', 'width', 'height', 'gridTemplateColumns', 'borderColor', 'boxShadow', 'transition', 'overflow']);
const SKIP_CALL = /(?:addEventListener|removeEventListener|querySelector(?:All)?|getContext|setAttribute|getAttribute|includes|startsWith|endsWith|indexOf|useGemerkt|createElement|getItem|setItem|removeItem|toLocale\w*|Intl\.\w+|has|get|set|add|delete|test|match|replace|split|join|padStart|padEnd|log|warn|error|info|debug|resolve|require|import|Symbol|Date|assertEqual|toBe|toEqual|expect|describe|it|test|fetch|open|postMessage|dispatchEvent|CustomEvent|Event|parseInt|parseFloat|Number|keys|createElementNS|setProperty|getPropertyValue|measureText|fillText|strokeText|toDataURL|toBlob|btoa|atob|encodeURIComponent|decodeURIComponent|URL)$/;
const KEYS = new Set(['Escape', 'Enter', 'Delete', 'Backspace', 'Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Space', 'Home', 'End', 'Clear']);
const ENT = { nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", middot: '·', times: '×', hellip: '…', ndash: '–', mdash: '—' };
const letters = s => (s.match(/\p{L}/gu) || []).length;
const germanish = s => letters(s.replace(/\{\d+\}/g, '')) >= 3 && /[A-ZÄÖÜa-zäöüß]/.test(s) && (/[ÄÖÜäöüß]/.test(s) || /[A-ZÄÖÜ]/.test(s)) && !/^\d/.test(s) && !/^[A-Z0-9_]+$/.test(s) && !KEYS.has(s)
  && !(/^[^\s]+$/.test(s) && !/^[A-ZÄÖÜ][a-zäöüß]+$/.test(s) && !/^[a-zäöüß]+$/.test(s)) && !/\b\d+(px|em|rem|%)\b/.test(s) && !/https?:|\.(png|gif|json|webp|jpe?g)\b/i.test(s) && !/^(Segoe|Arial|Helvetica|Consolas|system-ui|monospace|sans)/.test(s);
const keyset = new Set(); const report = {};
const esc = s => JSON.stringify(s);

function runPass(f) {
  const src = fs.readFileSync(f, 'utf8');
  const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = []; const isTr = n => ts.isCallExpression(n) && n.expression.getText() === 'tr';
  const inClass = n => { for (let p = n.parent; p; p = p.parent) { if (ts.isJsxAttribute(p)) return SKIP_ATTR.has(p.name.text) ; if (ts.isStatement(p) && !ts.isExpressionStatement(p)) break; } return false; };
  const typePos = n => { for (let p = n.parent; p; p = p.parent) if (ts.isTypeNode(p) || ts.isTypeAliasDeclaration(p) || ts.isInterfaceDeclaration(p)) return true; else if (ts.isStatement(p)) break; return false; };
  const note = (k, s) => { (report[k] ||= []).push(s.slice(0, 60)); keyset.add(s); };
  const literalOk = (n, text) => {
    const p = n.parent;
    const ctxOk = lenient && ((ts.isJsxAttribute(p) && ['title','aria-label','placeholder','titel','label','text','kopf'].includes(p.name.text)) || (ts.isPropertyAssignment(p) && p.initializer === n && ['label','text','titel'].includes(p.name.getText())));
    if (!(lenient ? (ctxOk && lenientOk(text)) : germanish(text)) || typePos(n)) return false;
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isCaseClause(p) || ts.isExternalModuleReference(p)) return false;
    if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return false;
    if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return false;
    if (ts.isComputedPropertyName(p) || ts.isPropertyAssignment(p) && p.name === n) return false;
    if (ts.isPropertyAssignment(p) && SKIP_PROP.has(p.name.getText().replace(/['"]/g, ''))) return false;
    if (ts.isCallExpression(p) && p.expression !== n) { const callee = p.expression.getText().split('.').pop(); if (SKIP_CALL.test(callee) || /^(console|JSON|Math|Object)\./.test(p.expression.getText())) return false; if (callee === 'tr') return false; }
    if (ts.isNewExpression(p)) return false;
    if (ts.isJsxAttribute(p)) return !SKIP_ATTR.has(p.name.text) && !text.includes('&');
    if (inClass(n)) return false;
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.InKeyword) return false;
    return true;
  };
  const norm = (text) => {
    const lines = text.split(/\r\n|\n|\r/); let out = '';
    lines.forEach((l, i) => { let t = l.replace(/\t/g, ' '); if (i !== 0) t = t.replace(/^\s+/, ''); if (i !== lines.length - 1) t = t.replace(/\s+$/, ''); if (t) out += (out && !out.endsWith(' ') ? ' ' : '') + t; });
    let bad = false; const core = out.replace(/&(#?\w+);/g, (m, e) => { if (ENT[e] !== undefined) return ENT[e]; if (/^#\d+$/.test(e)) return String.fromCodePoint(+e.slice(1)); bad = true; return m; });
    return bad ? null : core;
  };
  const visit = (n) => {
    if ((ts.isJsxElement(n) || ts.isJsxFragment(n)) && n.children.length > 1) {
      const ch = n.children, texts = ch.filter(c => ts.isJsxText(c) && letters(c.text) >= 2), exprs = ch.filter(c => ts.isJsxExpression(c));
      const simple = ch.every(c => ts.isJsxText(c) || (ts.isJsxExpression(c) && c.expression && !/[<]|=>|\btr\(/.test(c.expression.getText()) && !ts.isStringLiteral(c.expression)));
      if (texts.length && exprs.length && simple) {
        let key = '', args = [], bad = false;
        for (const c of ch) { if (ts.isJsxText(c)) { const t = norm(c.text); if (t === null) bad = true; else key += t; } else { key += `{${args.length}}`; args.push(c.expression.getText()); } }
        const core = key.trim(), lead = /^ /.test(key), trail = / $/.test(key);
        if (!bad && germanish(core) && !/[`\\]/.test(core)) {
          edits.push([ch[0].getStart(), ch.at(-1).getEnd(), (lead ? '{" "}' : '') + `{tr(${esc(core)}, ${args.join(', ')})}` + (trail ? '{" "}' : ''), core, 'jsxMixed']);
          return;
        }
      }
    }
    if (ts.isJsxText(n)) {
      const lines = n.text.split(/\r\n|\n|\r/); let out = '';
      lines.forEach((l, i) => { let t = l.replace(/\t/g, ' '); if (i !== 0) t = t.replace(/^\s+/, ''); if (i !== lines.length - 1) t = t.replace(/\s+$/, ''); if (t) out += (out && !out.endsWith(' ') ? ' ' : '') + t; });
      // JSX joins non-empty trimmed lines with a single space
      let bad = false; let core = out.replace(/&(#?\w+);/g, (m, e) => { if (ENT[e] !== undefined) return ENT[e]; if (/^#\d+$/.test(e)) return String.fromCodePoint(+e.slice(1)); bad = true; return m; });
      const lead = /^ /.test(core), trail = / $/.test(core) && core.length > 1; core = core.trim();
      if (!bad && letters(core) >= 2 && !/^[\p{L}\d]{1,2}$/u.test(core) && (lenient ? lenientOk(core) : !(/^[a-z0-9._-]+$/.test(core)))) {
        const rep = (lead ? '{" "}' : '') + `{tr(${esc(core)})}` + (trail ? '{" "}' : '');
        edits.push([n.getStart(), n.getEnd(), rep, core, 'jsxText']);
      }
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (literalOk(n, n.text)) { const rep = ts.isJsxAttribute(n.parent) ? `{tr(${esc(n.text)})}` : `tr(${esc(n.text)})`; edits.push([n.getStart(), n.getEnd(), rep, n.text, 'literal']); }
    } else if (ts.isTemplateExpression(n)) {
      const p = n.parent; if (ts.isTaggedTemplateExpression(p)) { ts.forEachChild(n, visit); return; }
      let key = n.head.text; const args = [];
      n.templateSpans.forEach((s, i) => { key += `{${i}}` + s.literal.text; args.push(s.expression.getText()); });
      const ok = literalOk(n, key) && !/[`\\]/.test(key);
      if (ok && !(ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent) && SKIP_ATTR.has(p.parent.name.text))) { edits.push([n.getStart(), n.getEnd(), `tr(${esc(key)}${args.map(a => ', ' + a).join('')})`, key, 'template']); return; }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  edits.sort((a, b) => a[0] - b[0]); const keep = []; let end = -1;
  for (const e of edits) if (e[0] >= end) { keep.push(e); end = e[1]; }
  if (!keep.length) return 0;
  keep.forEach(e => note(e[4], e[3]));
  if (dry) return keep.length;
  let out = src; for (const e of keep.reverse()) out = out.slice(0, e[0]) + e[2] + out.slice(e[1]);
  if (!/from "@\/i18n"/.test(out)) { const ims = [...out.matchAll(/^import .*$/gm)]; const at = ims.length ? ims.at(-1).index + ims.at(-1)[0].length : 0; out = out.slice(0, at) + '\nimport { tr } from "@/i18n";' + out.slice(at); }
  fs.writeFileSync(f, out); return keep.length;
}
for (const f of files) { let total = 0, k; let guard = 0; do { k = runPass(f); total += k; } while (k && !dry && ++guard < 6); if (total) console.log(f, total); }
console.log(Object.fromEntries(Object.entries(report).map(([k, v]) => [k, v.length])));
if (dry) for (const k in report) console.log(k, report[k].slice(0, 400).join(' | ').slice(0, 6000));
else fs.writeFileSync('src/i18n/source.json', JSON.stringify([...new Set([...(fs.existsSync('src/i18n/source.json') ? JSON.parse(fs.readFileSync('src/i18n/source.json', 'utf8')) : []), ...keyset])].sort(), null, 1));
