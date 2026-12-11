// Whole-game flow tests (see flow-harness.mjs). Skipped when three.js is not installed locally:
// run `npm i` once, or point THREE_MODULE at any three.module.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i)';

async function cut(g, x0, y0, x1, y1) {
  const t = g.$('touch');
  g.ptr(t, 'pointerdown', x0, y0);
  for (let i = 1; i <= 6; i++) { g.ptr(t, 'pointermove', x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6); await g.step(17); }
  g.ptr(t, 'pointerup', x1, y1);
}

test('SPLIT: a full daily run — cut, result, five rounds, summary, poster, practice', { skip }, async () => {
  const g = await boot('../split/index.html');
  await g.step(600);
  assert.equal(g.$('loader').hidden, true, 'levels built');
  assert.equal(g.$('lvl').textContent, '1/5');
  assert.match(g.$('runLabel').innerHTML, /今日挑战<b>#\d{8}<\/b>/);
  assert.equal(g.$('hint').textContent, '划屏一刀平分');

  // rotate with the dial, two fingers, wheel and keys — none of them may cut
  const dial = g.$('dial'), t = g.$('touch');
  g.ptr(dial, 'pointerdown', 100, 740, 9); g.ptr(dial, 'pointermove', 160, 740, 9); g.ptr(dial, 'pointerup', 160, 740, 9);
  g.ptr(t, 'pointerdown', 100, 300, 1); g.ptr(t, 'pointerdown', 250, 320, 2);
  g.ptr(t, 'pointermove', 140, 330, 1); g.ptr(t, 'pointermove', 280, 350, 2);
  g.ptr(t, 'pointerup', 140, 330, 1); g.ptr(t, 'pointerup', 280, 350, 2);
  t.fire('wheel', { deltaX: 0, deltaY: 40 }); g.win('keydown', { key: 'ArrowLeft' }); g.win('keydown', { key: 'ArrowUp' });
  await g.step(100);
  assert.equal(g.stats.clipped, 0, 'still whole');

  // too short, and a swipe that misses the shape: both cancel
  await cut(g, 190, 390, 205, 392); await g.step(100);
  await cut(g, 20, 20, 370, 24); await g.step(100);
  assert.equal(g.stats.clipped, 0, 'cancelled cuts leave it whole');
  assert.equal(g.$('lvl').textContent, '1/5');

  const scores = [];
  for (let round = 1; round <= 5; round++) {
    assert.equal(g.$('lvl').textContent, round + '/5');
    await cut(g, 30, 380 + round * 4, 360, 400 - round * 6);       // across the middle of the screen
    await g.step(50);
    assert.equal(g.stats.clipped, 6, 'two halves: body + two stencil passes each');
    assert.equal(g.stats.caps, 2, 'two solid cut faces');
    await g.step(850);                                             // slicing show → result
    assert.equal(g.$('pctA').style.visibility, 'visible');
    await g.step(800);                                             // numbers finish rolling, rating lands
    const a = parseFloat(g.$('pctA').textContent), b = parseFloat(g.$('pctB').textContent);
    assert.ok(a > 0.4 && a < 99.6, 'a real cut: ' + a);
    assert.ok(Math.abs(a + b - 100) <= 0.011, `halves sum to 100: ${a} + ${b}`);
    assert.equal(g.$('rating').hidden, false);
    assert.ok(['PERFECT!', 'GREAT', 'CLOSE', 'OOPS'].includes(g.$('ratingWord').textContent));
    assert.match(g.$('ratingSub').innerHTML, /误差 \d+\.\d\d%<em>\+\d+\.\d<\/em>/);
    assert.equal(g.$('chip').hidden, false);
    assert.equal(g.$('chip').children[0].tagName, 'CANVAS', 'cut thumbnail shown');
    scores.push(Math.abs(a - 50));
    await g.step(400);
    g.ptr(t, 'pointerdown', 200, 400); g.ptr(t, 'pointerup', 200, 400);   // tap to continue
    await g.step(450);
    assert.equal(g.stats.clipped, 0, 'halves cleared');
  }
  assert.equal(g.$('summary').hidden, false);
  assert.ok(['SSS', 'S', 'A', 'B', 'C'].includes(g.$('rankLetter').textContent));
  const avg = scores.reduce((s, v) => s + v, 0) / 5;
  assert.ok(Math.abs(parseFloat(g.$('sumAvg').textContent.slice(1)) - avg) < 0.02, 'average error matches the five readings');
  assert.equal(g.$('sumCuts').children.length, 5);
  assert.match(g.$('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  const saved = JSON.parse(g.storage['split5050.v1']);
  assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1); assert.ok(saved.best.total > 0);

  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();                                            // 简 → 繁, poster re-renders
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.$('btnPoster').textContent, '產生戰績海報');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnClose').tap(); g.$('btnMute').tap();
  assert.equal(g.$('modal').hidden, true);

  g.$('btnAlt2').tap();                                            // cut today's set again
  await g.step(700);
  assert.equal(g.$('summary').hidden, true);
  assert.equal(g.$('lvl').textContent, '1/5');
  g.$('btnAlt1').tap();                                            // practice
  await g.step(700);
  assert.equal(g.$('runLabel').innerHTML, '練習模式');
  await cut(g, 30, 385, 360, 395); await g.step(60);
  assert.equal(g.stats.clipped, 6);
  await g.step(5000);                                              // no tap: auto-advances
  assert.equal(g.$('lvl').textContent, '2/5');
  assert.deepEqual(g.stats.problems, []);
});

test('SPLIT: same seed gives the same reading for the same swipe', { skip }, async () => {
  const read = async () => { const g = await boot('../split/index.html'); await g.step(600); g.ptr(g.$('dial'), 'pointerdown', 1, 1, 9); g.ptr(g.$('dial'), 'pointermove', 2, 1, 9); g.ptr(g.$('dial'), 'pointerup', 2, 1, 9); await cut(g, 30, 384, 360, 394); await g.step(1700); return g.$('pctA').textContent; };
  assert.equal(await read(), await read());
});

async function throwPiece(g, { early = true } = {}) {
  await g.step(3100);                                              // 3 s look
  assert.equal(g.$('clock').hidden, true, 'preview over');
  await g.step(1000);                                              // dust + clay lands
  assert.equal(g.$('sculptBar').hidden, false);
  const t = g.$('touch');
  g.ptr(t, 'pointerdown', 290, 560);
  for (let i = 0; i <= 90; i++) { g.ptr(t, 'pointermove', 250 + 50 * Math.sin(i / 9), 560 - i * 3.6); await g.step(17); }
  g.ptr(t, 'pointerup', 250, 240);
  g.ptr(t, 'pointerdown', 110, 300); await g.step(300); g.ptr(t, 'pointerup', 110, 300);   // from the left side too
  if (early) g.$('btnFire').tap(); else await g.step(12000);
  await g.step(100);
  assert.equal(g.$('sculptBar').hidden, true, 'in the kiln');
  await g.step(1900);
  assert.equal(g.$('card').hidden, false, 'reveal card');
  await g.step(2200);
  const score = parseFloat(g.$('scoreNum').innerHTML);
  assert.ok(score >= 0 && score <= 99.9);
  assert.equal(g.$('tier').className, 'on');
  return score;
}

test('POTTERY: three daily pieces, glazes, poster, then practice', { skip }, async () => {
  const g = await boot('../pottery/index.html');
  await g.step(200);
  assert.equal(g.$('loader').hidden, true);
  assert.equal(g.$('ready').hidden, false);
  assert.equal(g.$('btnStart').textContent, '开始看样板');
  assert.match(g.$('runLabel').textContent, /^第 \d{8} 期$/);
  g.ptr(g.$('touch'), 'pointerdown', 200, 400); g.ptr(g.$('touch'), 'pointerup', 200, 400);   // touching early does nothing
  g.$('btnStart').tap();
  await g.step(50);
  assert.equal(g.$('ready').hidden, true);
  assert.equal(g.$('clock').hidden, false);
  assert.equal(g.$('cue').textContent, '记住它的轮廓');
  assert.equal(g.$('clockNum').textContent, '3');

  const s1 = await throwPiece(g);
  assert.ok(g.$('pieceName').textContent.length > 0);
  assert.ok(g.$('quip').textContent.length > 4);
  assert.deepEqual(JSON.parse(g.storage['pottery3s.v1']).day.scores, [s1]);
  assert.equal(g.$('btnNext').textContent, '挑战下一件');

  const names = new Set();
  for (let i = 0; i < 5; i++) { g.$('btnGlaze').tap(); await g.step(34); names.add(g.$('btnGlaze').textContent); }
  assert.equal(names.size, 5, 'five glazes cycle');
  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnClose').tap();
  await g.step(100);

  g.$('btnNext').tap(); await g.step(50);
  await throwPiece(g, { early: false });                           // let the 12 s clock run out
  g.$('btnNext').tap(); await g.step(50);
  await throwPiece(g);
  const saved = JSON.parse(g.storage['pottery3s.v1']);
  assert.equal(saved.day.scores.length, 3); assert.equal(saved.streak.count, 1);
  assert.equal(g.$('btnNext').textContent, '練習隨機器型');
  g.$('btnNext').tap(); await g.step(50);
  assert.equal(g.$('runLabel').textContent, '練習模式');
  await throwPiece(g);
  assert.equal(JSON.parse(g.storage['pottery3s.v1']).day.scores.length, 3, 'practice does not touch the daily record');
  assert.deepEqual(g.stats.problems, []);
});

test('POTTERY: sculpting from either side of the wheel gives the same clay; reset restores the cylinder', { skip }, async () => {
  const shape = async x => {
    const g = await boot('../pottery/index.html'); await g.step(100); g.$('btnStart').tap(); await g.step(4200);
    const t = g.$('touch'); g.ptr(t, 'pointerdown', x, 420); await g.step(500); g.ptr(t, 'pointerup', x, 420); await g.step(34);
    return g;
  };
  const L = await shape(195 - 70), R = await shape(195 + 70);
  L.$('btnFire').tap(); R.$('btnFire').tap(); await L.step(4200); await R.step(4200);
  assert.equal(L.$('scoreNum').innerHTML, R.$('scoreNum').innerHTML);
  const g = await shape(300); g.$('btnReset').tap(); await g.step(100); g.$('btnFire').tap(); await g.step(4200);
  const untouched = await boot('../pottery/index.html'); await untouched.step(100); untouched.$('btnStart').tap(); await untouched.step(4200); untouched.$('btnFire').tap(); await untouched.step(4200);
  assert.equal(g.$('scoreNum').innerHTML, untouched.$('scoreNum').innerHTML);
});
