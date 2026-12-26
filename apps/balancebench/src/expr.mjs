// Safe expression language for balancebench. Numbers, names, + - * / % **, comparisons,
// && || !, the ?: operator and a whitelist of functions. No member access, no indexing,
// no strings, no assignment (statements are handled by the model loader). No eval.
// An expression is parsed once and compiled into closures that take the run context R.

export class ModelError extends Error {
  constructor(message) { super(message); this.name = 'ModelError'; }
}

export const LIMITS = { exprLength: 400, exprDepth: 40 };

const fn = (min, max, f) => ({ min, max, f });
export const BUILTIN_FUNCS = {
  min: fn(1, Infinity, (...a) => Math.min(...a)),
  max: fn(1, Infinity, (...a) => Math.max(...a)),
  abs: fn(1, 1, Math.abs),
  floor: fn(1, 1, Math.floor),
  ceil: fn(1, 1, Math.ceil),
  round: fn(1, 1, Math.round),
  sqrt: fn(1, 1, Math.sqrt),
  exp: fn(1, 1, Math.exp),
  log: fn(1, 1, Math.log),
  pow: fn(2, 2, Math.pow),
  clamp: fn(3, 3, (x, lo, hi) => Math.min(hi, Math.max(lo, x))),
  if: fn(3, 3, null), // lazy, handled in build()
  rand: fn(0, 0, null), // uniform 0..1 from the run's own stream
  randn: fn(0, 0, null), // standard normal (Box-Muller) from the same stream
};
const RANDOM = new Set(['rand', 'randn']);

const OPS = ['**', '<=', '>=', '==', '!=', '&&', '||', '+', '-', '*', '/', '%', '<', '>', '!', '?', ':', '(', ')', ','];

export function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(src.slice(i));
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_]\w*/.exec(src.slice(i));
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new ModelError(`unexpected character "${c}" at position ${i} in "${src}" (member access, indexing and strings are not allowed)`);
    out.push({ t: 'op', v: op });
    i += op.length;
  }
  out.push({ t: 'end' });
  return out;
}

const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*', '/', '%']];

export function parse(src) {
  if (typeof src !== 'string' || !src.trim()) throw new ModelError('expression is empty');
  if (src.length > LIMITS.exprLength) throw new ModelError(`expression longer than ${LIMITS.exprLength} characters`);
  const toks = tokenize(src);
  let pos = 0, depth = 0;
  const fail = (m) => { throw new ModelError(`${m} in "${src}"`); };
  const isOp = (v) => toks[pos].t === 'op' && toks[pos].v === v;
  const eat = (v) => { if (!isOp(v)) fail(`expected "${v}"`); pos++; };
  const nest = (f) => {
    if (++depth > LIMITS.exprDepth) fail(`nested deeper than ${LIMITS.exprDepth}`);
    try { return f(); } finally { depth--; }
  };
  const expr = () => nest(() => {
    const c = level(0);
    if (!isOp('?')) return c;
    pos++;
    const a = expr();
    eat(':');
    return { k: 'cond', c, a, b: expr() };
  });
  function level(i) {
    if (i === LEVELS.length) return unary();
    let n = level(i + 1);
    while (toks[pos].t === 'op' && LEVELS[i].includes(toks[pos].v)) {
      const op = toks[pos].v;
      pos++;
      n = { k: 'bin', op, a: n, b: level(i + 1) };
    }
    return n;
  }
  const unary = () => nest(() => {
    if (isOp('-') || isOp('+') || isOp('!')) {
      const op = toks[pos].v;
      pos++;
      return { k: 'un', op, a: unary() };
    }
    const b = primary();
    if (isOp('**')) { pos++; return { k: 'bin', op: '**', a: b, b: unary() }; }
    return b;
  });
  const primary = () => nest(() => {
    const t = toks[pos];
    if (t.t === 'num') { pos++; return { k: 'num', v: t.v }; }
    if (t.t === 'id') {
      pos++;
      if (!isOp('(')) return { k: 'id', name: t.v };
      pos++;
      const args = [];
      if (!isOp(')')) {
        args.push(expr());
        while (isOp(',')) { pos++; args.push(expr()); }
      }
      eat(')');
      return { k: 'call', name: t.v, args };
    }
    if (isOp('(')) { pos++; const e = expr(); eat(')'); return e; }
    return fail(t.t === 'end' ? 'unexpected end' : `unexpected "${t.v}"`);
  });
  const ast = expr();
  if (toks[pos].t !== 'end') fail(`unexpected "${toks[pos].v ?? ''}"`);
  return ast;
}

// scope: { lookup(name) -> (R)=>number | undefined, funcs: extra whitelisted functions {name: {min,max,f}},
//          random: boolean (rand()/randn() allowed here) }
export function compile(src, scope) {
  return build(parse(src), scope);
}

export function compileAst(ast, scope) { return build(ast, scope); }

// Work per evaluation: nodes, plus what each referenced derived value costs (derived values are re-evaluated on every read).
export const MAX_COST = 5000;
export function costOf(ast, derivedCost = new Map()) {
  let n = 1;
  if (ast.k === 'id') return 1 + (derivedCost.get(ast.name) ?? 0);
  if (ast.k === 'un') n += costOf(ast.a, derivedCost);
  if (ast.k === 'bin') n += costOf(ast.a, derivedCost) + costOf(ast.b, derivedCost);
  if (ast.k === 'cond') n += costOf(ast.c, derivedCost) + costOf(ast.a, derivedCost) + costOf(ast.b, derivedCost);
  if (ast.k === 'call') for (const a of ast.args) n += costOf(a, derivedCost);
  return n;
}

function build(node, scope) {
  const b = (n) => build(n, scope);
  switch (node.k) {
    case 'num': { const v = node.v; return () => v; }
    case 'id': {
      const f = scope.lookup(node.name);
      if (!f) throw new ModelError(`unknown name "${node.name}"`);
      return f;
    }
    case 'un': {
      const a = b(node.a);
      if (node.op === '-') return (R) => -a(R);
      if (node.op === '+') return a;
      return (R) => (a(R) === 0 ? 1 : 0);
    }
    case 'cond': {
      const c = b(node.c), x = b(node.a), y = b(node.b);
      return (R) => (c(R) !== 0 ? x(R) : y(R));
    }
    case 'bin': {
      const x = b(node.a), y = b(node.b);
      switch (node.op) {
        case '+': return (R) => x(R) + y(R);
        case '-': return (R) => x(R) - y(R);
        case '*': return (R) => x(R) * y(R);
        case '/': return (R) => x(R) / y(R);
        case '%': return (R) => x(R) % y(R);
        case '**': return (R) => x(R) ** y(R);
        case '<': return (R) => (x(R) < y(R) ? 1 : 0);
        case '<=': return (R) => (x(R) <= y(R) ? 1 : 0);
        case '>': return (R) => (x(R) > y(R) ? 1 : 0);
        case '>=': return (R) => (x(R) >= y(R) ? 1 : 0);
        case '==': return (R) => (x(R) === y(R) ? 1 : 0);
        case '!=': return (R) => (x(R) !== y(R) ? 1 : 0);
        case '&&': return (R) => (x(R) !== 0 && y(R) !== 0 ? 1 : 0);
        case '||': return (R) => (x(R) !== 0 || y(R) !== 0 ? 1 : 0);
        default: throw new ModelError(`unknown operator ${node.op}`);
      }
    }
    case 'call': {
      const own = (obj, k) => (obj && Object.hasOwn(obj, k) ? obj[k] : undefined);
      const spec = own(BUILTIN_FUNCS, node.name) ?? own(scope.funcs, node.name);
      if (!spec) throw new ModelError(`unknown function "${node.name}"`);
      const n = node.args.length;
      if (n < spec.min || n > spec.max) throw new ModelError(`${node.name}() takes ${spec.min === spec.max ? spec.min : `${spec.min}..${spec.max}`} arguments, got ${n}`);
      if (RANDOM.has(node.name) && !scope.random) throw new ModelError(`${node.name}() is not allowed in params or derived values`);
      const args = node.args.map(b);
      if (node.name === 'if') {
        const [c, x, y] = args;
        return (R) => (c(R) !== 0 ? x(R) : y(R));
      }
      if (node.name === 'rand') return (R) => R.rng();
      if (node.name === 'randn') return (R) => Math.sqrt(-2 * Math.log(1 - R.rng())) * Math.cos(2 * Math.PI * R.rng());
      const f = spec.f;
      if (args.length === 1) { const a = args[0]; return (R) => f(a(R)); }
      if (args.length === 2) { const [a, c] = args; return (R) => f(a(R), c(R)); }
      return (R) => f(...args.map((a) => a(R)));
    }
    default: throw new ModelError(`internal: unknown node ${node.k}`);
  }
}
