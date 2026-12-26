import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, parse, ModelError, LIMITS } from '../src/expr.mjs';

const ev = (src, vars = {}, random = false) => {
  const R = { p: [], s: [], tick: 0, hour: 0, day: 0, rng: () => 0.25 };
  const names = Object.keys(vars);
  const f = compile(src, {
    random,
    lookup: (n) => {
      if (n in vars) return () => vars[n];
      return undefined;
    },
  });
  return f(R);
};

test('precedence and associativity', () => {
  assert.equal(ev('1 + 2 * 3'), 7);
  assert.equal(ev('(1 + 2) * 3'), 9);
  assert.equal(ev('2 ** 3 ** 2'), 512); // right-associative
  assert.equal(ev('-2 ** 2'), -4); // power binds tighter than unary minus
  assert.equal(ev('10 % 4 + 1'), 3);
  assert.equal(ev('1 < 2 && 2 < 3'), 1);
  assert.equal(ev('!0 || 0'), 1);
});

test('ternary, comparisons and the if() function', () => {
  assert.equal(ev('x > 1 ? 10 : 20', { x: 2 }), 10);
  assert.equal(ev('x > 1 ? 10 : 20', { x: 0 }), 20);
  assert.equal(ev('if(x == 3, 1, 0)', { x: 3 }), 1);
  // if() is lazy: the untaken branch never runs, so a division by zero there is harmless
  assert.equal(ev('if(1, 5, 1 / 0)'), 5);
});

test('whitelisted functions and their arity', () => {
  assert.equal(ev('floor(7.9) + ceil(0.1) + round(2.5)'), 7 + 1 + 3);
  assert.equal(ev('clamp(15, 0, 10)'), 10);
  assert.equal(ev('pow(2, 10)'), 1024);
  assert.equal(ev('min(3, 1, 2)'), 1);
  assert.equal(ev('rand() + 1', {}, true), 1.25);
  assert.throws(() => compile('floor(1, 2)', { lookup: () => undefined }), ModelError);
  assert.throws(() => compile('nope(1)', { lookup: () => undefined }), /unknown function "nope"/);
});

test('random functions are refused where they are not allowed', () => {
  assert.throws(() => compile('rand()', { random: false, lookup: () => undefined }), /not allowed in params or derived/);
});

test('member access, indexing, strings and assignment are rejected', () => {
  for (const bad of ['a.b', 'a[0]', '"text"', 'x = 1', 'a; b', 'constructor.constructor("x")', '`t`']) {
    assert.throws(() => parse(bad), ModelError, bad);
  }
});

test('unknown names are errors, not undefined', () => {
  assert.throws(() => compile('missing + 1', { lookup: () => undefined }), /unknown name "missing"/);
});

test('length and nesting limits', () => {
  assert.throws(() => parse('1+'.repeat(300) + '1'), /longer than/);
  const deep = '('.repeat(LIMITS.exprDepth + 5) + '1' + ')'.repeat(LIMITS.exprDepth + 5);
  assert.throws(() => parse(deep), /nested deeper/);
});

test('empty and unbalanced input fail with a readable message', () => {
  assert.throws(() => parse('   '), /empty/);
  assert.throws(() => parse('(1 + 2'), /expected "\)"/);
  assert.throws(() => parse('1 2'), /unexpected/);
});

test('inherited object names are not functions', () => {
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    assert.throws(() => compile(`${name}(1)`, { lookup: () => undefined }), /unknown function/, name);
  }
});
