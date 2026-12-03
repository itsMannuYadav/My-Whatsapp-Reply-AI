/**
 * Builds the extension into dist/ (load it via chrome://extensions → "Load unpacked").
 *
 *   node scripts/build.ts            production build (minified, no source maps)
 *   node scripts/build.ts --dev      development build (source maps)
 *   node scripts/build.ts --watch    rebuild scripts/styles on change
 *   node scripts/build.ts --e2e      test build in dist-e2e/ (panel shadow root left open for Playwright)
 *
 * Each surface is bundled by esbuild into a single self-contained file; no code is ever loaded
 * from the network (Chrome Web Store "no remote code" policy).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as esbuild from 'esbuild';

const ROOT = join(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));
const dev = args.has('--dev');
const e2e = args.has('--e2e');
const DIST = join(ROOT, e2e ? 'dist-e2e' : 'dist');
const watch = args.has('--watch');

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };

const scripts: Record<string, string> = {
  background: 'src/background/service-worker.ts',
  content: 'src/content/index.ts',
  popup: 'src/pages/popup/popup.ts',
  options: 'src/pages/options/options.ts',
  welcome: 'src/pages/welcome/welcome.ts',
};

const styles: Record<string, string> = {
  popup: 'src/pages/popup/popup.css',
  options: 'src/pages/options/options.css',
  welcome: 'src/pages/welcome/welcome.css',
};

const pages = ['popup', 'options', 'welcome'];

function writeStatic(): void {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'src/manifest.json'), 'utf8')) as Record<string, unknown>;
  manifest.version = pkg.version;
  writeFileSync(join(DIST, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const page of pages) cpSync(join(ROOT, `src/pages/${page}/${page}.html`), join(DIST, `${page}.html`));
  const icons = join(ROOT, 'assets/icons');
  if (!existsSync(join(icons, 'icon-128.png'))) {
    throw new Error('Icons missing: run "npm run icons" first.');
  }
  mkdirSync(join(DIST, 'icons'), { recursive: true });
  for (const size of [16, 32, 48, 128]) cpSync(join(icons, `icon-${size}.png`), join(DIST, `icons/icon-${size}.png`));
}

const common: esbuild.BuildOptions = {
  bundle: true,
  outdir: DIST,
  target: ['chrome120'],
  platform: 'browser',
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': JSON.stringify(dev ? 'development' : 'production'), __E2E__: JSON.stringify(e2e) },
};

const scriptOptions: esbuild.BuildOptions = {
  ...common,
  entryPoints: Object.entries(scripts).map(([out, src]) => ({ in: join(ROOT, src), out })),
  format: 'iife',
  loader: { '.css': 'text' },
};

const styleOptions: esbuild.BuildOptions = {
  ...common,
  entryPoints: Object.entries(styles).map(([out, src]) => ({ in: join(ROOT, src), out })),
};

async function main(): Promise<void> {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  if (watch) {
    const ctxs = await Promise.all([esbuild.context(scriptOptions), esbuild.context(styleOptions)]);
    writeStatic();
    await Promise.all(ctxs.map((c) => c.watch()));
    console.log('[build] watching… (HTML/manifest are copied once; restart for those)');
    return;
  }
  await Promise.all([esbuild.build(scriptOptions), esbuild.build(styleOptions)]);
  writeStatic();
  console.log(`[build] ${e2e ? 'e2e' : dev ? 'development' : 'production'} build v${pkg.version} → ${e2e ? 'dist-e2e' : 'dist'}/`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
