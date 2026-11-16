import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildFor, damageBonusFor, moveFor, wealthFor } from '../src/rules/coc7';

describe('coc7 build and damage bonus (STR+SIZ)', () => {
  const cases: Array<[number, number, string]> = [
    [2, -2, '-2'],
    [64, -2, '-2'],
    [65, -1, '-1'],
    [84, -1, '-1'],
    [85, 0, '0'],
    [124, 0, '0'],
    [125, 1, '+1D4'],
    [164, 1, '+1D4'],
    [165, 2, '+1D6'],
    [204, 2, '+1D6'],
    [205, 3, '+2D6'],
    [284, 3, '+2D6'],
    [285, 4, '+3D6'],
  ];
  for (const [sum, build, db] of cases) {
    it(`STR+SIZ=${sum} → build ${build}, bonus ${db}`, () => {
      assert.equal(buildFor(sum), build);
      assert.equal(damageBonusFor(sum), db);
    });
  }
});

describe('coc7 move', () => {
  it('depends on STR/DEX relative to SIZ', () => {
    assert.equal(moveFor(40, 40, 60, null), 7);
    assert.equal(moveFor(70, 70, 60, null), 9);
    assert.equal(moveFor(70, 50, 60, null), 8);
    assert.equal(moveFor(60, 60, 60, null), 8);
  });
  it('drops by one per decade over 39', () => {
    assert.equal(moveFor(70, 70, 60, 39), 9);
    assert.equal(moveFor(70, 70, 60, 40), 8);
    assert.equal(moveFor(70, 70, 60, 49), 8);
    assert.equal(moveFor(70, 70, 60, 50), 7);
    assert.equal(moveFor(70, 70, 60, 60), 6);
    assert.equal(moveFor(70, 70, 60, 79), 5);
    assert.equal(moveFor(70, 70, 60, 80), 4);
    assert.equal(moveFor(70, 70, 60, 85), 4);
  });
  it('the age penalty stops at 5 (the book lists ages up to 90)', () => {
    assert.equal(moveFor(70, 70, 60, 90), 4);
    assert.equal(moveFor(70, 70, 60, 99), 4);
    assert.equal(moveFor(40, 40, 60, 90), 2);
  });
});

describe('coc7 Table II: cash and assets (p. 50)', () => {
  const modern: Array<[number, number, number, number]> = [
    // credit rating, cash, assets, spending level
    [0, 10, 0, 10],
    [1, 20, 200, 40],
    [9, 180, 1_800, 40],
    [10, 400, 10_000, 200],
    [49, 1_960, 49_000, 200],
    [50, 5_000, 500_000, 1_000],
    [89, 8_900, 890_000, 1_000],
    [90, 36_000, 3_600_000, 5_000],
    [98, 39_200, 3_920_000, 5_000],
    [99, 1_000_000, 100_000_000, 100_000],
  ];
  for (const [cr, cash, assets, spending] of modern) {
    it(`modern, credit rating ${cr}`, () => {
      assert.deepEqual(wealthFor(cr, 'modern'), { cash, assets, spending });
    });
  }
  it('1920s table', () => {
    assert.deepEqual(wealthFor(0, 'classic'), { cash: 0.5, assets: 0, spending: 0.5 });
    assert.deepEqual(wealthFor(9, 'classic'), { cash: 9, assets: 90, spending: 2 });
    assert.deepEqual(wealthFor(10, 'classic'), { cash: 20, assets: 500, spending: 10 });
    assert.deepEqual(wealthFor(49, 'classic'), { cash: 98, assets: 2_450, spending: 10 });
    assert.deepEqual(wealthFor(50, 'classic'), { cash: 250, assets: 25_000, spending: 50 });
    assert.deepEqual(wealthFor(89, 'classic'), { cash: 445, assets: 44_500, spending: 50 });
    assert.deepEqual(wealthFor(90, 'classic'), { cash: 1_800, assets: 180_000, spending: 250 });
    assert.deepEqual(wealthFor(98, 'classic'), { cash: 1_960, assets: 196_000, spending: 250 });
    assert.deepEqual(wealthFor(99, 'classic'), { cash: 50_000, assets: 5_000_000, spending: 5_000 });
  });
});
