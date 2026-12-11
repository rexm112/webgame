// Whole-game flow test for COLOR BY FEEL (see flow-harness.mjs): the real page script driven by pointer events and frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i) — the harness needs it to boot';
const C = loadCore('../color/index.html', ['dateSeed', 'dailyRecipes', 'mixLin', 'hexLin', 'judge', 'chipNames', 'rankFromAvg', 'RANKS', 'RATINGS', 'I18N', 'MAX_DROPS']);
const SEED = C.dateSeed(), RECIPES = C.dailyRecipes(SEED), WHITE = C.hexLin(C.mixLin([0, 0, 0, 0, 0]));
const toDrops = c => { const d = []; c.forEach((n, i) => { for (let k = 0; k < n; k++) d.push(i); }); return d; };

const tapPad = g => g.ptr(g.$('pad'), 'pointerdown', 195, 400);
const down = (g, i) => g.ptr(g.$('pg' + i), 'pointerdown', 60 + i * 70, 640);
const up = (g, i) => g.ptr(g.$('pg' + i), 'pointerup', 60 + i * 70, 640);
async function press(g, i, n = 1) { for (let k = 0; k < n; k++) { down(g, i); up(g, i); await g.step(17); } }
const counts = g => [0, 1, 2, 3, 4].map(i => g.$('pc' + i).textContent);
async function lookAndWait(g) { tapPad(g); await g.step(34); assert.equal(g.$('look').hidden, false); await g.step(3100); assert.equal(g.$('mix').hidden, false); }
// checks the reveal card against what the core says this recipe + these drops are worth
async function expectReveal(g, recipe, drops, lang = 'zh-Hans') {
  const j = C.judge(recipe, drops), n = C.chipNames(lang, j.tBin, j.mBin, j.rating);
  assert.equal(g.$('card').hidden, false, 'sample card shown');
  assert.equal(g.$('mix').hidden, true);
  assert.equal(g.$('chipT').style.background, j.tHex);
  assert.equal(g.$('chipM').style.background, j.mHex);
  await g.step(1300);
  assert.equal(g.$('matchNum').textContent, j.match.toFixed(1) + '%');
  assert.equal(g.$('ratingWord').textContent, C.RATINGS[j.rating]);
  assert.equal(g.$('ratingWord').className, 'on');
  assert.equal(g.$('nameT').textContent, n.sample);
  assert.equal(g.$('nameM').textContent, n.yours);
  assert.equal(g.$('cue').textContent, C.I18N[lang].cueNext);
  return j;
}
async function exactRound(g, recipe, lang) {
  await lookAndWait(g);
  for (let i = 0; i < 5; i++) await press(g, i, recipe[i]);
  g.$('btnDone').tap(); await g.step(34);
  const j = await expectReveal(g, recipe, toDrops(recipe), lang);
  assert.equal(j.match, 99.9);
  tapPad(g); await g.step(34);
  return j;
}

test('COLOR: a full daily run — look, mix, reveal, five rounds, summary, poster, retry, practice', { skip }, async () => {
  const g = await boot('../color/index.html'), $ = g.$, pips = () => g.document.querySelectorAll('#pips i');
  await g.step(100);
  assert.equal($('runLabel').textContent, '今日 #' + SEED);
  assert.equal($('cue').textContent, '点一下，看 3 秒颜色');
  assert.equal($('idleCode').textContent, SEED + '/1');
  assert.deepEqual(['idle', 'look', 'clock', 'mix', 'card', 'summary', 'modal'].map(id => $(id).hidden), [false, true, true, true, true, true, true]);
  const tubes = [0, 1, 2, 3, 4].map(i => $('pg' + i).style.background);
  tubes.forEach(c => assert.match(c, /^#[0-9A-F]{6}$/)); assert.equal(new Set(tubes).size, 5);
  await press(g, 0); assert.deepEqual(counts(g), ['', '', '', '', ''], 'tubes do nothing before the look');
  const rounds = [];

  // 1: three seconds exactly, then the exact recipe → spot on, and the mix earns the catalogue name
  tapPad(g); await g.step(34);
  assert.deepEqual(['idle', 'look', 'clock', 'mix'].map(id => $(id).hidden), [true, false, false, true]);
  assert.equal($('lookChip').style.background, C.hexLin(C.mixLin(RECIPES[0])));
  assert.equal($('clockNum').textContent, '3');
  assert.equal($('cue')._cls.has('off'), true);
  await press(g, 1); assert.deepEqual(counts(g), ['', '', '', '', '']);
  await g.step(2800);
  assert.equal($('mix').hidden, true, 'still looking just before 3 s');
  assert.equal($('clockNum').textContent, '1');
  await g.step(250);
  assert.deepEqual(['look', 'clock', 'mix'].map(id => $(id).hidden), [true, true, false]);
  assert.equal($('cue').textContent, '凭记忆调出来');
  for (let i = 0; i < 5; i++) await press(g, i, RECIPES[0][i]);
  assert.deepEqual(counts(g), RECIPES[0].map(n => n ? String(n) : ''));
  assert.equal($('cue')._cls.has('off'), true, 'the hint leaves with the first drop');
  $('btnDone').tap(); await g.step(34);
  tapPad(g); await g.step(34);
  assert.equal($('card').hidden, false, 'a tap during the count-up does not skip the reveal');
  rounds.push(await expectReveal(g, RECIPES[0], toDrops(RECIPES[0])));
  assert.equal(rounds[0].match, 99.9); assert.equal($('ratingWord').textContent, 'SPOT ON');
  assert.equal($('nameM').textContent, $('nameT').textContent);
  tapPad(g); await g.step(34);
  assert.deepEqual(['idle', 'card'].map(id => $(id).hidden), [false, true]);
  assert.equal($('idleCode').textContent, SEED + '/2');
  assert.equal(pips()[0].style.background, rounds[0].mHex);
  assert.equal(pips()[1].className, 'on');

  // 2: hold to stream, undo, fresh pot, a press that slides off the tube, then the 20 s clock runs out
  await lookAndWait(g);
  down(g, 2); await g.step(760);
  const streamed = Number($('pc2').textContent);
  assert.ok(streamed >= 4 && streamed <= 6, `one drop, then a steady stream while held (${streamed})`);
  up(g, 2); await g.step(400);
  assert.equal(Number($('pc2').textContent), streamed, 'stream stops on release');
  $('btnUndo').tap(); assert.equal(Number($('pc2').textContent), streamed - 1);
  $('btnFresh').tap(); assert.deepEqual(counts(g), ['', '', '', '', '']);
  $('btnUndo').tap(); assert.deepEqual(counts(g), ['', '', '', '', '']);
  await press(g, 0);
  down(g, 1); $('pg1').fire('pointerleave', { pointerId: 1 }); await g.step(700);
  assert.deepEqual(counts(g), ['1', '1', '', '', ''], 'sliding off the tube stops the stream');
  await g.step(17500);
  assert.equal($('card').hidden, true, 'still mixing at 19 s');
  assert.equal($('timer').className, 'hot');
  await g.step(1500);
  rounds.push(await expectReveal(g, RECIPES[1], [0, 1]));
  tapPad(g); await g.step(34);

  // 3: keyboard only, and the reveal moves on by itself
  g.win('keydown', { key: ' ' }); await g.step(3100);
  assert.equal($('mix').hidden, false);
  for (const key of ['3', '3', '5', 'Backspace']) g.win('keydown', { key });
  assert.deepEqual(counts(g), ['', '', '2', '', '']);
  g.win('keydown', { key: 'Enter' }); await g.step(34);
  rounds.push(await expectReveal(g, RECIPES[2], [2, 2]));
  await g.step(9000);
  assert.equal($('idle').hidden, false, 'auto-advance');
  assert.equal($('idleCode').textContent, SEED + '/4');

  // 4: nothing added at all → the white pot is judged as it is
  await lookAndWait(g);
  $('btnDone').tap(); await g.step(34);
  assert.equal($('chipM').style.background, WHITE);
  rounds.push(await expectReveal(g, RECIPES[3], []));
  g.win('keydown', { key: 'Enter' }); await g.step(34);

  // 5
  rounds.push(await exactRound(g, RECIPES[4]));

  assert.equal($('summary').hidden, false);
  const avg = rounds.reduce((s, r) => s + r.match, 0) / 5, total = Math.round(rounds.reduce((s, r) => s + r.match, 0) * 10) / 10, rank = C.rankFromAvg(avg);
  assert.equal($('rankLetter').textContent, C.RANKS[rank]);
  assert.equal($('rankTitle').textContent, C.I18N['zh-Hans'].ranks[rank][0]);
  assert.equal($('sumAvg').textContent, avg.toFixed(1) + '%');
  assert.equal($('sumTotal').textContent, total.toFixed(1));
  rounds.forEach((r, i) => {
    const n = C.chipNames('zh-Hans', r.tBin, r.mBin, r.rating);
    assert.equal($('rt' + i).style.background, r.tHex); assert.equal($('rm' + i).style.background, r.mHex);
    assert.equal($('rn' + i).textContent, n.sample + ' → ' + n.yours); assert.equal($('rs' + i).textContent, r.match.toFixed(1));
    assert.equal(pips()[i].style.background, r.mHex);
  });
  assert.match($('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  let saved = JSON.parse(g.storage['color.v1']);
  assert.equal(saved.day.date, SEED); assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1);
  assert.ok(Math.abs(saved.day.best.avg - avg) < 1e-9); assert.equal(saved.best.total, total);
  tapPad(g); g.win('keydown', { key: ' ' }); await g.step(50);
  assert.equal($('summary').hidden, false, 'taps do nothing on the summary');

  $('btnPoster').tap();
  assert.equal($('modal').hidden, false);
  assert.match($('posterImg').src, /^data:image\/png/);
  $('btnLang').tap();                                            // 简 → 繁, card and poster re-render
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  assert.equal($('btnPoster').textContent, '產生色卡海報');
  assert.equal($('rankTitle').textContent, C.I18N['zh-Hant'].ranks[rank][0]);
  { const r = rounds[1], n = C.chipNames('zh-Hant', r.tBin, r.mBin, r.rating); assert.equal($('rn1').textContent, n.sample + ' → ' + n.yours); }
  $('btnCopy').tap(); $('btnDl').tap(); $('btnShare').tap(); $('btnClose').tap();
  assert.equal($('modal').hidden, true);
  $('btnMute').tap(); assert.equal(g.storage['wg.mute'], '1');
  $('btnMute').tap(); assert.equal(g.storage['wg.mute'], '0');

  $('btnAlt2').tap(); await g.step(50);                           // today again, this time every recipe exactly
  assert.equal($('summary').hidden, true);
  assert.equal($('runLabel').textContent, '今日 #' + SEED);
  assert.equal($('idleCode').textContent, SEED + '/1');
  assert.equal($('cue').textContent, '點一下，看 3 秒顏色');
  assert.equal(pips()[0].style.background, '');
  for (let i = 0; i < 5; i++) await exactRound(g, RECIPES[i], 'zh-Hant');
  assert.equal($('summary').hidden, false);
  assert.equal($('rankLetter').textContent, 'SSS');
  assert.equal($('sumAvg').textContent, '99.9%');
  assert.match($('sumMeta').textContent, /第 2 次嘗試/);
  saved = JSON.parse(g.storage['color.v1']);
  assert.equal(saved.day.attempts, 2); assert.ok(Math.abs(saved.day.best.avg - 99.9) < 1e-9);

  $('btnAlt1').tap(); await g.step(50);                           // practice; fill the pot to the brim
  assert.equal($('runLabel').textContent, '練習模式');
  assert.equal($('idleCode').textContent, 'P/1');
  await lookAndWait(g);
  down(g, 4); await g.step(8200);
  assert.equal($('pc4').textContent, String(C.MAX_DROPS));
  assert.equal($('toast').textContent, '罐子滿了');
  await g.step(600); assert.equal($('pc4').textContent, String(C.MAX_DROPS));
  up(g, 4); await press(g, 0); assert.equal($('pc0').textContent, '', 'a full pot takes no more');
  $('btnDone').tap(); await g.step(1400);
  assert.equal($('card').hidden, false);
  assert.match($('matchNum').textContent, /^\d+\.\d%$/);
  assert.equal(JSON.parse(g.storage['color.v1']).day.attempts, 2, 'practice does not touch the daily record');
  assert.deepEqual(g.stats.problems, []);
});

test('COLOR: starts in English or Traditional Chinese from the browser language; remembers mute', { skip }, async () => {
  const en = await boot('../color/index.html', { lang: 'en-US' }); await en.step(50);
  assert.equal(en.$('cue').textContent, 'Tap to see the colour for 3 seconds');
  assert.equal(en.$('runLabel').textContent, 'Today #' + SEED);
  assert.equal(en.$('btnDone').textContent, 'Done');
  await lookAndWait(en);
  await press(en, 3, 2); en.$('btnDone').tap(); await en.step(34);
  const j = await expectReveal(en, RECIPES[0], [3, 3], 'en');
  assert.ok(j.match < 92); assert.ok(C.I18N.en.deadpan.includes(en.$('nameM').textContent), 'an off mix gets the deadpan name');
  const tw = await boot('../color/index.html', { lang: 'zh-TW', storage: { 'wg.mute': '1' } }); await tw.step(50);
  assert.equal(tw.$('cue').textContent, '點一下，看 3 秒顏色');
  assert.equal(tw.$('muteX').style.display, '');
  assert.equal(tw.$('muteWave').style.display, 'none');
});
