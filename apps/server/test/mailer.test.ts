import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activationMail, resetMail } from '../src/mailer';

const LINK = 'https://erpegownik.example/reset?token=abc_DEF-123';

describe('mail text', () => {
  for (const locale of ['pl', 'en'] as const) {
    for (const [name, make] of [
      ['activation', activationMail],
      ['reset', resetMail],
    ] as const) {
      it(`${name} (${locale}) is plain text with the link on a line of its own`, () => {
        const m = make(locale, 'ktos@example.test', LINK);
        assert.deepEqual(Object.keys(m).sort(), ['subject', 'text', 'to'], 'no HTML part');
        assert.ok(m.text.startsWith('ERPEGOWNIK\n'));
        assert.ok(m.text.endsWith('Erpegownik · by Radzu\n'));
        const linkLines = m.text.split('\n').filter((l) => l.includes(LINK));
        assert.deepEqual(linkLines, [`→ ${LINK}`], 'the link appears once, alone on its line');
        assert.ok(!/<[a-z/]/i.test(m.text), 'no markup');
        assert.ok(m.text.split('\n').every((l) => l.length <= 100), 'no very long lines apart from the link');
      });
    }
  }

  it('the token can be read back by the test helper pattern', () => {
    const m = resetMail('pl', 'ktos@example.test', LINK);
    assert.equal(m.text.match(/token=([^\s&]+)/)?.[1], 'abc_DEF-123');
  });
});
