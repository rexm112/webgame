// Whole-game flow for BALANCE POINT, driven through the real runtime (see flow-harness.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i)';
const C = loadCore('../balance/index.html', ['rankFromAvg', 'scoreFromMiss', 'RANKS']);
const WORDS = ['BALANCED!', 'SO CLOSE', 'WOBBLY', 'TIMBER!', '套圈了！', '套圈了！', 'RINGER!'];

async function pin(g, x, y, fromX = x - 30, fromY = y + 20) {     // drag the marker across the bench, let go
  const t = g.$('touch');
  g.ptr(t, 'pointerdown', fromX, fromY);
  for (let i = 1; i <= 5; i++) { g.ptr(t, 'pointermove', fromX + (x - fromX) * i / 5, fromY + (y - fromY) * i / 5); await g.step(17); }
  g.ptr(t, 'pointerup', x, y);
}
const readMiss = g => parseFloat(g.$('ratingSub').innerHTML.match(/(\d+\.\d\d)%/)[1]);

test('BALANCE: a full daily run — place, land, result, five rounds, summary, poster, retry, practice', { skip }, async () => {
  const g = await boot('../balance/index.html');
  await g.step(600);
  assert.equal(g.$('loader').hidden, true, 'solids built');
  assert.equal(g.$('lvl').textContent, '1/5');
  assert.match(g.$('runLabel').innerHTML, /今日挑战<b>#\d{8}<\/b>/);
  assert.equal(g.$('hint').textContent, '拖动放针，松手落下');

  // turning it with the dial, two fingers, wheel and keys never drops the solid
  const dial = g.$('dial'), t = g.$('touch');
  g.ptr(dial, 'pointerdown', 100, 740, 9); g.ptr(dial, 'pointermove', 170, 740, 9); g.ptr(dial, 'pointerup', 170, 740, 9);
  g.ptr(t, 'pointerdown', 100, 300, 1); g.ptr(t, 'pointerdown', 250, 320, 2);
  g.ptr(t, 'pointermove', 150, 300, 1); g.ptr(t, 'pointermove', 290, 320, 2);
  g.ptr(t, 'pointerup', 150, 300, 1); g.ptr(t, 'pointerup', 290, 320, 2);
  t.fire('wheel', { deltaX: 0, deltaY: 40 }); g.win('keydown', { key: 'ArrowLeft' });
  await g.step(1500);
  assert.equal(g.$('rating').hidden, true, 'still floating');
  assert.equal(g.$('lvl').textContent, '1/5');

  const misses = [];
  const spots = [[195, 528], [150, 500], [240, 560], [5, 5], [385, 775]];   // on the footprint … and two absurd corners
  for (let round = 1; round <= 5; round++) {
    assert.equal(g.$('lvl').textContent, round + '/5');
    await pin(g, ...spots[round - 1]);
    await g.step(400);
    assert.equal(g.$('rating').hidden, true, 'needle rising, solid coming down');
    await g.step(900);
    assert.equal(g.$('rating').hidden, false, 'result shown');
    assert.ok(WORDS.includes(g.$('ratingWord').textContent), g.$('ratingWord').textContent);
    assert.match(g.$('ratingSub').innerHTML, /^偏了 \d+\.\d\d%<em>\+\d+\.\d<\/em>$/);
    const miss = readMiss(g);
    assert.ok(miss >= 0 && miss < 240, 'a finite miss: ' + miss);
    if (round >= 4) assert.ok(miss > 15, 'a corner of the bench is a valid, terrible answer: ' + miss);
    assert.ok(g.$('ratingSub').innerHTML.includes('+' + C.scoreFromMiss(miss).toFixed(1)) || Math.abs(parseFloat(g.$('ratingSub').innerHTML.split('+')[1]) - C.scoreFromMiss(miss)) <= 0.1);
    misses.push(miss);
    await g.step(2200);                                             // let it tip, slide off and hit the bench
    g.ptr(t, 'pointerdown', 200, 400); g.ptr(t, 'pointerup', 200, 400);      // tap to continue
    await g.step(450);
  }
  assert.equal(g.$('summary').hidden, false);
  const avg = misses.reduce((s, v) => s + v, 0) / 5;
  assert.ok(Math.abs(parseFloat(g.$('sumAvg').textContent) - avg) < 0.02, 'average miss matches the five readings');
  assert.equal(g.$('rankLetter').textContent, C.RANKS[C.rankFromAvg(avg)]);
  assert.ok(g.$('rankTitle').textContent.length > 0 && g.$('rankQuip').textContent.length > 4);
  assert.ok(!/\{\w+\}/.test(g.$('rankQuip').textContent), 'no unfilled placeholder');
  assert.equal(g.$('sumCuts').children.length, 5);
  assert.equal(g.$('sumCuts').children[0].children[0].tagName, 'CANVAS');
  assert.match(g.$('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  const saved = JSON.parse(g.storage['balance.v1']);
  assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1); assert.ok(saved.best.total > 0);
  assert.ok(Math.abs(saved.day.best.avg - avg) < 0.02);

  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();                                            // 简 → 繁, summary and poster re-render
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.$('btnPoster').textContent, '產生戰績海報');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnShare').tap(); g.$('btnClose').tap(); g.$('btnMute').tap();
  assert.equal(g.$('modal').hidden, true);
  assert.equal(g.storage['wg.mute'], '1');

  g.$('btnAlt2').tap();                                            // retry today's set
  await g.step(700);
  assert.equal(g.$('summary').hidden, true);
  assert.equal(g.$('lvl').textContent, '1/5');
  assert.match(g.$('runLabel').innerHTML, /今日挑戰/);
  await pin(g, 200, 520); await g.step(1400);
  assert.match(g.$('ratingSub').innerHTML, /^偏了 \d+\.\d\d%/);
  g.$('btnLang').tap();                                            // 繁 → EN while a result is on screen
  assert.match(g.$('ratingSub').innerHTML, /^off by \d+\.\d\d%/);
  await g.step(6000);                                              // no tap: auto-advances
  assert.equal(g.$('lvl').textContent, '2/5');
  assert.equal(g.$('rating').hidden, true);

  g.$('btnAlt1').tap();                                            // practice: new random solids
  await g.step(700);
  assert.equal(g.$('runLabel').innerHTML, 'Practice');
  assert.equal(g.$('lvl').textContent, '1/5');
  for (let round = 1; round <= 5; round++) { await pin(g, 180 + round * 6, 515 + round * 5); await g.step(2300); g.win('keydown', { key: 'Enter' }); await g.step(450); }
  assert.equal(g.$('summary').hidden, false);
  assert.equal(JSON.parse(g.storage['balance.v1']).day.attempts, 1, 'practice and unfinished retries do not count as daily attempts');
  assert.deepEqual(g.stats.problems, []);
});

test('BALANCE: same day, same needle → same reading; a touch cancelled by a second finger drops nothing', { skip }, async () => {
  const read = async () => {
    const g = await boot('../balance/index.html'); await g.step(600);
    const t = g.$('touch');
    g.ptr(t, 'pointerdown', 120, 500, 1); g.ptr(t, 'pointerdown', 260, 520, 2);     // second finger cancels the aim
    g.ptr(t, 'pointerup', 120, 500, 1); g.ptr(t, 'pointerup', 260, 520, 2);
    await g.step(1200);
    assert.equal(g.$('rating').hidden, true);
    await pin(g, 210, 540); await g.step(1400);
    return g.$('ratingSub').innerHTML;
  };
  const a = await read(), b = await read();
  assert.match(a, /偏了 \d+\.\d\d%/);
  assert.equal(a, b);
});
