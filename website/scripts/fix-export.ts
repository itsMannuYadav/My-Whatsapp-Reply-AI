/**
 * Post-build fix for `output: 'export'` built on Windows: Next writes segment prefetch files as
 * `features/__next.features/__PAGE__.txt`, but the browser requests
 * `features/__next.features.__PAGE__.txt`, so every link prefetch 404s. This copies each nested
 * file to its flat, dot-joined name. On builds that already use flat names it changes nothing.
 */
import { copyFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const OUT = join(import.meta.dirname, '..', 'out');
let fixed = 0;

function walk(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    if (name.startsWith('__next.')) flatten(path, dir);
    else walk(path);
  }
}

/** Copies every file below `segDir` to `parent/<segDir name>.<sub.path>.<file>`. */
function flatten(segDir: string, parent: string): void {
  const base = segDir.slice(parent.length + 1);
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        visit(path);
        continue;
      }
      const flat = join(parent, [base, ...relative(segDir, path).split(sep)].join('.'));
      if (!existsSync(flat)) {
        copyFileSync(path, flat);
        fixed++;
      }
    }
  };
  visit(segDir);
}

if (!existsSync(OUT)) throw new Error('website/out not found: run next build first');
walk(OUT);
console.log(`[fix-export] ${fixed ? `flattened ${fixed} prefetch files` : 'nothing to fix'}`);
