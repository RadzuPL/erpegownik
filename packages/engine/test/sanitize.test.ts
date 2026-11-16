import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { characterName, sanitizeValues, templateSchema } from '../src';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../templates/coc7');
const template = templateSchema.parse(JSON.parse(readFileSync(join(dir, 'modern.json'), 'utf8')));

describe('ticks of the development phase', () => {
  it('stores a set tick of a skill that has one, and nothing else', () => {
    const { values, errors } = sanitizeValues(template, {
      sk_listen_used: true,
      sk_spot_hidden_used: false,
      sk_mythos_used: true, // no tick box on Cthulhu Mythos (Keeper's Book p. 106)
      sk_credit_rating_used: true, // nor on Credit Rating
      str_used: true,
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, { sk_listen_used: true });
  });

  it('refuses a tick that is not true or false', () => {
    assert.equal(sanitizeValues(template, { sk_listen_used: 'yes' }).errors.length, 1);
  });

  it('every skill but Mythos and Credit Rating has a tick box', () => {
    const skills = template.sections.flatMap((s) => s.fields).filter((f) => f.type === 'skill');
    const without = skills.filter((f) => f.type === 'skill' && !f.mark).map((f) => f.id).sort();
    assert.deepEqual(without, ['sk_credit_rating', 'sk_mythos']);
  });
});

describe('sanitizeValues', () => {
  it('keeps known inputs and drops everything else', () => {
    const { values, errors } = sanitizeValues(template, {
      name: 'Harvey Walters',
      str: 55,
      hp_max: 14,
      build: 3,
      __proto__: { x: 1 },
      unknown_field: 'x',
      major_wound: true,
      insanity_temporary: false,
      description: '',
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, { name: 'Harvey Walters', str: 55, hp_max: 14, major_wound: true });
    assert.equal(characterName(values), 'Harvey Walters');
  });

  it('clamps and rounds numbers', () => {
    const { values } = sanitizeValues(template, { str: 1e9, dex: -4, pow: 55.6, luck: 120 });
    assert.deepEqual(values, { str: 999, dex: 0, pow: 56, luck: 99 });
  });

  it('Appearance and Education cannot exceed 99 (book pp. 36, 41); other characteristics may', () => {
    const { values } = sanitizeValues(template, { app: 150, edu: 120, str: 150, pow: 140 });
    assert.deepEqual(values, { app: 99, edu: 99, str: 150, pow: 140 });
  });

  it('reports wrong types', () => {
    const { errors } = sanitizeValues(template, { str: '55', name: 12, major_wound: 'yes', weapons: 'x' });
    assert.equal(errors.length, 4);
    assert.ok(sanitizeValues(template, 'nope').errors.length === 1);
    assert.ok(sanitizeValues(template, [1]).errors.length === 1);
  });

  it('cleans tables: ignores computed cells, unknown columns and empty rows', () => {
    const { values, errors } = sanitizeValues(template, {
      weapons: [
        { weapon: 'Colt', normal: 60, hard: 30, damage: '1D10', evil: 'x' },
        { weapon: '' },
        {},
      ],
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(values, { weapons: [{ weapon: 'Colt', normal: 60, damage: '1D10' }] });
  });

  it('limits sizes', () => {
    assert.equal(sanitizeValues(template, { name: 'x'.repeat(501) }).errors.length, 1);
    assert.equal(sanitizeValues(template, { description: 'x'.repeat(20_001) }).errors.length, 1);
    const rows = Array.from({ length: 101 }, () => ({ weapon: 'a' }));
    assert.equal(sanitizeValues(template, { weapons: rows }).errors.length, 1);
  });
});
