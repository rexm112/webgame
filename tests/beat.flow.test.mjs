// Whole-game flow test for HUMAN METRONOME (see flow-harness.mjs). The fake clock only moves in 60 fps frames,
// so the test mirrors it exactly and knows the timestamp every tap receives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i) — the harness needs it to boot';
const C = loadCore('../beat/index.html', ['dateSeed', 'dailyTempos', 'beatMs', 'idealTime', 'analyse', 'ratingFromMs', 'rankFromAvg',
  'scoreFromMs', 'tendency', 'fmt', 'I18N', 'RANKS', 'RATINGS']);
const LEAD = 420, PAD = [195, 600];

async function open(opts) {
  const g = await boot('../beat/index.html', opts);
  const G = { g, clock: 1000, $: g.$ };                       // harness clock starts at 1000 and adds 1000/60 per frame
  G.adv = async ms => { const end = G.clock + ms; while (G.clock < end) G.clock += 1000 / 60; await g.step(ms); };
  G.until = async t => { while (G.clock < t) await G.adv(16); };
  G.tap = () => g.ptr(g.$('pad'), 'pointerdown', PAD[0], PAD[1]);
  G.key = () => g.win('keydown', { key: ' ' });
  return G;
}
const tendText = (lang, a) => {
  const k = C.tendency(a.drift, a.missing), L = C.I18N[lang];
  return k === 'missed' ? C.fmt(L.missed, { n: a.missing }) : k === 'steady' ? L.steady : C.fmt(L[k], { p: Math.abs(a.drift).toFixed(1) });
};
// plays one round: `when(k, T)` = intended offset from the ideal time of beat k; returns the analysis the game should show
async function playRound(G, { beats = 8, when = () => 0, hit = G.tap, lang = 'zh-Hans', extra = 0 } = {}) {
  const bpm = Number(G.$('bpmNum').textContent), T = C.beatMs(bpm);
  assert.equal(G.$('result').hidden, true);
  hit();                                                       // start
  const t0 = G.clock + LEAD;
  await G.adv(16);
  assert.equal(G.$('cue').textContent, C.I18N[lang].cueListen);
  await G.until(t0 + 1.02 * T); hit();                          // tapping along with the count-in is ignored
  await G.until(t0 + 3.6 * T);
  assert.equal(G.$('cue').textContent, C.I18N[lang].cueTap);
  assert.equal(G.$('taps')._cls.has('off'), false, 'tap dots appear in the silence');
  const taps = [];
  for (let k = 0; k < beats; k++) {
    await G.until(C.idealTime(t0, T, k) + when(k, T));
    hit(); taps.push(G.clock);
    assert.equal(G.g.document.querySelectorAll('#taps i').filter(d => d.className === 'hit').length, k + 1);
  }
  for (let i = 0; i < extra; i++) { await G.adv(50); hit(); }   // a ninth tap changes nothing
  assert.equal(G.$('result').hidden, true, 'no verdict while tapping');
  await G.adv(beats === 8 ? 500 : 3 * T + 80);                  // done, or gave up: three silent beats end the round
  assert.equal(G.$('result').hidden, false, 'result shown');
  const a = C.analyse(taps, t0, T);
  assert.equal(G.$('msNum').textContent, String(Math.round(a.meanAbs)), 'ms on screen matches the taps');
  assert.equal(G.$('ratingWord').textContent, C.RATINGS[C.ratingFromMs(a.meanAbs)]);
  assert.equal(G.$('tend').textContent, tendText(lang, a));
  return { bpm, T, a };
}
const cont = async G => { await G.adv(700); G.tap(); await G.adv(34); };

test('BEAT: a full daily run — count-in, 8 taps, results, summary, poster, retry, practice', { skip }, async () => {
  const G = await open(), g = G.g, tempos = C.dailyTempos(C.dateSeed());
  await G.adv(100);
  assert.equal(G.$('runLabel').textContent, '今日 #' + C.dateSeed());
  assert.equal(G.$('bpmNum').textContent, String(tempos[0]));
  assert.equal(G.$('cue').textContent, '点一下，先听 4 拍');
  assert.equal(G.$('summary').hidden, true);

  const rounds = [];
  // 1: on the grid (always a few ms late because of the frame clock → forgiven as constant latency)
  rounds.push(await playRound(G, { extra: 1 }));
  assert.equal(G.$('ratingWord').textContent, 'LOCKED IN');
  assert.ok(rounds[0].a.meanAbs < 10);
  G.tap(); await G.adv(34);
  assert.equal(G.$('result').hidden, false, 'a tap right away does not skip the result');
  await cont(G);
  assert.equal(G.$('result').hidden, true);
  assert.equal(G.$('bpmNum').textContent, String(tempos[1]));
  assert.deepEqual(g.document.querySelectorAll('#pips i').map(p => p.className), ['done', 'on', '', '', '']);

  // 2: rushing by 6 %
  rounds.push(await playRound(G, { when: (k, T) => k * T / 1.06 - k * T }));
  assert.match(G.$('tend').textContent, /^抢拍 \+[56]\.\d%$/);
  await cont(G);

  // 3: gives up after two beats
  rounds.push(await playRound(G, { beats: 2 }));
  assert.equal(G.$('tend').textContent, '漏了 6 拍');
  assert.equal(G.$('ratingWord').textContent, 'LOST');
  await cont(G);

  // 4: keyboard, dragging by 5 %
  rounds.push(await playRound(G, { hit: G.key, when: (k, T) => k * T / 0.95 - k * T }));
  assert.match(G.$('tend').textContent, /^拖拍 −[45]\.\d%$/);
  await G.adv(6100);                                            // no tap: the result moves on by itself
  assert.equal(G.$('result').hidden, true);
  assert.equal(G.$('bpmNum').textContent, String(tempos[4]));

  // 5
  rounds.push(await playRound(G, { when: k => (k % 2 ? 30 : -25) }));
  await cont(G);

  assert.equal(G.$('summary').hidden, false);
  const avg = rounds.reduce((s, r) => s + r.a.meanAbs, 0) / 5, total = Math.round(rounds.reduce((s, r) => s + C.scoreFromMs(r.a.meanAbs), 0) * 10) / 10;
  assert.equal(G.$('rankLetter').textContent, C.RANKS[C.rankFromAvg(avg)]);
  assert.equal(G.$('rankTitle').textContent, C.I18N['zh-Hans'].ranks[C.rankFromAvg(avg)][0]);
  assert.equal(G.$('sumAvg').textContent, Math.round(avg) + ' ms');
  assert.equal(G.$('sumTotal').textContent, total.toFixed(1));
  assert.equal(G.$('sumRounds').children.length, 5);
  G.$('sumRounds').children.forEach((row, i) => {
    assert.equal(row.children[0].textContent, String(tempos[i]));
    assert.equal(row.children[1].tagName, 'CANVAS');
    assert.equal(row.children[2].textContent, Math.round(rounds[i].a.meanAbs) + ' ms');
  });
  assert.match(G.$('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  const saved = JSON.parse(g.storage['beat.v1']);
  assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1);
  assert.ok(Math.abs(saved.day.best.avg - avg) < 1e-6); assert.equal(saved.best.total, total);
  G.tap(); G.key(); await G.adv(50);
  assert.equal(G.$('summary').hidden, false, 'taps do nothing on the summary');

  G.$('btnPoster').tap();
  assert.equal(G.$('modal').hidden, false);
  assert.match(G.$('posterImg').src, /^data:image\/png/);
  G.$('btnLang').tap();                                          // 简 → 繁, poster re-renders
  assert.equal(g.document.documentElement.lang, 'zh-Hant');
  assert.equal(g.storage['wg.lang'], 'zh-Hant');
  assert.equal(G.$('btnPoster').textContent, '產生戰績海報');
  assert.equal(G.$('rankTitle').textContent, C.I18N['zh-Hant'].ranks[C.rankFromAvg(avg)][0]);
  G.$('btnCopy').tap(); G.$('btnDl').tap(); G.$('btnShare').tap(); G.$('btnClose').tap();
  assert.equal(G.$('modal').hidden, true);
  G.$('btnMute').tap(); assert.equal(g.storage['wg.mute'], '1');
  G.$('btnMute').tap(); assert.equal(g.storage['wg.mute'], '0');

  G.$('btnAlt2').tap();                                          // today again
  await G.adv(50);
  assert.equal(G.$('summary').hidden, true);
  assert.equal(G.$('runLabel').textContent, '今日 #' + C.dateSeed());
  assert.equal(G.$('bpmNum').textContent, String(tempos[0]));
  assert.equal(G.$('cue').textContent, '點一下，先聽 4 拍');
  for (let i = 0; i < 5; i++) { await playRound(G, { lang: 'zh-Hant' }); await cont(G); }
  assert.equal(G.$('summary').hidden, false);
  assert.equal(JSON.parse(g.storage['beat.v1']).day.attempts, 2);
  assert.match(G.$('sumMeta').textContent, /第 2 次嘗試/);
  assert.equal(G.$('rankLetter').textContent, 'SSS', 'tapping on the grid all five rounds is the top rank');

  G.$('btnAlt1').tap();                                          // practice
  await G.adv(50);
  assert.equal(G.$('runLabel').textContent, '練習模式');
  assert.equal(G.$('summary').hidden, true);
  G.tap(); const bpm = Number(G.$('bpmNum').textContent);        // start, then never tap
  await G.adv(LEAD + 7.2 * C.beatMs(bpm));
  assert.equal(G.$('result').hidden, false);
  assert.equal(G.$('tend').textContent, '漏了 8 拍');
  assert.equal(G.$('msNum').textContent, String(Math.round(C.beatMs(bpm))));
  assert.equal(JSON.parse(g.storage['beat.v1']).day.attempts, 2, 'practice does not touch the daily record');
});

test('BEAT: starts in English or Traditional Chinese from the browser language; remembers mute', { skip }, async () => {
  const en = await open({ lang: 'en-US' }); await en.adv(50);
  assert.equal(en.$('cue').textContent, 'Tap to hear 4 beats');
  assert.equal(en.$('runLabel').textContent, 'Today #' + C.dateSeed());
  const r = await playRound(en, { lang: 'en', when: (k, T) => k * T / 1.08 - k * T });
  assert.match(en.$('tend').textContent, /^rushing \+[78]\.\d%$/);
  assert.ok(r.a.drift > 7);
  const tw = await open({ lang: 'zh-TW', storage: { 'wg.mute': '1' } }); await tw.adv(50);
  assert.equal(tw.$('cue').textContent, '點一下，先聽 4 拍');
  assert.equal(tw.$('muteX').style.display, '');
  assert.equal(tw.$('muteWave').style.display, 'none');
});
