// Whole-game flow for 3-SECOND WITNESS (see flow-harness.mjs): the real runtime script, driven by taps, drags and frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'flow harness needs three.js installed (npm i)';
const C = loadCore('../witness/index.html', ['dateSeed', 'dailyCases', 'CAT', 'I18N', 'credibility', 'startAnswers']);
const TODAY = C.dateSeed(), CASES = C.dailyCases(TODAY);
const W = 390, SL_PAD = 48, sliderX = v => SL_PAD + v * (W - 2 * SL_PAD);   // same mapping as the game
const score = g => parseFloat(g.$('scoreNum').innerHTML);
const visibleTabs = g => { const out = []; for (let f = 0; f < 10; f++) if (!g.$('tab' + f).hidden) out.push(f); return out; };

async function toRecall(g, cs) {
  await g.step(50);
  assert.equal(g.$('ready').hidden, true);
  assert.equal(g.$('clock').hidden, false);
  assert.equal(g.$('clockNum').textContent, '3');
  assert.equal(g.$('panel').hidden, true, 'no controls while looking');
  await g.step(3050);                                              // exactly 3 s of looking
  assert.equal(g.$('clock').hidden, true);
  assert.ok(g.$('photo')._cls.has('gone'), 'the photo is snatched away');
  await g.step(600);
  assert.equal(g.$('panel').hidden, false);
  assert.ok(!g.$('photo')._cls.has('gone'), 'a blank sketch card is back');
  if (cs) assert.deepEqual(visibleTabs(g), cs.asked, 'only the asked features have tabs');
}
function answer(g, cs, f, value) {                                 // through the real controls
  g.$('tab' + f).tap();
  if (f < C.CAT) {
    assert.equal(g.$('opts').hidden, false); assert.equal(g.$('slider').hidden, true);
    const ch = cs.choices[f];
    for (let i = 0; i < 6; i++) assert.equal(g.$('opt' + i).hidden, i >= ch.length);
    g.$('opt' + ch.indexOf(value)).tap();
  } else {
    assert.equal(g.$('slider').hidden, false); assert.equal(g.$('opts').hidden, true);
    const s = g.$('slider');
    g.ptr(s, 'pointerdown', 195, 700); g.ptr(s, 'pointermove', sliderX(value) + 20, 700); g.ptr(s, 'pointermove', sliderX(value), 700); g.ptr(s, 'pointerup', sliderX(value), 700);
  }
  assert.ok(g.$('tab' + f).className.includes('ok'), 'tab shows the feature as answered');
}
async function reveal(g) {
  await g.step(60);
  assert.equal(g.$('panel').hidden, true);
  assert.equal(g.$('sheet').hidden, false);
  assert.equal(g.$('pair').hidden, false, 'suspect and sketch side by side');
  assert.equal(g.$('photo').hidden, true);
  await g.step(2200);
  assert.equal(g.$('tier').className, 'on');
  return score(g);
}

test('WITNESS: three daily faces, poster, language switch, then practice', { skip }, async () => {
  const g = await boot('../witness/index.html');
  await g.step(100);
  assert.equal(g.$('ready').hidden, false);
  assert.equal(g.$('btnStart').textContent, '看嫌疑人');
  assert.equal(g.$('runLabel').textContent, `第 ${TODAY} 号案`);
  g.$('opt0').tap(); g.$('tab1').tap(); g.$('btnDone').tap();       // nothing to do before a face is shown
  assert.equal(g.$('sheet').hidden, true);

  // --- face 1: rebuilt exactly ---
  g.$('btnStart').tap();
  await g.step(20);
  assert.equal(g.$('cue').textContent, '记住这张脸');
  g.$('opt0').tap();                                                // poking during the preview does nothing
  await toRecall(g, CASES[0]);
  for (const f of CASES[0].asked) answer(g, CASES[0], f, CASES[0].face[f]);
  g.$('btnDone').tap();
  const s1 = await reveal(g);
  assert.equal(s1, 99.9);
  assert.equal(g.$('tier').textContent, '人形监控探头');
  assert.ok(g.$('quip').textContent.length > 4);
  assert.ok(g.$('crime').textContent.includes('#' + CASES[0].no));
  assert.deepEqual(JSON.parse(g.storage['witness.v1']).day, { date: TODAY, scores: [99.9] });
  assert.equal(g.$('btnNext').textContent, '下一张脸');

  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();                                             // 简 → 繁, poster re-renders
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.$('tier').textContent, '人形監視器');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnMute').tap(); g.$('btnMute').tap(); g.$('btnClose').tap();
  assert.equal(g.$('modal').hidden, true);

  // --- face 2: one wrong pick, the slider used, then the clock runs out ---
  g.$('btnNext').tap();
  const c2 = CASES[1];
  await toRecall(g, c2);
  const firstCat = c2.asked.find(f => f < C.CAT), wrong = c2.choices[firstCat].find(o => o !== c2.face[firstCat]);
  answer(g, c2, firstCat, wrong);
  const slide = c2.asked.find(f => f >= C.CAT);
  answer(g, c2, slide, c2.face[slide]);
  const expect2 = (() => { const a = C.startAnswers(c2); a[firstCat] = wrong; a[slide] = c2.face[slide]; return C.credibility(a, c2); })();
  await g.step(c2.limit * 1000 - 1500);
  assert.equal(g.$('panel').hidden, false, 'still sketching just before the limit');
  await g.step(1600);
  const s2 = await reveal(g);
  assert.equal(s2, expect2, 'score matches what was actually entered');
  assert.ok(s2 < 60);

  // --- face 3: everything through auto-advance and tabs, one feature left blank, done early ---
  g.$('btnNext').tap();
  const c3 = CASES[2];
  await toRecall(g, c3);
  const skipF = c3.asked[c3.asked.length - 1];
  for (const f of c3.asked) if (f !== skipF) answer(g, c3, f, c3.face[f]);
  assert.ok(g.$('tab' + skipF).className.includes('on'), 'auto-advance lands on the one feature still missing');
  g.win('keydown', { key: 'Enter', preventDefault() {} });         // Enter = done
  const s3 = await reveal(g);
  assert.ok(s3 > 60 && s3 < 99.9, 'nearly right: ' + s3);
  const saved = JSON.parse(g.storage['witness.v1']);
  assert.deepEqual(saved.day.scores, [s1, s2, s3]);
  assert.equal(saved.streak.count, 1);
  assert.equal(saved.best, 99.9);
  assert.equal(g.$('btnNext').textContent, '練習隨機面孔');

  // --- practice: does not touch the daily record ---
  g.$('btnNext').tap();
  await g.step(30);
  assert.equal(g.$('runLabel').textContent, '練習模式');
  await toRecall(g, null);
  g.$('btnDone').tap();                                            // gave up at once
  assert.equal(await reveal(g), 0);
  assert.equal(g.$('tier').textContent, '建議警方別信你');
  assert.deepEqual(JSON.parse(g.storage['witness.v1']).day.scores, [s1, s2, s3]);
  g.$('btnPoster').tap(); assert.equal(g.$('modal').hidden, false); g.win('keydown', { key: 'Escape' }); assert.equal(g.$('modal').hidden, true);
});

test('WITNESS: a reload resumes at the next unseen face; an untouched sketch scores nothing', { skip }, async () => {
  const storage = { 'witness.v1': JSON.stringify({ day: { date: TODAY, scores: [71.5] }, best: 71.5, streak: { last: TODAY, count: 4 } }), 'wg.lang': 'en' };
  const g = await boot('../witness/index.html', { storage });
  await g.step(100);
  assert.equal(g.$('runLabel').textContent, 'Case ' + TODAY);
  assert.match(g.$('readyDone').textContent, /Today 71\.5.*4-day streak/);
  g.$('btnStart').tap();
  await toRecall(g, CASES[1]);                                      // face 2, not face 1 again
  await g.step(CASES[1].limit * 1000 + 200);                        // never touched
  assert.equal(await reveal(g), 0);
  assert.equal(g.$('tier').textContent, 'Please Stop Helping');
  const saved = JSON.parse(g.storage['witness.v1']);
  assert.deepEqual(saved.day.scores, [71.5, 0]);
  assert.equal(saved.streak.count, 4, 'same day, streak unchanged');
  assert.equal(saved.best, 71.5);
});
