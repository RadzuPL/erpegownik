// Builds the web app (dist/web) and the server bundle (dist/server.mjs).
// Only esbuild is needed: no Vite, no framework CLI.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const webOut = join(dist, 'web');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(webOut, 'assets'), { recursive: true });

// ---- web ----
const web = await build({
  entryPoints: [join(root, 'apps/web/src/main.tsx')],
  outdir: join(webOut, 'assets'),
  entryNames: '[name]-[hash]',
  bundle: true,
  minify: true,
  sourcemap: false,
  format: 'esm',
  target: ['es2022', 'chrome110', 'firefox110', 'safari16'],
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  metafile: true,
  logLevel: 'info',
});

const outputs = Object.keys(web.metafile.outputs).map((p) => p.split('/').pop());
const js = outputs.find((f) => f.endsWith('.js'));
const css = outputs.find((f) => f.endsWith('.css'));
if (!js || !css) throw new Error(`web build produced unexpected files: ${outputs.join(', ')}`);

const favicon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0d1114"/>' +
  '<circle cx="32" cy="32" r="18" fill="none" stroke="#a68d3c" stroke-width="6"/>' +
  '<path d="M32 21v11l7 5" fill="none" stroke="#a68d3c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
writeFileSync(join(webOut, 'favicon.svg'), favicon);
// The theme script is a plain file next to index.html: it must run before the page is drawn (the CSP has no inline scripts)
copyFileSync(join(root, 'apps/web/public/theme.js'), join(webOut, 'theme.js'));

writeFileSync(
  join(webOut, 'index.html'),
  `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>Chronomancer</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/${css}">
<script src="/theme.js"></script>
</head>
<body>
<div id="root"></div>
<script type="module" src="/assets/${js}"></script>
</body>
</html>
`,
);

// ---- server ----
await build({
  entryPoints: [join(root, 'apps/server/src/index.ts')],
  outfile: join(dist, 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // nodemailer is the only runtime dependency; it is loaded lazily and installed next to the bundle.
  external: ['nodemailer'],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});

console.log('\nbuilt:', readdirSync(dist).join(', '));
