// Pulls the pure-logic block (between CORE-BEGIN / CORE-END) out of a single-file game and evaluates it.
import { readFileSync } from 'node:fs';
export function loadCore(rel, names) {
  const html = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const a = html.indexOf('// ==CORE-BEGIN==');
  const b = html.indexOf('// ==CORE-END==');
  if (a < 0 || b < 0) throw new Error('core markers missing in ' + rel);
  const src = html.slice(html.indexOf('\n', a), b);
  return new Function(src + '\nreturn {' + names.join(',') + '};')();
}
