#!/usr/bin/env node
// Post-build helper: rename every dist/**/*.js to *.mjs, then rewrite
// `from '...js'` import specifiers inside the renamed files to `.mjs`.
//
// Why: the project's CLIs are referenced by tests as `dist/cli/*.mjs`.
// TypeScript 6.0.3 in this repo does not support the `outExtension` compiler
// option, so we do the rename in a tiny post-build step instead.

import {
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const distRoot = join(repoRoot, 'dist');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

if (!statSync(distRoot, { throwIfNoEntry: false })) {
  process.stderr.write('dist/ not present — nothing to rename.\n');
  process.exit(0);
}

const files = walk(distRoot);

// Pass 1: rename .js → .mjs (and .js.map → .mjs.map).
const renames = new Map();
for (const f of files) {
  if (f.endsWith('.d.ts') || f.endsWith('.d.ts.map')) continue;
  const ext = extname(f);
  if (ext === '.js') {
    const next = f.slice(0, -3) + '.mjs';
    renameSync(f, next);
    renames.set(f, next);
  } else if (f.endsWith('.js.map')) {
    const next = f.slice(0, -7) + '.mjs.map';
    renameSync(f, next);
    renames.set(f, next);
  }
}

// Pass 2: rewrite import specifiers inside .mjs files so relative imports
// that ended in `.js` now end in `.mjs`. We deliberately limit the rewrite
// to *relative* paths so node_modules imports stay untouched.
const mjsFiles = walk(distRoot).filter(f => f.endsWith('.mjs'));
const importRe = /(from\s+['"])(\.{1,2}\/[^'"]+?)(\.js)(['"])/g;
const dynImportRe = /(import\s*\(\s*['"])(\.{1,2}\/[^'"]+?)(\.js)(['"]\s*\))/g;
const exportFromRe = /(export\s+[^'"]*from\s+['"])(\.{1,2}\/[^'"]+?)(\.js)(['"])/g;
// also rewrite sourceMappingURL comments
const sourceMapRe = /(\/\/# sourceMappingURL=)([^\s]+)(\.js\.map)/g;

for (const file of mjsFiles) {
  let src = readFileSync(file, 'utf8');
  let changed = false;
  src = src.replace(importRe, (_, a, b, _c, d) => {
    changed = true;
    return `${a}${b}.mjs${d}`;
  });
  src = src.replace(dynImportRe, (_, a, b, _c, d) => {
    changed = true;
    return `${a}${b}.mjs${d}`;
  });
  src = src.replace(exportFromRe, (_, a, b, _c, d) => {
    changed = true;
    return `${a}${b}.mjs${d}`;
  });
  src = src.replace(sourceMapRe, (_, a, b) => {
    changed = true;
    return `${a}${b}.mjs.map`;
  });
  if (changed) writeFileSync(file, src, 'utf8');
}

// Pass 3: rewrite .d.ts.map and .d.ts files that point at .js files,
// so source-mapping stays consistent. We tolerate failures here.
for (const f of walk(distRoot)) {
  if (!f.endsWith('.d.ts.map')) continue;
  try {
    const src = readFileSync(f, 'utf8');
    if (src.includes('.js"')) {
      writeFileSync(f, src.replace(/\.js"/g, '.mjs"'), 'utf8');
    }
  } catch {
    /* ignore */
  }
}

process.stdout.write(`renamed ${renames.size} files under ${distRoot}\n`);
