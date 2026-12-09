import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadConfig, processor } from '../src/config.js';
import { legalDoc } from '../../web/src/legal.js';

const section4 = (lang: 'pl' | 'en', proxy?: string, mail?: string) => {
  const doc = legalDoc('privacy', lang, { name: 'X', email: 'x@example.com', proxy, mail });
  const s = doc.sections.find((x) => x.id === (lang === 'pl' ? 'odbiorcy' : 'recipients'))!;
  return (s.blocks.find((b) => Array.isArray(b)) as string[]).join('\n');
};

describe('the processors named on the privacy page', () => {
  it('default to Cloudflare and Google when nothing is set', () => {
    const c = loadConfig({});
    assert.equal(c.operator.proxy, 'cloudflare');
    assert.equal(c.operator.mail, 'google');
    for (const lang of ['pl', 'en'] as const) {
      assert.match(section4(lang, c.operator.proxy, c.operator.mail), /^Cloudflare — /m);
      assert.match(section4(lang, c.operator.proxy, c.operator.mail), /^Google \((poczta|mail)\) — /m);
    }
    // An old client config without the fields reads the same.
    assert.equal(section4('pl'), section4('pl', 'cloudflare', 'google'));
  });

  it('take none, a known key in any case, or a provider name', () => {
    assert.equal(processor('  NONE ', 'google'), 'none');
    assert.equal(processor('Google', 'none'), 'google');
    assert.equal(processor('', 'cloudflare'), 'cloudflare');
    assert.equal(processor('  nginx   on  a VPS ', 'cloudflare'), 'nginx on a VPS');
    assert.equal(processor('x'.repeat(200), 'cloudflare').length, 80);
    const text = section4('en', 'none', 'Mailgun');
    assert.doesNotMatch(text, /Cloudflare/);
    assert.match(text, /^Mailgun \(mail\) — .*mail server of Mailgun/m);
    assert.doesNotMatch(section4('pl', 'Caddy', 'none'), /poczta\)/);
    assert.match(section4('pl', 'Caddy', 'none'), /^Caddy — serwis jest udostępniany w Internecie przez Caddy/m);
  });
});
