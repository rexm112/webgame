// Whole-game flow for SNIP & UNFOLD (see flow-harness.mjs): the real runtime script, driven by pointer events and frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'flow harness needs three.js installed (npm i)';
const C = loadCore('../papercut/index.html', ['dateSeed', 'dailyPieces', 'primHit', 'G', 'BRUSH_R', 'I18N']);
// where the game puts the folded wedge in the harness's 390×780 app (same formula as resize())
const W = 390, H = 780, L = Math.min(W * .84, H * .46), OX = W / 2 - L / 2, OY = H * .47 + L / 2;
const toScreen = (x, y) => [OX + x * L, OY - y * L];

// finger positions that cut exactly the sample: every spot at least a brush-radius away from paper that must stay
function trueDabs(piece) {
  const G = C.G, r = C.BRUSH_R, PAD = 10, N = G + 2 * PAD, W9 = 9, out = [];
  for (let J = 0; J < N; J += 2) for (let I = 0; I < N; I += 2) {
    let best = W9 * W9 + 1;
    for (let dj = -W9; dj <= W9; dj++) { const j = J - PAD + dj; if (j < 0 || j >= G) continue;
      for (let di = -W9; di <= W9; di++) { const i = I - PAD + di; if (i < j || i >= G) continue; if (piece.mask[j * G + i]) { const d = di * di + dj * dj; if (d < best) best = d; } } }
    const x = (I - PAD + .5) / G, y = (J - PAD + .5) / G;
    if (Math.sqrt(best) / G > r && piece.cuts.some(c => c.prims.some(p => C.primHit(p, x, y)))) out.push([x, y]);
  }
  return out;
}

async function toCutting(g) {
  await g.step(3100);                                              // 3 s look
  assert.equal(g.$('clock').hidden, true, 'preview over, paper is folding');
  assert.equal(g.$('cutBar').hidden, true);
  await g.step(1900);                                              // three folds, then a fresh folded sheet lands
  assert.equal(g.$('cutBar').hidden, false, 'scissors time');
  assert.equal(g.$('clock').hidden, false);
}
async function toReveal(g) {
  await g.step(100);
  assert.equal(g.$('cutBar').hidden, true, 'unfolding');
  assert.equal(g.$('card').hidden, true, 'no verdict before the paper is open');
  await g.step(2400);                                              // zoom back + three unfolds
  assert.equal(g.$('card').hidden, false, 'reveal card');
  await g.step(2200);
  const score = parseFloat(g.$('scoreNum').innerHTML);
  assert.ok(score >= 0 && score <= 99.9);
  assert.equal(g.$('tier').className, 'on');
  assert.ok(g.$('pieceName').textContent.length > 0);
  assert.ok(g.$('quip').textContent.length > 4);
  assert.equal(g.$('tagL').style.visibility, 'visible');
  return score;
}

test('PAPERCUT: three daily pieces (exact cut, timer expiry, reset), colours, poster, then practice', { skip }, async () => {
  const g = await boot('../papercut/index.html');
  await g.step(200);
  const t = g.$('touch'), today = C.dateSeed(), pieces = C.dailyPieces(today);
  assert.equal(g.$('ready').hidden, false);
  assert.equal(g.$('btnStart').textContent, '开始看样板');
  assert.match(g.$('runLabel').textContent, /^第 \d{8} 期$/);
  g.ptr(t, 'pointerdown', 200, 400); g.ptr(t, 'pointermove', 260, 300); g.ptr(t, 'pointerup', 260, 300);   // nothing to cut yet
  g.$('btnStart').tap();
  await g.step(50);
  assert.equal(g.$('ready').hidden, true);
  assert.equal(g.$('clock').hidden, false);
  assert.equal(g.$('cue').textContent, '记住这朵花');
  assert.equal(g.$('clockNum').textContent, '3');
  g.ptr(t, 'pointerdown', 200, 400); g.ptr(t, 'pointerup', 200, 400);                                       // cannot cut during the preview

  // piece 1: cut exactly the sample through real pointer events → proves screen mapping, brush and scoring end to end
  await toCutting(g);
  assert.equal(g.$('cue').textContent, '手指划过的地方会被剪掉');
  let id = 1;
  for (const [x, y] of trueDabs(pieces[0])) { const [sx, sy] = toScreen(x, y); g.ptr(t, 'pointerdown', sx, sy, id); g.ptr(t, 'pointerup', sx, sy, id); id++; }
  await g.step(50);
  assert.match(g.$('clockNum').textContent, /^\d+\.\d$/);
  g.$('btnDone').tap();                                            // done early
  const s1 = await toReveal(g);
  assert.ok(s1 >= 92, `an exact cut reaches the top tier (${s1})`);
  assert.equal(g.$('tier').textContent, '非遗传人');
  assert.match(g.$('pieceName').textContent, /（真品）$/);
  assert.deepEqual(JSON.parse(g.storage['papercut.v1']).day.scores, [s1]);
  assert.equal(g.$('btnNext').textContent, '挑战下一张');

  const names = new Set();
  for (let i = 0; i < 5; i++) { g.$('btnColor').tap(); await g.step(34); names.add(g.$('btnColor').textContent); }
  assert.equal(names.size, 5, 'five paper colours cycle');
  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnColor').tap();                                           // recolour with the poster open re-renders it
  g.$('btnLang').tap();                                            // 简 → 繁
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.$('tier').textContent, '非遺傳人');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnClose').tap(); g.$('btnMute').tap();
  assert.equal(g.$('modal').hidden, true);
  await g.step(100);

  // piece 2: a couple of fast drags, then let the 15 s clock run out
  g.$('btnNext').tap(); await g.step(50);
  assert.equal(g.$('card').hidden, true);
  await toCutting(g);
  g.ptr(t, 'pointerdown', 300, 520);
  for (let i = 1; i <= 20; i++) { g.ptr(t, 'pointermove', 300 + 40 * Math.sin(i / 3), 520 - i * 9); await g.step(17); }
  assert.equal(g.$('ring').style.visibility, 'visible', 'brush ring follows the finger');
  g.ptr(t, 'pointerup', 300, 340);
  await g.step(34);
  assert.equal(g.$('ring').style.visibility, 'hidden');
  await g.step(15000);
  const s2 = await toReveal(g);
  assert.ok(s2 < 60, `a blind zig-zag is not the sample (${s2})`);

  // piece 3: scribble, take a new sheet, unfold untouched → exactly zero
  g.$('btnNext').tap(); await g.step(50);
  await toCutting(g);
  g.ptr(t, 'pointerdown', 120, 500); g.ptr(t, 'pointermove', 340, 300); g.ptr(t, 'pointerup', 340, 300);
  await g.step(34);
  g.$('btnReset').tap(); await g.step(34);
  g.win('keydown', { key: 'Enter', preventDefault() {} });         // keyboard "done"
  const s3 = await toReveal(g);
  assert.equal(s3, 0, 'a fresh sheet has no cuts');
  assert.equal(g.$('tier').textContent, C.I18N['zh-Hant'].tiers[4]);
  const saved = JSON.parse(g.storage['papercut.v1']);
  assert.deepEqual(saved.day.scores, [s1, s2, s3]);
  assert.equal(saved.streak.count, 1); assert.equal(saved.best, s1);
  assert.equal(g.$('btnNext').textContent, '練習隨機花樣');

  // practice: does not touch the daily record
  g.$('btnNext').tap(); await g.step(50);
  assert.equal(g.$('runLabel').textContent, '練習模式');
  await toCutting(g);
  g.ptr(t, 'pointerdown', 330, 500); g.ptr(t, 'pointermove', 345, 360); g.ptr(t, 'pointerup', 345, 360);
  g.$('btnDone').tap();
  await toReveal(g);
  assert.equal(JSON.parse(g.storage['papercut.v1']).day.scores.length, 3);
  assert.deepEqual(g.errors, []);
});

test('PAPERCUT: a finished day reopens straight into practice, in the saved language and colour', { skip }, async () => {
  const today = C.dateSeed();
  const storage = { 'papercut.v1': JSON.stringify({ day: { date: today, scores: [88.1, 40, 12.5] }, best: 88.1, streak: { last: today, count: 4 }, color: 3 }), 'wg.lang': 'en', 'wg.mute': '1' };
  const g = await boot('../papercut/index.html', { storage });
  await g.step(100);
  assert.equal(g.document.documentElement.lang, 'en');
  assert.equal(g.$('btnStart').textContent, 'Practice a random pattern');
  assert.equal(g.$('runLabel').textContent, 'Practice');
  assert.equal(g.$('readyDone').textContent, 'Today 88.1 / 40.0 / 12.5   4-day streak');
  assert.equal(g.$('btnColor').textContent, 'Paper: Jade');
  g.$('btnStart').tap(); await g.step(50);
  await toCutting(g);
  g.$('btnDone').tap();
  assert.equal(await toReveal(g), 0);
  assert.deepEqual(JSON.parse(storage['papercut.v1']).day.scores, [88.1, 40, 12.5]);
});
