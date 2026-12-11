// Whole-game flow test for HUMAN PROTRACTOR (see flow-harness.mjs): real pointer drags around the pivot, real state machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i) — the harness needs it to boot';
const C = loadCore('../angle/index.html', ['dateSeed', 'dailyRounds', 'layout', 'missOf', 'fmtMiss', 'scoreFromMiss', 'ratingFromMiss',
  'rankFromAvg', 'RANKS', 'RATINGS', 'I18N']);
const D = Math.PI / 180, L = C.layout(390, 780);                  // the harness reports a 390×780 app
const at = (bearing, r = 118) => [L.px + Math.cos(bearing * D) * r, L.py - Math.sin(bearing * D) * r];

// drags the finger around the pivot from `from` to `to` (signed turn from the baseline, counter-clockwise positive)
async function turn(g, spec, from, to) {
  const pad = g.$('pad'), n = Math.max(1, Math.ceil(Math.abs(to - from) / 3));
  g.ptr(pad, 'pointerdown', ...at(spec.base + from));
  for (let i = 1; i <= n; i++) { g.ptr(pad, 'pointermove', ...at(spec.base + from + (to - from) * i / n)); if (i % 10 === 0) await g.step(17); }
  g.ptr(pad, 'pointerup', ...at(spec.base + to));
  await g.step(17);
}
function expectResult(g, spec, ans, lang = 'zh-Hans') {
  const miss = C.missOf(ans, spec.target), Lg = C.I18N[lang];
  assert.equal(g.$('result').hidden, false, 'result shown');
  assert.ok(Math.abs(parseFloat(g.$('answer').textContent) - ans) <= 0.1, `reading ${g.$('answer').textContent} vs ${ans}`);
  assert.equal(g.$('missNum').textContent, C.fmtMiss(miss));
  assert.equal(g.$('missNote').textContent, miss > 0 ? Lg.over : miss < 0 ? Lg.under : Lg.exact);
  assert.equal(g.$('ratingWord').textContent, C.RATINGS[C.ratingFromMiss(miss)]);
  assert.equal(g.$('btnOk').hidden, true);
  return miss;
}
const tapOn = async g => { await g.step(700); g.ptr(g.$('pad'), 'pointerdown', 195, 420); g.ptr(g.$('pad'), 'pointerup', 195, 420); await g.step(34); };
const pips = g => g.document.querySelectorAll('#pips i').map(p => p.className);

test('ANGLE: a full daily run — turn, adjust, lock, reveal, five rounds, summary, poster, retry, practice', { skip }, async () => {
  const g = await boot('../angle/index.html'), specs = C.dailyRounds(C.dateSeed()), misses = [];
  await g.step(100);
  assert.equal(g.$('runLabel').textContent, '今日 #' + C.dateSeed());
  assert.equal(g.$('target').textContent, specs[0].target + '°');
  assert.equal(g.$('cue').textContent, '拖动，转动指针');
  assert.equal(g.$('summary').hidden, true); assert.equal(g.$('result').hidden, true);
  assert.deepEqual(pips(g), ['on', '', '', '', '']);

  // nothing can be locked before the hand has moved; a touch on the pivot has no bearing
  assert.ok(g.$('btnOk')._cls.has('off'));
  g.$('btnOk').tap(); g.win('keydown', { key: 'Enter' });
  g.ptr(g.$('pad'), 'pointerdown', L.px + 3, L.py - 2); g.ptr(g.$('pad'), 'pointerup', L.px + 3, L.py - 2);
  await g.step(34);
  assert.equal(g.$('result').hidden, true); assert.ok(g.$('btnOk')._cls.has('off'));

  // 1 acute: overshoot by 4°, then come back 1° before locking
  let s = specs[0];
  await turn(g, s, 0, s.target + 4);
  assert.ok(!g.$('btnOk')._cls.has('off'), 'lock button wakes up');
  assert.ok(g.$('cue')._cls.has('off'), 'hint goes away once the hand moves');
  assert.equal(g.$('answer').textContent, '', 'no reading while turning');
  await turn(g, s, s.target + 4, s.target + 3);
  g.$('btnOk').tap(); await g.step(34);
  misses.push(expectResult(g, s, s.target + 3)); assert.equal(misses[0], 3);
  g.ptr(g.$('pad'), 'pointerdown', 195, 420); await g.step(34);
  assert.equal(g.$('result').hidden, false, 'a tap right away does not skip the result');
  g.ptr(g.$('pad'), 'pointerup', 195, 420);
  await tapOn(g);
  assert.equal(g.$('result').hidden, true);
  assert.equal(g.$('target').textContent, specs[1].target + '°');
  assert.equal(g.$('answer').textContent, '');
  assert.deepEqual(pips(g), ['done', 'on', '', '', '']);
  assert.ok(g.$('btnOk')._cls.has('off'), 'each round starts on the baseline');

  // 2 obtuse: 7° short
  s = specs[1];
  await turn(g, s, 0, s.target - 7);
  g.$('btnOk').tap(); await g.step(34);
  misses.push(expectResult(g, s, s.target - 7)); assert.equal(misses[1], -7);
  await tapOn(g);

  // 3 reflex: dragged the long way round, across the ±180° seam, dead on; then left alone → moves on by itself
  s = specs[2]; assert.ok(s.target > 180);
  await turn(g, s, 0, s.target);
  g.$('btnOk').tap(); await g.step(34);
  misses.push(expectResult(g, s, s.target)); assert.equal(misses[2], 0);
  assert.equal(g.$('ratingWord').textContent, 'TO SPEC');
  await g.step(6100);
  assert.equal(g.$('result').hidden, true, 'auto-advance');
  assert.equal(g.$('target').textContent, specs[3].target + '°');

  // 4 tilted baseline: 5° short by drag, six 1° nudges up, one down, one up → 1° over; Enter locks
  s = specs[3];
  await turn(g, s, 0, s.target - 5);
  for (let i = 0; i < 6; i++) g.win('keydown', { key: 'ArrowUp' });
  g.win('keydown', { key: 'ArrowLeft' }); g.win('keydown', { key: 'ArrowRight' });
  g.win('keydown', { key: 'Enter' }); await g.step(34);
  misses.push(expectResult(g, s, s.target + 1)); assert.equal(misses[3], 1);
  await g.step(700); g.win('keydown', { key: 'Enter' }); await g.step(34);
  assert.equal(g.$('result').hidden, true);

  // 5 clockwise and/or tiny: measured in the round's own direction
  s = specs[4];
  assert.equal(g.$('cue')._cls.has('off'), s.dir > 0, 'clockwise rounds say so');
  if (s.dir < 0) assert.equal(g.$('cue').textContent, '顺时针量');
  await turn(g, s, 0, s.dir * (s.target + 2));
  g.$('btnOk').tap(); await g.step(34);
  misses.push(expectResult(g, s, s.target + 2)); assert.equal(misses[4], 2);
  await tapOn(g);

  // summary
  assert.equal(g.$('summary').hidden, false);
  const avg = misses.reduce((a, m) => a + Math.abs(m), 0) / 5, total = Math.round(misses.reduce((a, m) => a + C.scoreFromMiss(m), 0) * 10) / 10;
  assert.equal(g.$('sumAvg').textContent, '±' + avg.toFixed(1) + '°');
  assert.equal(g.$('sumTotal').textContent, total.toFixed(1));
  assert.equal(g.$('rankLetter').textContent, C.RANKS[C.rankFromAvg(avg)]);
  assert.equal(g.$('rankTitle').textContent, C.I18N['zh-Hans'].ranks[C.rankFromAvg(avg)][0]);
  specs.forEach((sp, i) => assert.equal(g.$('dcap' + i).innerHTML, `${sp.target}°<br><b>${C.fmtMiss(misses[i])}</b>`));
  assert.equal(g.$('dial0').width, 200);
  assert.match(g.$('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  assert.deepEqual(pips(g), ['done', 'done', 'done', 'done', 'done']);
  const saved = JSON.parse(g.storage['angle.v1']);
  assert.equal(saved.day.date, C.dateSeed()); assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1);
  assert.ok(Math.abs(saved.day.best.avg - avg) < 1e-9); assert.equal(saved.best.total, total);
  g.ptr(g.$('pad'), 'pointerdown', 195, 420); g.win('keydown', { key: 'Enter' }); await g.step(50);
  assert.equal(g.$('summary').hidden, false, 'taps do nothing on the summary');

  g.$('btnPoster').tap();
  assert.equal(g.$('modal').hidden, false);
  assert.match(g.$('posterImg').src, /^data:image\/png/);
  g.$('btnLang').tap();                                            // 简 → 繁, poster re-renders
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  assert.equal(g.$('btnPoster').textContent, '產生戰績海報');
  assert.equal(g.$('rankTitle').textContent, C.I18N['zh-Hant'].ranks[C.rankFromAvg(avg)][0]);
  g.$('btnCopy').tap(); g.$('btnDl').tap(); g.$('btnShare').tap(); g.$('btnClose').tap();
  assert.equal(g.$('modal').hidden, true);
  g.$('btnMute').tap(); assert.equal(g.storage['wg.mute'], '1');
  g.$('btnMute').tap(); assert.equal(g.storage['wg.mute'], '0');

  // today again: every round dead on (the reflex one by going back the short way) → SSS
  g.$('btnAlt2').tap(); await g.step(50);
  assert.equal(g.$('summary').hidden, true);
  assert.equal(g.$('runLabel').textContent, '今日 #' + C.dateSeed());
  assert.equal(g.$('target').textContent, specs[0].target + '°');
  for (let i = 0; i < 5; i++) {
    s = specs[i];
    const swing = i === 2 ? -s.dir * (360 - s.target) : s.dir * s.target;
    await turn(g, s, 0, swing);
    g.$('btnOk').tap(); await g.step(34);
    assert.equal(expectResult(g, s, s.target, 'zh-Hant'), 0);
    await tapOn(g);
  }
  assert.equal(g.$('summary').hidden, false);
  assert.equal(g.$('rankLetter').textContent, 'SSS');
  assert.equal(g.$('sumAvg').textContent, '±0.0°'); assert.equal(g.$('sumTotal').textContent, '500.0');
  assert.equal(JSON.parse(g.storage['angle.v1']).day.attempts, 2);
  assert.match(g.$('sumMeta').textContent, /第 2 次嘗試/);

  // practice: new angles, daily record untouched
  g.$('btnAlt1').tap(); await g.step(50);
  assert.equal(g.$('runLabel').textContent, '練習模式');
  assert.equal(g.$('summary').hidden, true);
  const tgt = parseInt(g.$('target').textContent, 10);
  assert.ok(tgt >= 20 && tgt < 90, 'practice round 1 is an acute angle too');
  await turn(g, { base: 0 }, 0, tgt + 20);
  g.$('btnOk').tap(); await g.step(34);
  assert.equal(g.$('missNum').textContent, '+20.0°');
  assert.equal(g.$('ratingWord').textContent, 'REDRAW');
  assert.equal(g.$('missNote').textContent, '轉多了');
  assert.equal(JSON.parse(g.storage['angle.v1']).day.attempts, 2, 'practice does not touch the daily record');
});

test('ANGLE: going past a full turn stops, the wrong way round reads as a huge angle, language and mute are remembered', { skip }, async () => {
  const en = await boot('../angle/index.html', { lang: 'en-US' }), s = C.dailyRounds(C.dateSeed())[0];
  await en.step(50);
  assert.equal(en.$('cue').textContent, 'Drag to turn the hand');
  assert.equal(en.$('runLabel').textContent, 'Today #' + C.dateSeed());
  assert.equal(en.$('btnOk').textContent, 'LOCK IT');
  await turn(en, s, 0, 460);                                       // more than a full turn: the hand stops at 359.9°
  en.$('btnOk').tap(); await en.step(34);
  assert.equal(en.$('answer').textContent, '359.9°');
  assert.equal(en.$('missNum').textContent, C.fmtMiss(C.missOf(359.9, s.target)));
  assert.equal(en.$('missNote').textContent, 'short');
  await tapOn(en);
  const s2 = C.dailyRounds(C.dateSeed())[1];
  await turn(en, s2, 0, -10);                                      // 10° the wrong way = a 350° reading
  en.$('btnOk').tap(); await en.step(34);
  assert.equal(en.$('answer').textContent, '350.0°');
  assert.equal(en.$('missNum').textContent, C.fmtMiss(C.missOf(350, s2.target)));

  const tw = await boot('../angle/index.html', { lang: 'zh-TW', storage: { 'wg.mute': '1' } }); await tw.step(50);
  assert.equal(tw.$('cue').textContent, '拖動，轉動指針');
  assert.equal(tw.$('muteX').style.display, ''); assert.equal(tw.$('muteWave').style.display, 'none');
  const saved = await boot('../angle/index.html', { lang: 'en-US', storage: { 'wg.lang': 'zh-Hans' } }); await saved.step(50);
  assert.equal(saved.$('btnOk').textContent, '定了');
});
