import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { builtins, evaluate, ExprError, parseExpr, type Val } from '../src/expr';

const run = (src: string, vars: Record<string, Val> = {}) =>
  evaluate(parseExpr(src), {
    get: (n) => (n in vars ? (vars[n] as Val) : null),
    fn: (n) => builtins[n],
  });

describe('expression language', () => {
  it('does arithmetic with precedence', () => {
    assert.equal(run('2 + 3 * 4'), 14);
    assert.equal(run('(2 + 3) * 4'), 20);
    assert.equal(run('10 - 2 - 3'), 5);
    assert.equal(run('-3 + 5'), 2);
    assert.equal(run('7 % 4'), 3);
  });

  it('floors halves and fifths like the rulebook', () => {
    assert.equal(run('floor(x / 2)', { x: 55 }), 27);
    assert.equal(run('floor(x / 5)', { x: 55 }), 11);
  });

  it('propagates null (empty fields)', () => {
    assert.equal(run('floor((con + siz) / 10)', { con: 50 }), null);
    assert.equal(run('con + 1'), null);
    assert.equal(run('1 / 0'), null);
  });

  it('supports coalesce, min, max', () => {
    assert.equal(run('coalesce(a, b, 3)', { b: 7 }), 7);
    assert.equal(run('coalesce(a, b)'), null);
    assert.equal(run('max(1, 5, 3)'), 5);
    assert.equal(run('min(4, 2)'), 2);
    assert.equal(run('99 - coalesce(m, 0)'), 99);
  });

  it('evaluates if() lazily and handles comparisons', () => {
    assert.equal(run('if(a > 3, 10, 20)', { a: 5 }), 10);
    assert.equal(run('if(a > 3, 10, 20)', { a: 1 }), 20);
    assert.equal(run('if(a > 3, 10, 20)'), null);
    assert.equal(run('a == 2 && b != 3', { a: 2, b: 4 }), true);
  });

  it('rejects bad input without executing anything', () => {
    for (const bad of ['1 +', 'process.exit(1)', 'foo(1)', '"a" + 1', '', '(1', 'a b']) {
      assert.throws(() => run(bad), ExprError, `should reject: ${bad}`);
    }
  });
});
