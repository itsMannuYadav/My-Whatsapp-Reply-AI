/**
 * Validates the production build in dist/ and packs it into release/my-whatsapp-reply-ai-v<version>.zip
 * for the Chrome Web Store. The zip is deterministic (sorted entries, fixed timestamps), so the
 * same source always gives the same file and SHA-256.
 *
 *   npm run package        (builds first)
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { zipSync, type Zippable } from 'fflate';

const ROOT = join(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const RELEASE = join(ROOT, 'release');
const problems: string[] = [];
const fail = (msg: string): void => {
  problems.push(msg);
};

if (!existsSync(join(DIST, 'manifest.json'))) {
  console.error('dist/ is missing: run "npm run package" (it builds first).');
  process.exit(1);
}

function files(dir: string): string[] {
  return readdirSync(dir)
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    })
    .sort();
}

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string };
const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.json'), 'utf8')) as {
  manifest_version: number;
  version: string;
  name: string;
  description: string;
  icons: Record<string, string>;
  action: { default_popup: string; default_icon: Record<string, string> };
  background: { service_worker: string };
  content_scripts: { js: string[]; matches: string[] }[];
  options_ui: { page: string };
  permissions: string[];
  host_permissions: string[];
};

// ---------------------------------------------------------------- manifest
if (manifest.manifest_version !== 3) fail('manifest_version must be 3');
if (manifest.version !== pkg.version) fail(`manifest version ${manifest.version} ≠ package.json ${pkg.version}`);
if (manifest.name.length > 75) fail('name is longer than 75 characters');
if (manifest.description.length > 132) fail(`description is ${manifest.description.length} characters (max 132)`);
const allowedPermissions = new Set(['storage']);
for (const p of manifest.permissions) if (!allowedPermissions.has(p)) fail(`unexpected permission "${p}": justify it in docs/STORE_LISTING.md first`);
for (const h of manifest.host_permissions) if (h !== 'https://api.groq.com/*') fail(`unexpected host permission "${h}"`);

const referenced = [
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  manifest.action.default_popup,
  manifest.background.service_worker,
  manifest.options_ui.page,
  ...manifest.content_scripts.flatMap((c) => c.js),
  'welcome.html',
];
for (const f of new Set(referenced)) if (!existsSync(join(DIST, f))) fail(`manifest references missing file ${f}`);

// ---------------------------------------------------------------- HTML → local assets only
const all = files(DIST);
for (const file of all.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const ref = m[1] ?? '';
    if (/^https?:/.test(ref)) {
      if (/<script[^>]+src="https?:/.test(html) || /<link[^>]+rel="stylesheet"[^>]+href="https?:/.test(html)) fail(`${relative(DIST, file)} loads remote code/styles: ${ref}`);
      continue;
    }
    if (ref.startsWith('#') || ref.startsWith('data:')) continue;
    if (!existsSync(join(DIST, ref))) fail(`${relative(DIST, file)} references missing ${ref}`);
  }
}

// ---------------------------------------------------------------- code checks (Web Store policies)
for (const file of all.filter((f) => f.endsWith('.js'))) {
  const js = readFileSync(file, 'utf8');
  const name = relative(DIST, file);
  if (/\beval\(/.test(js)) fail(`${name} uses eval()`);
  if (/new Function\(/.test(js)) fail(`${name} uses new Function()`);
  if (/importScripts\(/.test(js)) fail(`${name} uses importScripts()`);
  if (/import\(\s*["'`]https?:/.test(js)) fail(`${name} imports remote code`);
  if (js.includes('sourceMappingURL')) fail(`${name} contains a source map: build without --dev`);
}
const content = readFileSync(join(DIST, 'content.js'), 'utf8');
if (!/mode:\s*"closed"/.test(content) || /mode:\s*"open"/.test(content)) fail('content.js must attach a closed shadow root: package the production build, not --e2e');
if (all.some((f) => f.endsWith('.map'))) fail('dist contains .map files');

if (problems.length) {
  console.error(`[package] ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}

// ---------------------------------------------------------------- zip
const MTIME = new Date('2026-01-01T00:00:00Z');
const entries: Zippable = {};
for (const file of all) {
  entries[relative(DIST, file).split(sep).join('/')] = [new Uint8Array(readFileSync(file)), { mtime: MTIME, level: 9 }];
}
const zip = zipSync(entries, { mtime: MTIME });
mkdirSync(RELEASE, { recursive: true });
const out = join(RELEASE, `my-whatsapp-reply-ai-v${pkg.version}.zip`);
writeFileSync(out, zip);
// The website offers the same zip for loading the extension by hand until the store listing is live.
const download = join(ROOT, 'website', 'public', 'download');
mkdirSync(download, { recursive: true });
writeFileSync(join(download, 'my-whatsapp-reply-ai.zip'), zip);
const sha = createHash('sha256').update(zip).digest('hex');
const unpacked = all.reduce((n, f) => n + statSync(f).size, 0);
console.log(`[package] ${all.length} files, ${(unpacked / 1024).toFixed(1)} KB unpacked → ${relative(ROOT, out)} (${(zip.length / 1024).toFixed(1)} KB)`);
console.log(`[package] sha256 ${sha}`);
