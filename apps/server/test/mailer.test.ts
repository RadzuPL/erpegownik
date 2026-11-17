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
        assert.deepEqual(Object.keys(m).sort(), ['html', 'images', 'subject', 'text', 'to']);
        // the plain part: the link alone on its line, nothing of the markup
        assert.deepEqual(m.text.split('\n').filter((l) => l.includes(LINK)), [`→ ${LINK}`]);
        assert.ok(!/<[a-z/]/i.test(m.text));
        assert.ok(m.text.includes('ktos@example.test'));
        // the HTML part: a button with the link, the same link spelled out, the language, the address
        assert.ok(m.html.startsWith('<!doctype html>'));
        assert.ok(m.html.includes(`<html lang="${locale}">`));
        assert.equal(m.html.split(`href="${LINK}"`).length - 1, 2, 'the button and the spelled-out address');
        assert.ok(m.html.includes('>ktos@example.test</a>'), 'the address is a link of its own, so that Gmail does not paint it blue');
        // it must not load anything from anywhere: the one picture is the logo and travels inside the message
        assert.deepEqual([...m.html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)].map((x) => x[1]), ['cid:logo@erpegownik']);
        assert.ok(!/<(script|link|iframe|style)\b/i.test(m.html));
        assert.ok(!/https?:\/\/[^"' ]*\.(png|jpe?g|gif|svg|webp)/i.test(m.html));
        assert.equal(m.images.length, 1);
        assert.equal(m.images[0]!.cid, 'logo@erpegownik');
        assert.equal(m.images[0]!.contentType, 'image/png');
        assert.deepEqual([...m.images[0]!.content.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'a PNG');
        assert.ok(m.images[0]!.content.length < 40_000);
        assert.ok(!/url\(|@import/i.test(m.html));
      });
    }
  }

  it('the preview line for a mail list is a sentence, not decoration', () => {
    const m = resetMail('pl', 'ktos@example.test', LINK);
    const hidden = /display:none[^>]*>([^<]*)</.exec(m.html)?.[1] ?? '';
    assert.ok(hidden.startsWith('Kliknij w link, aby ustawić nowe hasło.'), hidden.slice(0, 80));
  });

  it('what is typed in the address cannot become markup or a replace pattern', () => {
    const m = resetMail('en', 'a"><img src=x>$&@example.test', LINK);
    assert.equal(m.html.split('<img').length - 1, 1, 'only the logo');
    assert.ok(m.html.includes('>a&quot;&gt;&lt;img src=x&gt;$&amp;@example.test</a>'), 'escaped, and the $& kept as typed');
    const l = activationMail('en', 'x@example.test', 'https://e.test/a?x=1&y="2"');
    assert.ok(l.html.includes('href="https://e.test/a?x=1&amp;y=&quot;2&quot;"'));
  });

  it('the words are the plain ones a person would write', () => {
    const pl = resetMail('pl', 'ktos@example.test', LINK);
    assert.equal(pl.subject, 'Reset hasła w Erpegowniku');
    // no gendered verbs ("prosiłeś") and no stiff phrases
    assert.ok(!/(prosiłeś|zakładałeś|poproszono|Dostaliśmy)/.test(pl.text));
    assert.ok(activationMail('pl', 'ktos@example.test', LINK).text.includes('Witaj w Erpegowniku!'));
    assert.equal(resetMail('en', 'ktos@example.test', LINK).subject, 'Reset your Erpegownik password');
  });

  it('the token can be read back by the test helper pattern', () => {
    assert.equal(resetMail('pl', 'ktos@example.test', LINK).text.match(/token=([^\s&]+)/)?.[1], 'abc_DEF-123');
  });
});
