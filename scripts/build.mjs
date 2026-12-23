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
  // the pictures of the start page are imported by the code, so their names carry a hash like the script's and they are cached for good
  loader: { '.webp': 'file' },
  assetNames: '[name]-[hash]',
  publicPath: '/assets',
  // the fonts are plain files next to index.html, named in the stylesheet by their address
  external: ['/fonts/*'],
  metafile: true,
  logLevel: 'info',
});

const outputs = Object.keys(web.metafile.outputs).map((p) => p.split('/').pop());
const js = outputs.find((f) => f.endsWith('.js'));
const css = outputs.find((f) => f.endsWith('.css'));
if (!js || !css) throw new Error(`web build produced unexpected files: ${outputs.join(', ')}`);

// The logo (a cardboard box with the things of a game): large, small with heavier lines, and a simplified one that is also the tab icon. The name is outlines, so no font is needed
for (const f of ['logo-mark.webp', 'logo-small.webp', 'logo-icon.png', 'wordmark.svg', 'wordmark-ink.svg']) copyFileSync(join(root, 'apps/web/public', f), join(webOut, f));
mkdirSync(join(webOut, 'fonts'), { recursive: true });
for (const f of readdirSync(join(root, 'apps/web/public/fonts'))) copyFileSync(join(root, 'apps/web/public/fonts', f), join(webOut, 'fonts', f));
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
<title>Erpegownik</title>
<link rel="icon" href="/logo-icon.png" type="image/png">
<link rel="apple-touch-icon" href="/logo-icon.png">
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
