// Whole-game flow test for TUNNEL STOP (see flow-harness.mjs). The fake clock only moves in 60 fps frames,
// so the test mirrors it exactly and knows the timestamp every tap receives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, findThree } from './flow-harness.mjs';
import { loadCore } from './load-core.mjs';

const skip = findThree() ? false : 'three.js not installed (npm i) — the harness needs it to boot';
const C = loadCore('../tunnel/index.html', ['dateSeed', 'dailyRounds', 'timings', 'judge', 'fmtMiss', 'rankFromAvg', 'fmt', 'I18N', 'RANKS', 'RATINGS']);
const HOLD = 350, LIFT = 900;

async function open(opts) {
  const g = await boot('../tunnel/index.html', opts);
  const G = { g, clock: 1000, $: g.$ };                       // harness clock starts at 1000 and adds 1000/60 per frame
  G.adv = async ms => { const end = G.clock + ms; while (G.clock < end) G.clock += 1000 / 60; await g.step(ms); };
  G.until = async t => { while (G.clock < t) await G.adv(16); };
  G.tap = () => g.ptr(g.$('pad'), 'pointerdown', 195, 520);
  G.key = () => g.win('keydown', { key: ' ' });
  return G;
}
const missText = (lang, r) => r.ran ? C.I18N[lang].ran : Math.abs(r.miss) < 0.05 ? C.I18N[lang].exact : C.I18N[lang][r.miss > 0 ? 'over' : 'short'];
const shown = r => r.ran ? '+' + r.miss.toFixed(1) : C.fmtMiss(r.miss);

// drives one round: brake `offset` seconds away from the true mark time (or never), returns what the game must show
async function drive(G, spec, { offset = 0, never = false, hit = G.tap, lang = 'zh-Hans', early = true } = {}) {
  const tm = C.timings(spec);
  assert.equal(G.$('result').hidden, true);
  assert.equal(G.$('cue').textContent, C.I18N[lang].cueStart);
  hit();                                                       // dispatch
  const t0 = G.clock;
  await G.adv(16);
  assert.equal(G.$('cue').textContent, C.I18N[lang].cueBrake);
  if (early) {                                                 // braking while the train is still in the open does nothing
    await G.until(t0 + tm.tIn * 500); hit();
    await G.until(t0 + tm.tIn * 1000 - 40); hit();
    await G.adv(HOLD + LIFT + 100 < (tm.hidden - 0.5) * 1000 ? 120 : 16);
    assert.equal(G.$('result').hidden, true, 'an early tap is ignored');
    assert.equal(G.$('cue').textContent, C.I18N[lang].cueBrake);
  }
  let exp;
  if (never) {
    await G.until(t0 + tm.tOut * 1000 - 40);
    assert.equal(G.$('result').hidden, true, 'still in the tunnel');
    for (let i = 0; i < 130 && G.$('result').hidden; i++) await G.adv(16);   // bursts out, runs off the screen, then the verdict
    assert.ok(G.clock - (t0 + tm.tOut * 1000) > 150, 'the train is seen leaving before the verdict');
    exp = C.judge(spec, null);
  } else {
    await G.until(t0 + (tm.tMark + offset) * 1000);
    const tTap = (G.clock - t0) / 1000;
    hit(); exp = C.judge(spec, tTap);
    assert.equal(exp.ran, false, 'test taps inside the tunnel');
    await G.adv(HOLD + LIFT - 60);
    assert.equal(G.$('result').hidden, true, 'the wall is still lifting');
    await G.adv(140);
  }
  assert.equal(G.$('result').hidden, false, 'result shown');
  assert.equal(G.$('missNum').textContent, shown(exp), 'metres match the core at the tap time');
  assert.equal(G.$('ratingWord').textContent, C.RATINGS[exp.rating]);
  assert.equal(G.$('missText').textContent, missText(lang, exp));
  return exp;
}
async function next(G, hit = G.tap) {
  await G.adv(100); hit();                                     // too soon after the result: ignored
  await G.adv(16);
  assert.equal(G.$('result').hidden, false);
  await G.adv(600); hit();
  await G.adv(16);
}

test('TUNNEL STOP: a full daily run — dispatch, blind brake, reveal, five rounds, summary, poster, retry, practice', { skip }, async () => {
  const G = await open(), { $ } = G, today = C.dateSeed(), specs = C.dailyRounds(today);
  await G.adv(100);
  assert.equal($('runLabel').textContent, `今日 #${today}`);
  assert.equal($('summary').hidden, true);
  assert.equal(G.g.document.querySelectorAll('#pips i')[0].className, 'on');

  const res = [];
  res.push(await drive(G, specs[0], { offset: 0.12 }));        // a touch late: past the mark
  assert.ok(res[0].miss > 0);
  await next(G);
  assert.equal($('result').hidden, true);
  assert.equal(G.g.document.querySelectorAll('#pips i')[0].className, 'done');
  assert.equal(G.g.document.querySelectorAll('#pips i')[1].className, 'on');
  res.push(await drive(G, specs[1], { offset: -0.2 }));        // early: short of the mark
  assert.ok(res[1].miss < 0);
  await next(G);
  res.push(await drive(G, specs[2], { never: true }));         // never brakes: bursts out of the far portal
  assert.ok(res[2].ran && res[2].score === 0);
  await next(G);
  res.push(await drive(G, specs[3], { offset: 0 }));           // as close as a 60 fps frame allows on the accelerating train
  assert.ok(res[3].pct < 3, `near the mark: ${res[3].pct}`);
  await G.adv(7200);                                           // no tap: the result moves on by itself
  assert.equal($('result').hidden, true);
  res.push(await drive(G, specs[4], { offset: 0.05, hit: G.key }));   // keyboard works too
  await next(G, G.key);

  assert.equal($('summary').hidden, false);
  const avg = res.reduce((s, r) => s + Math.abs(r.miss), 0) / 5, pct = res.reduce((s, r) => s + r.pct, 0) / 5;
  const total = Math.round(res.reduce((s, r) => s + r.score, 0) * 10) / 10, rank = C.rankFromAvg(pct);
  assert.equal($('sumAvg').textContent, `±${avg.toFixed(1)} 米`);
  assert.equal($('sumTotal').textContent, total.toFixed(1));
  assert.equal($('rankLetter').textContent, C.RANKS[rank]);
  assert.equal($('rankTitle').textContent, C.I18N['zh-Hans'].ranks[rank][0]);
  assert.equal($('sumRounds').children.length, 5);
  assert.equal($('sumRounds').children[2].children[1].textContent, `+${res[2].miss.toFixed(1)} 米`);
  assert.equal($('sumRounds').children[1].children[1].textContent, `${C.fmtMiss(res[1].miss)} 米`);
  assert.match($('sumMeta').textContent, /第 1 次尝试.*连续 1 天.*最高 \d/);
  let saved = JSON.parse(G.g.storage['tunnel.v1']);
  assert.equal(saved.day.date, today); assert.equal(saved.day.attempts, 1); assert.equal(saved.streak.count, 1);
  assert.ok(Math.abs(saved.day.best.pct - pct) < 1e-9); assert.equal(saved.best.total, total);

  $('btnPoster').tap();
  assert.equal($('modal').hidden, false);
  assert.match($('posterImg').src, /^data:image\/png/);
  $('btnLang').tap();                                          // 简 → 繁, the open poster re-renders
  assert.equal(G.g.document.documentElement.lang, 'zh-Hant');
  assert.equal($('btnPoster').textContent, '產生戰績海報');
  assert.equal($('rankTitle').textContent, C.I18N['zh-Hant'].ranks[rank][0]);
  assert.equal($('btnAlt2').textContent, '重開今日');
  $('btnCopy').tap(); $('btnDl').tap(); $('btnClose').tap(); $('btnMute').tap();
  assert.equal($('modal').hidden, true);
  assert.equal(G.g.storage['wg.mute'], '1'); assert.equal(G.g.storage['wg.lang'], 'zh-Hant');
  G.g.win('keydown', { key: ' ' });                            // keys do nothing on the summary
  assert.equal($('summary').hidden, false);

  $('btnAlt2').tap();                                          // drive today again: same five tunnels
  await G.adv(50);
  assert.equal($('summary').hidden, true);
  const again = await drive(G, specs[0], { offset: 0.12, lang: 'zh-Hant' });
  assert.equal(shown(again), shown(res[0]), 'same day, same tunnel, same tap → same reading');
  await next(G);
  for (let i = 1; i < 5; i++) { await drive(G, specs[i], { never: true, lang: 'zh-Hant', early: false }); await next(G); }
  assert.equal($('summary').hidden, false);
  saved = JSON.parse(G.g.storage['tunnel.v1']);
  assert.equal(saved.day.attempts, 2);
  assert.ok(Math.abs(saved.day.best.pct - pct) < 1e-9, 'a worse second attempt does not replace today’s best');
  assert.match($('sumMeta').textContent, /第 2 次嘗試/);

  $('btnAlt1').tap();                                          // practice: new random tunnels, daily record untouched
  await G.adv(50);
  assert.equal($('runLabel').textContent, '練習模式');
  assert.equal($('summary').hidden, true);
  G.tap(); await G.adv(40000);                                 // dispatch and never brake
  assert.equal($('result').hidden, true, 'after the result timed out the next tunnel is waiting');
  assert.equal(G.g.document.querySelectorAll('#pips i')[0].className, 'done');
  G.tap(); await G.adv(700); G.tap(); G.tap();                 // hammering the brake in the open is harmless
  await G.adv(30000);
  assert.equal(JSON.parse(G.g.storage['tunnel.v1']).day.attempts, 2);
  assert.deepEqual(G.g.stats.problems, []);
});

test('TUNNEL STOP: English with sound off, braking the instant the nose goes dark', { skip }, async () => {
  const G = await open({ lang: 'en-US', storage: { 'wg.mute': '1' } }), { $ } = G, spec = C.dailyRounds(C.dateSeed())[0], tm = C.timings(spec);
  await G.adv(60);
  assert.equal(G.g.document.documentElement.lang, 'en');
  assert.equal($('cue').textContent, 'Tap to dispatch');
  assert.equal($('muteX').style.display, '');
  assert.equal($('muteWave').style.display, 'none');
  G.tap(); const t0 = G.clock;
  await G.until(t0 + tm.tIn * 1000 + 1);
  const tTap = (G.clock - t0) / 1000; G.tap();
  const exp = C.judge(spec, tTap);
  await G.adv(HOLD + LIFT + 80);
  assert.equal($('missNum').textContent, C.fmtMiss(exp.miss));
  assert.ok(exp.miss < 0 && exp.pct > 90, 'almost the whole hidden distance short');
  assert.equal($('missText').textContent, 'short of the mark');
  assert.equal($('ratingWord').textContent, 'WAY OFF');
  G.tap(); await G.adv(700); G.tap(); await G.adv(30);
  assert.equal($('cue').textContent, 'Tap to dispatch');
});
