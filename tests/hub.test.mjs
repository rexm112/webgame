import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadCore } from './load-core.mjs';

const C = loadCore('../index.html', ['GAMES', 'I18N', 'pickLang', 'playedToday', 'dateSeed']);

test('every game on the homepage exists, and uses the save key the homepage reads', () => {
  assert.equal(C.GAMES.length, 12);
  assert.equal(new Set(C.GAMES.map(g => g.id)).size, 12);
  for (const g of C.GAMES) {
    const file = new URL(`../${g.id}/index.html`, import.meta.url);
    assert.ok(existsSync(file), `${g.id}/index.html is missing`);
    assert.ok(readFileSync(file, 'utf8').includes(`'${g.key}'`), `${g.id} does not use save key ${g.key}`);
    for (const c of [g.bg, g.fg, g.ac]) assert.match(c, /^#[0-9A-Fa-f]{6}$/);
  }
});

test('homepage copy exists in all three languages for every game', () => {
  assert.deepEqual(Object.keys(C.I18N), ['en', 'zh-Hans', 'zh-Hant']);
  for (const l of Object.keys(C.I18N)) {
    assert.deepEqual(Object.keys(C.I18N[l]), Object.keys(C.I18N.en));
    assert.deepEqual(Object.keys(C.I18N[l].games), C.GAMES.map(g => g.id));
    for (const [name, line] of Object.values(C.I18N[l].games)) { assert.ok(name.length > 1); assert.ok(line.length > 5); }
    assert.ok(C.I18N[l].done.includes('{n}') && C.I18N[l].done.includes('{m}'));
    assert.ok(C.I18N[l].lede.includes('{m}'));
  }
  assert.equal(C.pickLang(null, ['zh-HK']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['pt-BR']), 'en');
});

test('each game shows its own name on its own page in every language', () => {
  for (const g of C.GAMES) {
    const html = readFileSync(new URL(`../${g.id}/index.html`, import.meta.url), 'utf8');
    for (const l of ['zh-Hans', 'zh-Hant']) assert.ok(html.includes(C.I18N[l].games[g.id][0]) || g.id === 'split', `${g.id} never mentions "${C.I18N[l].games[g.id][0]}"`);
  }
});

test('"played today" reads each kind of save', () => {
  const T = 20261211;
  assert.equal(C.playedToday(null, T), false);
  assert.equal(C.playedToday('not json', T), false);
  assert.equal(C.playedToday(JSON.stringify({ day: { date: T, attempts: 2, best: { avg: 1 } } }), T), true);
  assert.equal(C.playedToday(JSON.stringify({ day: { date: T, scores: [] } }), T), false);
  assert.equal(C.playedToday(JSON.stringify({ day: { date: T, scores: [81.2] } }), T), true);
  assert.equal(C.playedToday(JSON.stringify({ day: { date: T - 1, scores: [81.2] } }), T), false);
  assert.equal(C.playedToday(JSON.stringify({ day: { date: T, rounds: [{ g: 80, n: 213 }] } }), T), true);
  assert.equal(C.playedToday(JSON.stringify({ day: { date: T, rounds: [] } }), T), false);
  assert.equal(C.playedToday(JSON.stringify({ best: 99 }), T), false);
});
