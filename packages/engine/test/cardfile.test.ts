import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CARD_FILE_FORMAT, CARD_FILE_VERSION, makeCardFile, parseCardFile } from '../src/cardfile';

const parts = {
  appVersion: '0.7.5',
  template: { id: 'coc7-modern', version: 1 },
  name: 'Harvey',
  values: { name: 'Harvey', str: 50 },
  rules: { spendLuck: true, maxDice: 1 as const, explodeTens: false },
  now: new Date('2026-11-03T10:00:00Z'),
};

describe('the card file', () => {
  it('is written with a format, a version and no notes unless they are given', () => {
    const file = makeCardFile(parts);
    assert.equal(file.format, CARD_FILE_FORMAT);
    assert.equal(file.formatVersion, CARD_FILE_VERSION);
    assert.equal(file.exportedAt, '2026-11-03T10:00:00.000Z');
    assert.equal('notes' in file, false);
    assert.equal('picture' in file, false);
    assert.deepEqual(makeCardFile({ ...parts, notes: [] }).notes, []);
  });

  it('reads what it wrote, through JSON', () => {
    const notes = [{ title: 'a', body: 'b', createdAt: '2026-11-02T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' }];
    const wrote = makeCardFile({ ...parts, notes, picture: { mime: 'image/png', data: 'AAAA' } });
    const read = parseCardFile(JSON.parse(JSON.stringify(wrote)));
    assert.equal(read.ok, true);
    if (read.ok) assert.deepEqual(read.file, wrote);
  });

  it('still reads a file written under the old name of the app (Charmancer), and writes only the new one', () => {
    const wrote = JSON.parse(JSON.stringify(makeCardFile(parts)));
    assert.equal(wrote.format, 'erpegownik-card');
    const old = parseCardFile({ ...wrote, format: 'charmancer-card' });
    assert.equal(old.ok, true);
    if (old.ok) assert.equal(old.file.values['name'], 'Harvey');
    assert.equal(parseCardFile({ ...wrote, format: 'chronomancer-export' }).ok, false);
  });

  it('says what is wrong with what it cannot read', () => {
    const good = JSON.parse(JSON.stringify(makeCardFile(parts)));
    const code = (x: unknown) => {
      const r = parseCardFile(x);
      return r.ok ? 'ok' : r.error;
    };
    assert.equal(code(null), 'invalid_import');
    assert.equal(code([]), 'invalid_import');
    assert.equal(code('text'), 'invalid_import');
    assert.equal(code({ ...good, format: 'other' }), 'invalid_import');
    assert.equal(code({ ...good, formatVersion: CARD_FILE_VERSION + 1 }), 'unsupported_format');
    assert.equal(code({ ...good, formatVersion: 0 }), 'invalid_import');
    assert.equal(code({ ...good, values: [] }), 'invalid_import');
    assert.equal(code({ ...good, rules: { spendLuck: 'yes' } }), 'invalid_import');
    assert.equal(code({ ...good, notes: [{ title: 'x'.repeat(101), body: '' }] }), 'invalid_note');
  });

  it('ignores what it does not know, so that an id or an owner in the file go nowhere', () => {
    const good = JSON.parse(JSON.stringify(makeCardFile(parts)));
    const r = parseCardFile({ ...good, id: 'x', ownerId: 'y', settings: { roll: { mode: 'discord' } } });
    assert.equal(r.ok, true);
    if (r.ok) assert.deepEqual(Object.keys(r.file).sort(), Object.keys(good).sort());
  });
});
