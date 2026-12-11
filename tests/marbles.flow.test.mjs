// Whole-game flow for COUNT IN 3 (see flow-harness.mjs). Skipped when three.js is not installed locally.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i)';
const C = loadCore('../marbles/index.html', ['dateSeed', 'makeRounds', 'scrubPos', 'missPct', 'fmtMiss', 'RATINGS', 'ratingFromMiss', 'RANKS', 'rankFromAvg']);
const PAGE = '../marbles/index.html', FRAME = 1000 / 60;
const WHOLE = 6, COVERED = 4;        // drawables: counter, shadow + (marbles, glass, rim, base) or (cloth, knob)

async function scrubTo(g, target) {                    // one or more swipes on the strip, like a thumb would
  const strip = g.$('strip');
  for (let n = 0; n < 4 && Number(g.$('guessNum').textContent) !== target; n++) {
    const dx = Math.max(-300, Math.min(300, C.scrubPos(target) - C.scrubPos(Number(g.$('guessNum').textContent))));
    g.ptr(strip, 'pointerdown', 195, 700);
    for (let i = 1; i <= 5; i++) { g.ptr(strip, 'pointermove', 195 + dx * i / 5, 700 + i); await g.step(17); }
    g.ptr(strip, 'pointerup', 195 + dx, 705);
  }
  assert.equal(g.$('guessNum').textContent, String(target));
}
async function toGuess(g) {                            // from the start of an unveil to the guess panel
  await g.step(4400);
  assert.equal(g.$('guess').hidden, false, 'guess panel is up');
  assert.equal(g.$('guessNum').textContent, '100', 'opens at a neutral 100');
  assert.equal(g.stats.meshes, COVERED, 'jar is hidden under the cover while guessing');
}
async function lockAndReveal(g, n) {
  g.$('btnLock').tap();
  await g.step(1000);
  assert.equal(g.$('reveal').hidden, false);
  const mid = Number(g.$('countNum').textContent);
  assert.ok(mid > 0 && mid < n, `counting up: ${mid} of ${n}`);
  assert.equal(g.stats.meshes, WHOLE, 'cover is off, marbles on show');
  g.$('btnNext').tap(); assert.equal(g.$('reveal').hidden, false, 'cannot skip the count');
  await g.step(2200);
  assert.equal(g.$('countNum').textContent, String(n), 'counter lands exactly on the true number');
  assert.equal(g.$('btnNext').className, 'cta on');
}

test('COUNT IN 3: a full daily run, then poster, language, practice and a same-day return', { skip }, async () => {
  const truth = C.makeRounds(C.dateSeed()).map(r => r.n);
  const g = await boot(PAGE);
  await g.step(200);
  assert.equal(g.$('loader').hidden, true);
  assert.equal(g.$('ready').hidden, false);
  assert.equal(g.$('btnStart').textContent, '掀开看 3 秒');
  assert.match(g.$('runLabel').innerHTML, /今日挑战<b>#\d{8}<\/b>/);
  assert.equal(g.stats.meshes, COVERED, 'nothing to see before the start');
  g.ptr(g.$('strip'), 'pointerdown', 100, 700); g.ptr(g.$('strip'), 'pointermove', 300, 700); g.ptr(g.$('strip'), 'pointerup', 300, 700);
  g.ptr(g.$('btnPlus'), 'pointerdown', 10, 10); g.ptr(g.$('btnPlus'), 'pointerup', 10, 10);
  assert.equal(g.$('guessNum').textContent, '100', 'dial is inert outside the guess');

  // the look lasts three seconds on the clock, no more
  g.$('btnStart').tap();
  let lift = 0; while (g.$('clock').hidden && lift < 60) { await g.step(FRAME); lift++; }
  assert.ok(lift < 40, 'cover comes off promptly');
  assert.equal(g.$('clockNum').textContent, '3');
  assert.equal(g.stats.meshes, WHOLE);
  let look = 0; while (!g.$('clock').hidden && look < 400) { await g.step(FRAME); look++; }
  assert.ok(Math.abs(look * FRAME - 3000) <= 50, `look lasted ${Math.round(look * FRAME)} ms`);
  await g.step(600);
  assert.equal(g.$('guess').hidden, false);
  assert.equal(g.stats.meshes, COVERED);

  // dial: scrub, single steps, hold-to-repeat, keys, clamps
  await scrubTo(g, 137);
  const plus = g.$('btnPlus'), minus = g.$('btnMinus');
  g.ptr(plus, 'pointerdown', 0, 0); g.ptr(plus, 'pointerup', 0, 0); assert.equal(g.$('guessNum').textContent, '138');
  g.ptr(minus, 'pointerdown', 0, 0); g.ptr(minus, 'pointerup', 0, 0); g.ptr(minus, 'pointerdown', 0, 0); g.ptr(minus, 'pointerup', 0, 0);
  assert.equal(g.$('guessNum').textContent, '136');
  await g.step(600); assert.equal(g.$('guessNum').textContent, '136', 'a released button stops');
  g.ptr(plus, 'pointerdown', 0, 0); await g.step(1300); g.ptr(plus, 'pointerup', 0, 0);
  const held = Number(g.$('guessNum').textContent); assert.ok(held > 146 && held < 260, `hold repeats: ${held}`);
  g.win('keydown', { key: 'ArrowLeft' }); assert.equal(g.$('guessNum').textContent, String(held - 1));
  await scrubTo(g, 10); g.ptr(minus, 'pointerdown', 0, 0); g.ptr(minus, 'pointerup', 0, 0); assert.equal(g.$('guessNum').textContent, '10');
  await scrubTo(g, 999); g.ptr(plus, 'pointerdown', 0, 0); g.ptr(plus, 'pointerup', 0, 0); assert.equal(g.$('guessNum').textContent, '999');

  const guesses = [truth[0], 80, Math.round(truth[2] * 1.5), 10, 999];
  for (let r = 0; r < 5; r++) {
    if (r) { await toGuess(g); }
    await scrubTo(g, guesses[r]);
    await lockAndReveal(g, truth[r]);
    const miss = C.missPct(guesses[r], truth[r]);
    assert.equal(g.$('missTxt').textContent, C.fmtMiss(miss));
    assert.equal(g.$('saidTxt').textContent, '你猜 ' + guesses[r]);
    assert.equal(g.$('rating').textContent, C.RATINGS[C.ratingFromMiss(miss)]);
    assert.equal(JSON.parse(g.storage['marbles.v1']).day.rounds.length, r + 1, 'each locked guess is saved at once');
    assert.equal(g.$('btnNext').textContent, r < 4 ? '下一罐' : '看成绩');
    g.$('btnNext').tap();
  }
  assert.equal(g.$('summary').hidden, false);
  const avg = guesses.reduce((s, v, i) => s + Math.abs(C.missPct(v, truth[i])), 0) / 5;
  assert.equal(g.$('sumAvg').textContent, '±' + avg.toFixed(1) + '%');
  assert.equal(g.$('rankLetter').textContent, C.RANKS[C.rankFromAvg(avg)]);
  assert.ok(g.$('rankTitle').textContent.length > 2 && g.$('rankQuip').textContent.length > 4);
  assert.match(g.$('sumMeta').textContent, /连续 1 天.*最高 \d/);
  let saved = JSON.parse(g.storage['marbles.v1']);
  assert.deepEqual(saved.day.rounds.map(r => r.n), truth); assert.deepEqual(saved.day.rounds.map(r => r.g), guesses);
  assert.equal(saved.streak.count, 1); assert.ok(saved.best.total > 99); assert.ok(Math.abs(saved.day.avg - avg) < 1e-9);

  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.$('btnPoster').textContent, '產生戰績海報');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnClose').tap(); g.$('btnMute').tap(); g.$('btnMute').tap();
  assert.equal(g.$('modal').hidden, true);

  g.$('btnPractice').tap();
  await g.step(100);
  assert.equal(g.$('summary').hidden, true);
  assert.equal(g.$('runLabel').innerHTML, '練習模式');
  await toGuess(g);
  g.$('btnLock').tap(); await g.step(3300);
  const n = Number(g.$('countNum').textContent);
  assert.ok(n >= 22 && n <= 40, 'a fresh first jar: ' + n);
  assert.equal(g.$('missTxt').textContent, C.fmtMiss(C.missPct(100, n)));
  assert.equal(JSON.parse(g.storage['marbles.v1']).day.rounds.length, 5, 'practice leaves the daily record alone');
  assert.deepEqual(g.stats.problems, []);

  // coming back later the same day: today's set is spent (the answers are known), so only practice is offered
  const back = await boot(PAGE, { storage: g.storage });
  await back.step(200);
  assert.equal(back.document.documentElement.lang, 'zh-Hant');
  assert.equal(back.$('btnStart').textContent, '練習新罐子');
  assert.match(back.$('readyDone').textContent, /今日 ±\d+\.\d%/);
  back.$('btnStart').tap(); await back.step(100);
  assert.equal(back.$('runLabel').innerHTML, '練習模式');
  assert.deepEqual(back.stats.problems, []);
});

test('COUNT IN 3: leaving mid-run resumes at the next unseen jar', { skip }, async () => {
  const truth = C.makeRounds(C.dateSeed()).map(r => r.n);
  const g = await boot(PAGE, { lang: 'en-US' });
  await g.step(200);
  assert.equal(g.$('btnStart').textContent, 'Lift the cover');
  g.$('btnStart').tap(); await toGuess(g);
  g.$('btnLock').tap(); await g.step(3300); g.$('btnNext').tap();
  await toGuess(g);
  g.$('btnLock').tap(); await g.step(500);                        // quits while jar 2 is still being counted
  const back = await boot(PAGE, { lang: 'en-US', storage: g.storage });
  await back.step(200);
  assert.equal(back.$('btnStart').textContent, 'Lift the cover');
  back.$('btnStart').tap(); await toGuess(back);
  back.$('btnLock').tap(); await back.step(3300);
  assert.equal(back.$('countNum').textContent, String(truth[2]), 'third jar, not a repeat');
  assert.equal(back.$('saidTxt').textContent, 'you said 100');
  back.win('keydown', { key: 'Enter' });
  for (const r of [3, 4]) { await toGuess(back); back.win('keydown', { key: 'Enter' }); await back.step(3300); assert.equal(back.$('countNum').textContent, String(truth[r])); back.$('touch').fire('pointerdown', {}); }
  assert.equal(back.$('summary').hidden, false);
  assert.deepEqual(JSON.parse(back.storage['marbles.v1']).day.rounds.map(r => r.n), truth);
  assert.deepEqual(back.stats.problems, []);
});
