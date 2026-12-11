// Whole-game flow test for HUMAN TUNER (see flow-harness.mjs). The strip is laid out from the app size (390 px wide in the
// harness, groove inset STRIP_PAD each side) and uses relative drag, so the test can compute the finger travel for any miss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i) — the harness needs it to boot';
const C = loadCore('../pitch/index.html', ['dateSeed', 'dailyRounds', 'posToFreq', 'freqToPos', 'cents', 'fmtCents', 'formatNote', 'scoreFromCents',
  'ratingFromCents', 'rankFromAvg', 'STRIP_PAD', 'STRIP_Y', 'LEAD', 'I18N', 'RANKS', 'RATINGS']);
const W = 390, H = 780, SW = W - 2 * C.STRIP_PAD, SY = H * C.STRIP_Y;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

async function open(opts) {
  const g = await boot('../pitch/index.html', opts);
  return { g, $: g.$, adv: ms => g.step(ms), strip: (type, x, id = 1) => g.ptr(g.$('strip'), type, x, SY, id), pad: () => g.ptr(g.$('pad'), 'pointerdown', 195, 300) };
}
// plays one round aiming `miss` cents away from the target; returns what the game should report
async function playRound(G, def, miss, { lang = 'zh-Hans', viaKeys = false } = {}) {
  const L = C.I18N[lang];
  assert.equal(G.$('result').hidden, true);
  assert.equal(G.$('btnListen').hidden, false);
  assert.equal(G.$('cue').textContent, L.cueStart);
  assert.equal(G.$('strip')._cls.has('locked'), true, 'slot is locked before listening');
  G.strip('pointerdown', 100); G.strip('pointermove', 300); G.strip('pointerup', 300);       // dragging early does nothing
  if (viaKeys) G.g.win('keydown', { key: ' ' }); else G.$('btnListen').tap();
  await G.adv(34);
  assert.equal(G.$('cue').textContent, L.cueListen);
  G.$('btnListen').tap();                                                                    // no replay
  await G.adv(C.LEAD + def.dur - 80);
  assert.equal(G.$('cue').textContent, L.cueListen, 'still sounding');
  await G.adv(140);
  assert.equal(G.$('cue').textContent, def.distract ? L.cueIgnore : L.cueHold);
  assert.equal(G.$('btnConfirm').hidden, true, 'no slider during the gap');
  await G.adv(def.gap - 200);
  assert.equal(G.$('btnConfirm').hidden, true);
  await G.adv(260);
  assert.equal(G.$('cue').textContent, L.cueFind);
  assert.equal(G.$('btnListen').hidden, true);
  assert.equal(G.$('btnConfirm').hidden, false);
  assert.equal(G.$('strip')._cls.has('locked'), false);
  assert.equal(G.$('btnConfirm')._cls.has('off'), true);
  G.$('btnConfirm').tap(); await G.adv(17);
  assert.equal(G.$('result').hidden, true, 'cannot lock in before touching the slot');
  // travel needed from the seeded start position; the knob is clamped to the slot
  const want = clamp(C.freqToPos(def.center, def.target * Math.pow(2, miss / 1200)), 0, 1);
  const x0 = 150, x1 = x0 + (want - def.start) * SW, mid = x0 + (x1 - x0) * 0.4;
  G.strip('pointerdown', x0); await G.adv(17);
  assert.equal(G.$('btnConfirm')._cls.has('off'), false, 'touching the slot arms the lock button');
  assert.equal(G.$('cue')._cls.has('off'), true);
  G.strip('pointermove', mid); await G.adv(34);
  G.strip('pointerup', mid);                                                                 // lift, listen to the silence, go again
  G.strip('pointerdown', 60); G.strip('pointermove', 60 + (x1 - mid)); G.strip('pointerup', 60 + (x1 - mid));
  await G.adv(17);
  if (viaKeys) G.g.win('keydown', { key: 'Enter' }); else G.$('btnConfirm').tap();
  await G.adv(17);
  const answer = C.posToFreq(def.center, want), c = C.cents(answer, def.target);
  assert.ok(Math.abs(c - miss) < 1e-6 || want === 0 || want === 1, 'test maths');
  assert.equal(G.$('result').hidden, false);
  assert.equal(G.$('btnConfirm').hidden, true);
  assert.equal(G.$('centsNum').textContent, C.fmtCents(c), 'cents on screen match the finger travel');
  assert.equal(G.$('ratingWord').textContent, C.RATINGS[C.ratingFromCents(c)]);
  assert.equal(G.$('dir').textContent, Math.abs(c) < 0.5 ? L.spot : c > 0 ? L.sharp : L.flat);
  assert.equal(G.$('notes').textContent, C.formatNote(def.target) + '  →  ' + C.formatNote(answer));
  return c;
}
const cont = async G => { await G.adv(700); G.pad(); await G.adv(34); };

test('PITCH: a full daily run — listen, gap, slide, lock, results, summary, poster, retry, practice', { skip }, async () => {
  const G = await open(), g = G.g, defs = C.dailyRounds(C.dateSeed());
  await G.adv(100);
  assert.equal(G.$('runLabel').textContent, '今日 #' + C.dateSeed());
  assert.equal(G.$('summary').hidden, true);
  assert.deepEqual(g.document.querySelectorAll('#pips i').map(p => p.className), ['on', '', '', '', '']);

  const misses = [38, -12, 0, 140, -2600], got = [];
  got.push(await playRound(G, defs[0], misses[0]));
  assert.equal(G.$('centsNum').textContent, '+38');
  assert.equal(G.$('dir').textContent, '偏高');
  G.pad(); await G.adv(34);
  assert.equal(G.$('result').hidden, false, 'a tap right away does not skip the verdict');
  await cont(G);
  assert.equal(G.$('result').hidden, true);
  assert.deepEqual(g.document.querySelectorAll('#pips i').map(p => p.className), ['done', 'on', '', '', '']);

  got.push(await playRound(G, defs[1], misses[1]));
  assert.equal(G.$('centsNum').textContent, '−12'); assert.equal(G.$('dir').textContent, '偏低');
  await cont(G);
  got.push(await playRound(G, defs[2], misses[2], { viaKeys: true }));                        // 4 s silence; keyboard listen + lock
  assert.equal(G.$('centsNum').textContent, '±0'); assert.equal(G.$('dir').textContent, '分毫不差');
  assert.equal(G.$('ratingWord').textContent, 'IN TUNE');
  await G.adv(700); G.strip('pointerdown', 200); G.strip('pointerup', 200); await G.adv(34);   // tapping the slot also continues
  assert.equal(G.$('result').hidden, true);
  got.push(await playRound(G, defs[3], misses[3]));                                           // the distractor round
  assert.equal(G.$('ratingWord').textContent, 'OFF KEY');
  await G.adv(9100);                                                                          // no tap: moves on by itself
  assert.equal(G.$('result').hidden, true);
  got.push(await playRound(G, defs[4], misses[4]));                                           // shoved against the end of the slot
  assert.ok(got[4] < -400 && got[4] > -2000, 'clamped at the low end: ' + got[4]);
  await cont(G);

  assert.equal(G.$('summary').hidden, false);
  const avg = got.reduce((s, c) => s + Math.abs(c), 0) / 5, total = Math.round(got.reduce((s, c) => s + C.scoreFromCents(c), 0) * 10) / 10;
  assert.equal(G.$('rankLetter').textContent, C.RANKS[C.rankFromAvg(avg)]);
  assert.equal(G.$('rankTitle').textContent, C.I18N['zh-Hans'].ranks[C.rankFromAvg(avg)][0]);
  assert.equal(G.$('sumAvg').textContent, '±' + Math.round(avg) + '¢');
  assert.equal(G.$('sumTotal').textContent, total.toFixed(1));
  assert.equal(G.$('sumRounds').children.length, 5);
  G.$('sumRounds').children.forEach((row, i) => {
    assert.equal(row.children[0].textContent, C.formatNote(defs[i].target));
    assert.equal(row.children[1].tagName, 'CANVAS');
    assert.equal(row.children[2].textContent, C.fmtCents(got[i]) + '¢');
  });
  assert.match(G.$('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  const saved = JSON.parse(g.storage['pitch.v1']);
  assert.equal(saved.day.date, C.dateSeed()); assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1);
  assert.ok(Math.abs(saved.day.best.avg - avg) < 1e-6); assert.equal(saved.best.total, total);
  G.pad(); g.win('keydown', { key: ' ' }); await G.adv(50);
  assert.equal(G.$('summary').hidden, false, 'taps do nothing on the summary');

  G.$('btnPoster').tap();
  assert.equal(G.$('modal').hidden, false);
  assert.match(G.$('posterImg').src, /^data:image\/png/);
  G.$('btnLang').tap();                                                                       // 简 → 繁, poster re-renders
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  assert.equal(G.$('btnPoster').textContent, '產生戰績海報');
  assert.equal(G.$('rankTitle').textContent, C.I18N['zh-Hant'].ranks[C.rankFromAvg(avg)][0]);
  G.$('btnCopy').tap(); G.$('btnDl').tap(); G.$('btnShare').tap(); G.$('btnClose').tap();
  assert.equal(G.$('modal').hidden, true);

  G.$('btnAlt2').tap();                                                                       // today again: same five notes
  await G.adv(50);
  assert.equal(G.$('summary').hidden, true);
  assert.equal(G.$('runLabel').textContent, '今日 #' + C.dateSeed());
  for (let i = 0; i < 5; i++) { await playRound(G, defs[i], i % 2 ? 4 : -3, { lang: 'zh-Hant' }); await cont(G); }
  assert.equal(G.$('summary').hidden, false);
  assert.equal(G.$('rankLetter').textContent, 'SSS', 'within a few cents on all five is the top rank');
  assert.equal(JSON.parse(g.storage['pitch.v1']).day.attempts, 2);
  assert.match(G.$('sumMeta').textContent, /第 2 次嘗試/);

  G.$('btnAlt1').tap();                                                                       // practice
  await G.adv(50);
  assert.equal(G.$('runLabel').textContent, '練習模式');
  assert.equal(G.$('summary').hidden, true);
  assert.equal(G.$('cue').textContent, '點一下，聽一個音');
  G.$('btnListen').tap(); await G.adv(3200);
  assert.equal(G.$('btnConfirm').hidden, false);
  g.win('keydown', { key: 'ArrowRight' }); g.win('keydown', { key: 'ArrowLeft', shiftKey: true }); await G.adv(600);   // nudging with keys counts as touching
  G.$('btnConfirm').tap(); await G.adv(17);
  assert.equal(G.$('result').hidden, false);
  assert.equal(JSON.parse(g.storage['pitch.v1']).day.attempts, 2, 'practice does not touch the daily record');
});

test('PITCH: muted → asked to turn the sound on; un-muting lets the round start; language from the browser', { skip }, async () => {
  const G = await open({ lang: 'en-US', storage: { 'wg.mute': '1' } }), g = G.g, L = C.I18N.en;
  await G.adv(50);
  assert.equal(G.$('runLabel').textContent, 'Today #' + C.dateSeed());
  assert.equal(G.$('cue').textContent, L.cueStart);
  assert.equal(G.$('muteX').style.display, '');
  G.$('btnListen').tap(); await G.adv(3500);
  assert.equal(G.$('cue').textContent, 'Turn the sound on to play');
  assert.equal(G.$('btnMute')._cls.has('nudge'), true);
  assert.equal(G.$('btnConfirm').hidden, true, 'the round never started');
  assert.equal(G.$('btnListen').hidden, false);
  G.$('btnListen').tap(); await G.adv(50);
  assert.equal(G.$('cue').textContent, L.needSound);
  G.$('btnMute').tap();
  assert.equal(g.storage['wg.mute'], '0');
  assert.equal(G.$('cue').textContent, L.cueStart);
  assert.equal(G.$('btnMute')._cls.has('nudge'), false);
  const defs = C.dailyRounds(C.dateSeed());
  const c = await playRound(G, defs[0], 25, { lang: 'en' });
  assert.equal(G.$('centsNum').textContent, '+25'); assert.equal(G.$('dir').textContent, 'sharp');
  assert.ok(Math.abs(c - 25) < 1e-6);

  const tw = await open({ lang: 'zh-TW' }); await tw.adv(50);
  assert.equal(tw.$('cue').textContent, '點一下，聽一個音');
  assert.equal(tw.$('btnConfirm').textContent, '就是這個音');
});
