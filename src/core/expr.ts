// Sparkwright's safe expression language.
// Kids (and shared spell codes!) can write formulas like  sin(t*3) * 2 + u
// We parse them with a real Pratt parser and compile to JS closures — no eval,
// no new Function, no strings, no loops. Floats only, so it could be compiled
// to GLSL later.

import { hash01, noise3 } from './rng';

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const fract = (x: number) => x - Math.floor(x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
};
const bounceOut = (x: number) => {
  const n1 = 7.5625, d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
  if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
  return n1 * (x -= 2.625 / d1) * x + 0.984375;
};

export type Fn = (...a: number[]) => number;

type FnDef = { fn: Fn; args: number; help: string };
const FN_TABLE: Record<string, FnDef> = {
  sin: { fn: Math.sin, args: 1, help: 'wave that goes up and down, from -1 to 1' },
  cos: { fn: Math.cos, args: 1, help: 'like sin, but starts at the top' },
  tan: { fn: Math.tan, args: 1, help: 'tangent' },
  asin: { fn: Math.asin, args: 1, help: 'inverse sine' },
  acos: { fn: Math.acos, args: 1, help: 'inverse cosine' },
  atan: { fn: Math.atan, args: 1, help: 'inverse tangent' },
  atan2: { fn: Math.atan2, args: 2, help: 'angle of the point (x, y)' },
  abs: { fn: Math.abs, args: 1, help: 'removes the minus sign' },
  sqrt: { fn: (x) => Math.sqrt(Math.max(0, x)), args: 1, help: 'square root' },
  pow: { fn: (a, b) => { const r = Math.pow(a, b); return Number.isFinite(r) ? r : 0; }, args: 2, help: 'a to the power b' },
  exp: { fn: Math.exp, args: 1, help: 'e to the power x' },
  log: { fn: (x) => Math.log(Math.max(1e-9, x)), args: 1, help: 'natural logarithm' },
  floor: { fn: Math.floor, args: 1, help: 'round down' },
  ceil: { fn: Math.ceil, args: 1, help: 'round up' },
  round: { fn: Math.round, args: 1, help: 'round to nearest whole number' },
  fract: { fn: fract, args: 1, help: 'the part after the decimal point' },
  sign: { fn: Math.sign, args: 1, help: '-1, 0 or 1' },
  min: { fn: Math.min, args: 2, help: 'the smaller one' },
  max: { fn: Math.max, args: 2, help: 'the bigger one' },
  mod: { fn: (a, b) => (b === 0 ? 0 : a - b * Math.floor(a / b)), args: 2, help: 'remainder that wraps around' },
  clamp: { fn: clamp, args: 3, help: 'keep x between a and b' },
  mix: { fn: mix, args: 3, help: 'blend from a to b (0 = a, 1 = b)' },
  step: { fn: (e, x) => (x < e ? 0 : 1), args: 2, help: '0 below the edge, 1 above' },
  smoothstep: { fn: smooth, args: 3, help: 'smooth ramp between two edges' },
  saw: { fn: (x) => fract(x), args: 1, help: 'ramp 0 to 1, then jumps back' },
  tri: { fn: (x) => 1 - Math.abs(fract(x) * 2 - 1), args: 1, help: 'triangle wave 0 to 1' },
  square: { fn: (x) => (fract(x) < 0.5 ? 1 : 0), args: 1, help: 'on/off wave' },
  pulse: { fn: (x, w) => (fract(x) < w ? 1 : 0), args: 2, help: 'on for a share w of every cycle' },
  easeIn: { fn: (x) => clamp(x, 0, 1) ** 3, args: 1, help: 'starts slow, ends fast' },
  easeOut: { fn: (x) => 1 - (1 - clamp(x, 0, 1)) ** 3, args: 1, help: 'starts fast, ends slow' },
  easeInOut: { fn: (x) => { const t = clamp(x, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; }, args: 1, help: 'slow, fast, slow' },
  bounce: { fn: (x) => bounceOut(clamp(x, 0, 1)), args: 1, help: 'drops and bounces to 1' },
  elastic: { fn: (x) => { const t = clamp(x, 0, 1); return t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1; }, args: 1, help: 'springs past 1 and settles' },
  noise: { fn: (x) => noise3(x), args: 1, help: 'smooth random wobble, -1 to 1' },
  noise2: { fn: (x, y) => noise3(x, y), args: 2, help: 'smooth random wobble in 2D' },
  noise3: { fn: (x, y, z) => noise3(x, y, z), args: 3, help: 'smooth random wobble in 3D' },
  rand: { fn: (s) => hash01(Math.floor(s * 1000), 17), args: 1, help: 'random number 0 to 1 from a seed' },
  rad: { fn: (d) => (d * Math.PI) / 180, args: 1, help: 'degrees to radians' },
  deg: { fn: (r) => (r * 180) / Math.PI, args: 1, help: 'radians to degrees' },
  len: { fn: (x, y) => Math.hypot(x, y), args: 2, help: 'distance from the center' },
};
export const FUNCTIONS: Record<string, FnDef> = Object.assign(Object.create(null), FN_TABLE);

export const CONSTANTS: Record<string, number> = Object.assign(Object.create(null), { pi: Math.PI, tau: TAU, e: Math.E, PI: Math.PI, TAU });

/** Variables the engine provides to every formula. */
export const VARIABLES: Record<string, string> = Object.assign(Object.create(null), {
  t: 'time in seconds',
  i: 'number of this copy (0, 1, 2 ...)',
  n: 'how many copies there are',
  u: 'where this copy is in the line, 0 to 1',
  age: 'seconds since this particle was born',
  life: 'how old it is, 0 (newborn) to 1 (fading away)',
  r1: 'a random number, different for every copy',
  r2: 'another random number',
  r3: 'and another one',
  x: 'current x position',
  y: 'current y position',
  z: 'current z position',
});

// ---------- tokenizer ----------

type Tok =
  | { k: 'num'; v: number; p: number }
  | { k: 'id'; v: string; p: number }
  | { k: 'op'; v: string; p: number }
  | { k: 'end'; p: number };

export class ExprError extends Error {
  constructor(msg: string, public pos: number) {
    super(msg);
  }
}

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }
    if ((c >= '0' && c <= '9') || (c === '.' && src[i + 1] >= '0' && src[i + 1] <= '9')) {
      let j = i;
      while (j < src.length && ((src[j] >= '0' && src[j] <= '9') || src[j] === '.')) j++;
      if ((src[j] === 'e' || src[j] === 'E') && /[0-9+-]/.test(src[j + 1] ?? '')) {
        j++;
        if (src[j] === '+' || src[j] === '-') j++;
        while (j < src.length && src[j] >= '0' && src[j] <= '9') j++;
      }
      const v = Number(src.slice(i, j));
      if (!Number.isFinite(v)) throw new ExprError(`"${src.slice(i, j)}" is not a number`, i);
      out.push({ k: 'num', v, p: i });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ k: 'id', v: src.slice(i, j), p: i });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '!=', '&&', '||', '**'].includes(two)) {
      out.push({ k: 'op', v: two === '**' ? '^' : two, p: i });
      i += 2;
      continue;
    }
    if ('+-*/%^(),<>?:!'.includes(c)) {
      out.push({ k: 'op', v: c, p: i });
      i++;
      continue;
    }
    throw new ExprError(`I don't understand the symbol "${c}"`, i);
  }
  out.push({ k: 'end', p: src.length });
  return out;
}

// ---------- AST ----------

type Node =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string; p: number }
  | { t: 'un'; op: string; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'tern'; c: Node; a: Node; b: Node }
  | { t: 'call'; name: string; args: Node[]; p: number };

const BP: Record<string, [number, number]> = {
  '||': [1, 2], '&&': [3, 4],
  '==': [5, 6], '!=': [5, 6], '<': [7, 8], '>': [7, 8], '<=': [7, 8], '>=': [7, 8],
  '+': [9, 10], '-': [9, 10], '*': [11, 12], '/': [11, 12], '%': [11, 12],
  '^': [16, 15], // right-assoc, binds tighter than unary minus on its left operand
};

const MAX_DEPTH = 40;

function parse(src: string): Node {
  const toks = lex(src);
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];

  const expr = (minBp: number, depth: number): Node => {
    if (depth > MAX_DEPTH) throw new ExprError('That formula is nested too deeply', peek().p);
    const t = next();
    let lhs: Node;
    if (t.k === 'num') lhs = { t: 'num', v: t.v };
    else if (t.k === 'id') {
      if (peek().k === 'op' && (peek() as any).v === '(') {
        next();
        const args: Node[] = [];
        if (!(peek().k === 'op' && (peek() as any).v === ')')) {
          for (;;) {
            args.push(expr(0, depth + 1));
            const s = next();
            if (s.k === 'op' && s.v === ',') continue;
            if (s.k === 'op' && s.v === ')') break;
            throw new ExprError('I expected "," or ")" here', s.p);
          }
        } else next();
        lhs = { t: 'call', name: t.v, args, p: t.p };
      } else lhs = { t: 'var', name: t.v, p: t.p };
    } else if (t.k === 'op' && t.v === '(') {
      lhs = expr(0, depth + 1);
      const c = next();
      if (!(c.k === 'op' && c.v === ')')) throw new ExprError('I expected ")" here', c.p);
    } else if (t.k === 'op' && (t.v === '-' || t.v === '+' || t.v === '!')) {
      const a = expr(13, depth + 1);
      lhs = t.v === '+' ? a : { t: 'un', op: t.v, a };
    } else {
      throw new ExprError(t.k === 'end' ? 'The formula ends too soon' : `I did not expect "${(t as any).v}" here`, t.p);
    }
    for (;;) {
      const o = peek();
      if (o.k !== 'op') break;
      if (o.v === '?') {
        if (0 < minBp) break;
        next();
        const a = expr(0, depth + 1);
        const c = next();
        if (!(c.k === 'op' && c.v === ':')) throw new ExprError('I expected ":" in the ? : choice', c.p);
        const b = expr(0, depth + 1);
        lhs = { t: 'tern', c: lhs, a, b };
        continue;
      }
      const bp = BP[o.v];
      if (!bp || bp[0] < minBp) break;
      next();
      const rhs = expr(bp[1], depth + 1);
      lhs = { t: 'bin', op: o.v, a: lhs, b: rhs };
    }
    return lhs;
  };

  const ast = expr(0, 0);
  const rest = peek();
  if (rest.k !== 'end') throw new ExprError(`I did not expect "${(rest as any).v}" here`, rest.p);
  return ast;
}

// ---------- friendly errors ----------

function lev(a: string, b: string): number {
  const d: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

function suggest(name: string, known: string[]): string {
  let best = '', bd = 3;
  for (const k of known) {
    const d = lev(name.toLowerCase(), k.toLowerCase());
    if (d < bd) { bd = d; best = k; }
  }
  return best ? ` Did you mean "${best}"?` : '';
}

// ---------- compile ----------

export type Env = Record<string, number>;
export interface Compiled {
  src: string;
  ok: boolean;
  error?: string;
  errorPos?: number;
  fn: (env: Env) => number;
  vars: string[];
}

const cache = new Map<string, Compiled>();
const bad = (src: string, e: ExprError): Compiled => ({ src, ok: false, error: e.message, errorPos: e.pos, fn: () => 0, vars: [] });

export function compile(src: string, extraVars: string[] = []): Compiled {
  const key = extraVars.length ? src + '\u0000' + extraVars.join(',') : src;
  const hit = cache.get(key);
  if (hit) return hit;
  if (src.length > 400) {
    const r = bad(src, new ExprError('That formula is too long (max 400 characters)', 400));
    return r;
  }
  let res: Compiled;
  try {
    const ast = parse(src);
    const used = new Set<string>();
    const known = [...Object.keys(VARIABLES), ...Object.keys(CONSTANTS), ...extraVars];
    const gen = (n: Node): ((e: Env) => number) => {
      switch (n.t) {
        case 'num': { const v = n.v; return () => v; }
        case 'var': {
          const name = n.name;
          if (name in CONSTANTS) { const v = CONSTANTS[name]; return () => v; }
          if (!(name in VARIABLES) && !extraVars.includes(name)) {
            if (name in FUNCTIONS) throw new ExprError(`"${name}" needs brackets, like ${name}(…)`, n.p);
            throw new ExprError(`I don't know "${name}".${suggest(name, [...known, ...Object.keys(FUNCTIONS)])}`, n.p);
          }
          used.add(name);
          return (e) => e[name] ?? 0;
        }
        case 'un': {
          const a = gen(n.a);
          return n.op === '-' ? (e) => -a(e) : (e) => (a(e) ? 0 : 1);
        }
        case 'tern': {
          const c = gen(n.c), a = gen(n.a), b = gen(n.b);
          return (e) => (c(e) ? a(e) : b(e));
        }
        case 'bin': {
          const a = gen(n.a), b = gen(n.b);
          switch (n.op) {
            case '+': return (e) => a(e) + b(e);
            case '-': return (e) => a(e) - b(e);
            case '*': return (e) => a(e) * b(e);
            case '/': return (e) => { const d = b(e); return d === 0 ? 0 : a(e) / d; };
            case '%': return (e) => { const d = b(e); return d === 0 ? 0 : a(e) - d * Math.floor(a(e) / d); };
            case '^': return (e) => { const r = Math.pow(a(e), b(e)); return Number.isFinite(r) ? r : 0; };
            case '<': return (e) => (a(e) < b(e) ? 1 : 0);
            case '>': return (e) => (a(e) > b(e) ? 1 : 0);
            case '<=': return (e) => (a(e) <= b(e) ? 1 : 0);
            case '>=': return (e) => (a(e) >= b(e) ? 1 : 0);
            case '==': return (e) => (a(e) === b(e) ? 1 : 0);
            case '!=': return (e) => (a(e) !== b(e) ? 1 : 0);
            case '&&': return (e) => (a(e) && b(e) ? 1 : 0);
            case '||': return (e) => (a(e) || b(e) ? 1 : 0);
          }
          throw new ExprError('unknown operator', 0);
        }
        case 'call': {
          const f = FUNCTIONS[n.name];
          if (!f) throw new ExprError(`I don't know the function "${n.name}".${suggest(n.name, Object.keys(FUNCTIONS))}`, n.p);
          if (n.args.length !== f.args) throw new ExprError(`${n.name}() needs ${f.args} number${f.args > 1 ? 's' : ''}, but got ${n.args.length}`, n.p);
          const args = n.args.map(gen);
          const fn = f.fn;
          if (args.length === 1) { const [a] = args; return (e) => safe(fn(a(e))); }
          if (args.length === 2) { const [a, b] = args; return (e) => safe(fn(a(e), b(e))); }
          const [a, b, c] = args;
          return (e) => safe(fn(a(e), b(e), c(e)));
        }
      }
    };
    const fn = gen(ast);
    res = { src, ok: true, fn: (e) => safe(fn(e)), vars: [...used] };
  } catch (err) {
    if (err instanceof ExprError) res = bad(src, err);
    else throw err;
  }
  if (cache.size > 500) cache.clear();
  cache.set(key, res);
  return res;
}

const safe = (x: number) => (Number.isFinite(x) ? x : 0);

/** Convenience: evaluate once. */
export function evalExpr(src: string, env: Env = {}): number {
  return compile(src).fn(env);
}
