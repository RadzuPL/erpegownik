import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { activationMail, resetMail } from '../src/mailer';

const LINK = 'https://erpegownik.example/reset?token=abc_DEF-123';

describe('mails', () => {
  for (const locale of ['pl', 'en'] as const) {
    for (const [name, make] of [
      ['activation', activationMail],
      ['reset', resetMail],
    ] as const) {
      it(`${name} (${locale}) has an HTML part and a plain text part with the same link`, () => {
        const m = make(locale, 'ktos@example.test', LINK);
        assert.deepEqual(Object.keys(m).sort(), ['html', 'subject', 'text', 'to']);
        // the plain part: the link alone on its line, nothing of the markup
        assert.deepEqual(m.text.split('\n').filter((l) => l.includes(LINK)), [`→ ${LINK}`]);
        assert.ok(!/<[a-z/]/i.test(m.text));
        assert.ok(m.text.includes('ktos@example.test'));
        // the HTML part: a button with the link, the same link spelled out, the language, the address
        assert.ok(m.html.startsWith('<!doctype html>'));
        assert.ok(m.html.includes(`<html lang="${locale}">`));
        assert.equal(m.html.split(`href="${LINK}"`).length - 1, 2, 'the button and the spelled-out address');
        assert.ok(m.html.includes('<strong>ktos@example.test</strong>'));
        // it must not load anything from anywhere: no pictures, no scripts, no remote styles
        assert.ok(!/<(img|script|link|iframe|style)\b/i.test(m.html));
        assert.ok(!/url\(|@import/i.test(m.html));
      });
    }
  }

  it('the preview line for a mail list is a sentence, not decoration', () => {
    const m = resetMail('pl', 'ktos@example.test', LINK);
    const hidden = /display:none[^>]*>([^<]*)</.exec(m.html)?.[1] ?? '';
    assert.ok(hidden.startsWith('Ustaw nowe hasło do konta.'), hidden.slice(0, 80));
  });

  it('what is typed in the address cannot become markup or a replace pattern', () => {
    const m = resetMail('en', 'a"><img src=x>$&@example.test', LINK);
    assert.ok(!m.html.includes('<img'));
    assert.ok(m.html.includes('a&quot;&gt;&lt;img src=x&gt;$&amp;@example.test'), 'escaped, and the $& kept as typed');
    const l = activationMail('en', 'x@example.test', 'https://e.test/a?x=1&y="2"');
    assert.ok(l.html.includes('href="https://e.test/a?x=1&amp;y=&quot;2&quot;"'));
  });

  it('the token can be read back by the test helper pattern', () => {
    assert.equal(resetMail('pl', 'ktos@example.test', LINK).text.match(/token=([^\s&]+)/)?.[1], 'abc_DEF-123');
  });
});
