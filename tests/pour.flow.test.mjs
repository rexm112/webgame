// Whole-game flow test for POUR BY FEEL (see flow-harness.mjs). Skipped when three.js is not installed locally.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i)';
const C = loadCore('../pour/index.html', ['dateSeed', 'runVessels', 'pouredAt', 'holdTimeFor', 'signedMl', 'missPct', 'roundScore', 'rankFromAvg', 'RANKS']);
const frames = async (g, n) => { for (let i = 0; i < n; i++) await g.step(1); };      // exactly n 60 fps frames
const ml = el => parseInt(el.innerHTML.replace('−', '-').replace('±', ''), 10);

// hold for exactly n frames, release, wait for the verdict; returns the amount the game must have poured
async function hold(g, n, { key = false } = {}) {
  const t = g.$('touch');
  if (key) g.win('keydown', { key: ' ' }); else g.ptr(t, 'pointerdown', 200, 420, 1);
  await frames(g, n);
  if (key) g.win('keyup', { key: ' ' }); else g.ptr(t, 'pointerup', 200, 420, 1);
  await g.step(500);
  return Math.round(C.pouredAt(n / 60));
}
async function next(g) { await g.step(600); g.ptr(g.$('touch'), 'pointerdown', 200, 400, 5); g.ptr(g.$('touch'), 'pointerup', 200, 400, 5); await g.step(1000); }

test('POUR: a full daily run — exact pours, a spill, a no-show, summary, poster, retry, practice', { skip }, async () => {
  const g = await boot('../pour/index.html');
  const today = C.runVessels(C.dateSeed());
  await g.step(700);
  assert.equal(g.$('loader').hidden, true);
  assert.equal(g.$('lvl').textContent, '1/5');
  assert.match(g.$('runLabel').innerHTML, /今晚<b>#\d{8}<\/b>/);
  assert.equal(g.$('hint').textContent, '按住倒，松手停');
  assert.equal(g.$('hint').classList.contains('off'), false);
  assert.ok(g.stats.meshes >= 8, 'bar, glass, tap are in the scene');
  const misses = [];

  // round 1: aim 12 ml over the target; the verdict must equal what that hold time pours
  let v = today[0];
  assert.equal(g.$('tgt').textContent, String(v.targetMl)); assert.equal(g.$('cap').textContent, v.capMl + ' ml');
  let poured = await hold(g, Math.round(C.holdTimeFor(v.targetMl + 12) * 60));
  assert.equal(g.$('result').hidden, false);
  assert.ok(Math.abs(ml(g.$('miss')) - (poured - v.targetMl)) <= 1, `shown ${g.$('miss').innerHTML}, expected ${C.signedMl(poured - v.targetMl)}`);
  assert.ok(ml(g.$('miss')) >= 9 && ml(g.$('miss')) <= 15, 'about +12 ml');
  assert.match(g.$('miss').innerHTML, /^\+\d+ ml<em>\+\d+\.\d<\/em>$/);
  assert.ok(['SPOT ON!', 'SMOOTH', 'CLOSE'].includes(g.$('word').textContent));
  assert.equal(g.$('hint').classList.contains('off'), true);
  misses.push(C.missPct(v.targetMl + ml(g.$('miss')), v.targetMl, false));
  await next(g);

  // round 2: keep holding past the brim → it spills on its own
  v = today[1]; assert.equal(g.$('lvl').textContent, '2/5'); assert.equal(g.$('tgt').textContent, String(v.targetMl));
  g.ptr(g.$('touch'), 'pointerdown', 200, 420, 1);
  await g.step((C.holdTimeFor(v.capMl) + .6) * 1000);
  assert.equal(g.$('word').textContent, 'SPILLED!'); assert.equal(g.$('miss').innerHTML, '溢出来了');
  g.ptr(g.$('touch'), 'pointerup', 200, 420, 1);                      // letting go afterwards changes nothing
  await g.step(100); assert.equal(g.$('word').textContent, 'SPILLED!');
  misses.push(100);
  await next(g);

  // round 3: never touch → 0 ml when the time limit runs out
  assert.equal(g.$('lvl').textContent, '3/5');
  await g.step(12600);
  assert.equal(g.$('result').hidden, false); assert.equal(g.$('word').textContent, 'OOPS'); assert.equal(g.$('miss').innerHTML, '一滴没倒');
  misses.push(100);
  await next(g);

  // round 4: short by 30 ml; a second finger coming and going must not stop or restart the pour
  v = today[3]; assert.equal(g.$('lvl').textContent, '4/5');
  const n4 = Math.round(C.holdTimeFor(v.targetMl - 30) * 60), t = g.$('touch');
  g.ptr(t, 'pointerdown', 200, 420, 1); await frames(g, n4 >> 1);
  g.ptr(t, 'pointerdown', 90, 300, 2); g.ptr(t, 'pointerup', 90, 300, 2);
  assert.equal(g.$('result').hidden, true, 'still pouring');
  await frames(g, n4 - (n4 >> 1)); g.ptr(t, 'pointerup', 200, 420, 1); await g.step(500);
  poured = Math.round(C.pouredAt(n4 / 60));
  assert.ok(Math.abs(ml(g.$('miss')) - (poured - v.targetMl)) <= 1, g.$('miss').innerHTML);
  assert.match(g.$('miss').innerHTML, /^−\d+ ml/);
  misses.push(C.missPct(v.targetMl + ml(g.$('miss')), v.targetMl, false));
  g.ptr(t, 'pointerdown', 200, 420, 1); g.ptr(t, 'pointerup', 200, 420, 1);   // too early to skip: no second pour either
  assert.equal(g.$('lvl').textContent, '4/5');
  await next(g);

  // round 5: keyboard hold, dead on target
  v = today[4]; assert.equal(g.$('lvl').textContent, '5/5');
  poured = await hold(g, Math.round(C.holdTimeFor(v.targetMl) * 60), { key: true });
  assert.ok(Math.abs(ml(g.$('miss'))) <= 2, 'within a frame of the target: ' + g.$('miss').innerHTML);
  misses.push(C.missPct(v.targetMl + ml(g.$('miss')), v.targetMl, false));
  await next(g);

  assert.equal(g.$('summary').hidden, false);
  const avg = misses.reduce((s, x) => s + x, 0) / 5;
  assert.ok(Math.abs(parseFloat(g.$('sumAvg').textContent.slice(1)) - avg) < .06, `average ${g.$('sumAvg').textContent} vs ${avg}`);
  assert.equal(g.$('rankLetter').textContent, C.RANKS[C.rankFromAvg(avg)]);
  assert.ok(g.$('rankTitle').textContent.length > 0 && !g.$('rankQuip').textContent.includes('{'));
  assert.equal(g.$('sumCuts').children.length, 5);
  assert.match(g.$('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  const saved = JSON.parse(g.storage['pour.v1']);
  assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1); assert.ok(saved.best.total > 0);

  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();                                               // 简 → 繁, poster re-renders
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.$('btnPoster').textContent, '產生戰績海報');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnShare').tap(); g.$('btnClose').tap(); g.$('btnMute').tap();
  assert.equal(g.$('modal').hidden, true); assert.equal(g.storage['wg.mute'], '1');

  g.$('btnAlt2').tap();                                               // pour tonight again: same glasses
  await g.step(700);
  assert.equal(g.$('summary').hidden, true); assert.equal(g.$('lvl').textContent, '1/5');
  assert.equal(g.$('tgt').textContent, String(today[0].targetMl));
  g.$('btnAlt1').tap();                                               // practice: new glasses
  await g.step(700);
  assert.equal(g.$('runLabel').innerHTML, '練習模式');
  await hold(g, 40);
  assert.equal(g.$('result').hidden, false);
  await g.step(5000);                                                 // no tap: moves on by itself
  assert.equal(g.$('lvl').textContent, '2/5');
  assert.equal(JSON.parse(g.storage['pour.v1']).day.attempts, 1, 'practice does not count as a daily attempt');
  assert.deepEqual(g.stats.problems, []);
});

test('POUR: retrying today counts attempts and keeps the better result', { skip }, async () => {
  const g = await boot('../pour/index.html', { lang: 'en-US' });
  const today = C.runVessels(C.dateSeed());
  await g.step(700);
  assert.equal(g.$('hint').textContent, 'Hold to pour. Release to stop.');
  for (let i = 0; i < 5; i++) { await hold(g, Math.round(C.holdTimeFor(today[i].targetMl * 1.3) * 60)); await next(g); }
  const first = JSON.parse(g.storage['pour.v1']);
  assert.ok(first.day.best.avg > 25 && first.day.best.avg < 35);
  g.$('btnAlt2').tap(); await g.step(700);
  for (let i = 0; i < 5; i++) { await hold(g, Math.round(C.holdTimeFor(today[i].targetMl) * 60)); await next(g); }
  const second = JSON.parse(g.storage['pour.v1']);
  assert.equal(second.day.attempts, 2);
  assert.ok(second.day.best.avg < 2, 'best of the day improved: ' + second.day.best.avg);
  assert.ok(second.best.total > first.best.total);
  assert.equal(g.$('rankLetter').textContent, 'SSS');
  assert.match(g.$('sumMeta').textContent, /Attempt 2/);
  assert.deepEqual(g.stats.problems, []);
});
