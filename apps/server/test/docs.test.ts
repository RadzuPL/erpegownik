import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('documentation stays in step with the code', () => {
  const xml = read('unraid/chronomancer.xml').trimEnd();

  for (const lang of ['en', 'pl']) {
    it(`the Unraid command in docs/${lang}/deployment.md creates exactly unraid/chronomancer.xml`, () => {
      const doc = read(`docs/${lang}/deployment.md`);
      assert.ok(doc.includes(`<<'EOF'\n${xml}\nEOF\n`), 'the pasted XML differs from unraid/chronomancer.xml: copy the file again');
    });
  }

  it('the Unraid template names every environment variable the server reads', () => {
    const config = read('apps/server/src/config.ts');
    const used = new Set([...config.matchAll(/env\.([A-Z_]+)/g)].map((m) => m[1]!));
    used.add('PUID');
    used.add('PGID');
    // These are image defaults, not something a user has to set in the template.
    for (const internal of ['HOST', 'PORT', 'DATA_DIR', 'WEB_DIR', 'TEMPLATES_DIR', 'APP_VERSION']) used.delete(internal);
    const missing = [...used].filter((name) => !xml.includes(`Target="${name}"`));
    assert.deepEqual(missing, [], 'add these to unraid/chronomancer.xml (and to the command in the deployment docs)');
  });

  it('every environment variable is described in the configuration docs', () => {
    const config = read('apps/server/src/config.ts');
    const used = new Set([...config.matchAll(/env\.([A-Z_]+)/g)].map((m) => m[1]!));
    for (const file of ['docs/en/configuration.md', 'docs/pl/configuration.md']) {
      const doc = read(file);
      const missing = [...used].filter((name) => !doc.includes(name));
      assert.deepEqual(missing, [], `${file} does not mention these variables`);
    }
  });
});
