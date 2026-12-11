// "Build" step for single-file games: every inline <script> must parse, and each page must stay self-contained.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pages = ['index.html', 'split/index.html', 'pottery/index.html'];
const dir = mkdtempSync(join(tmpdir(), 'webgame-'));
let bad = 0;
for (const page of pages) {
  const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  scripts.forEach((m, i) => {
    const isModule = /type="module"/.test(m[1]);
    const file = join(dir, page.replace(/\W/g, '_') + '_' + i + (isModule ? '.mjs' : '.cjs'));
    writeFileSync(file, m[2]);
    try { execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' }); }
    catch (e) { bad++; console.error(`✖ ${page} script #${i}\n${e.stderr}`); }
  });
  // nothing external except the pinned three.js module
  const ext = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]);
  const urls = [...html.matchAll(/https?:\/\/[^\s'"`)]+/g)].map(m => m[0]).filter(u => !/three@0\.165\.0/.test(u));
  if (ext.length || urls.length) { bad++; console.error(`✖ ${page} references external files: ${[...ext, ...urls].join(', ')}`); }
  console.log(`✔ ${page}: ${scripts.length} script(s) parse, no external assets`);
}
process.exit(bad ? 1 : 0);
