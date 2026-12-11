import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../beat/index.html', ['mulberry32', 'dateSeed', 'dayBefore', 'nextStreak', 'hashSeed', 'dailyTempos', 'beatMs',
  'idealTime', 'median', 'analyse', 'scoreFromMs', 'ratingFromMs', 'rankFromAvg', 'tendency', 'RANKS', 'RATINGS', 'BEATS', 'COUNT_IN',
  'ROUNDS', 'OFFSET_CAP', 'fmt', 'wrapText', 'I18N', 'pickLang']);
const T = 600, t0 = 1000;
const on = (k, d = 0) => C.idealTime(t0, T, k) + d;
const eight = f => Array.from({ length: 8 }, (_, k) => on(k, f(k)));

test('daily tempos: same for everyone that day, five rounds in the intended ranges', () => {
  assert.deepEqual(C.dailyTempos(20261211), C.dailyTempos(20261211));
  let differs = 0;
  for (let d = 0; d < 400; d++) {
    const t = C.dailyTempos(20260101 + d);
    assert.equal(t.length, C.ROUNDS);
    assert.ok(t[0] >= 90 && t[0] <= 110, 'comfortable ' + t[0]);
    assert.ok(t[1] >= 60 && t[1] <= 70, 'slow ' + t[1]);
    assert.ok(t[2] >= 140 && t[2] <= 160, 'fast ' + t[2]);
    assert.ok([83, 97, 113, 123, 131].includes(t[3]), 'awkward ' + t[3]);
    assert.ok(t[4] >= 48 && t[4] <= 200 && Number.isInteger(t[4]), 'surprise ' + t[4]);
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(t[4] - t[i]) >= 12, 'surprise is not a repeat');
    if (String(t) !== String(C.dailyTempos(20260102 + d))) differs++;
  }
  assert.ok(differs > 390);
});

test('grid: the first tap is due one full count-in after the first click', () => {
  assert.equal(C.COUNT_IN, 4); assert.equal(C.BEATS, 8);
  assert.equal(C.beatMs(120), 500);
  assert.equal(C.idealTime(1000, 500, 0), 3000);
  assert.equal(C.idealTime(1000, 500, 7), 6500);
});

test('perfect taps: 0 ms, no drift, top rating and rank', () => {
  const a = C.analyse(eight(() => 0), t0, T);
  assert.equal(a.meanAbs, 0); assert.equal(a.missing, 0); assert.equal(a.offset, 0);
  assert.ok(Math.abs(a.drift) < 1e-9);
  assert.equal(C.scoreFromMs(a.meanAbs), 100);
  assert.equal(C.ratingFromMs(a.meanAbs), 0); assert.equal(C.rankFromAvg(a.meanAbs), 0);
  assert.equal(C.tendency(a.drift, a.missing), 'steady');
});

test('constant latency: +40 ms is forgiven, +120 ms is only forgiven up to the cap', () => {
  const a = C.analyse(eight(() => 40), t0, T);
  assert.equal(a.offset, 40); assert.ok(a.meanAbs < 1e-9);
  a.raw.forEach(e => assert.equal(e, 40));                      // the timeline still shows what really happened
  const b = C.analyse(eight(() => 120), t0, T);
  assert.equal(b.offset, C.OFFSET_CAP); assert.ok(Math.abs(b.meanAbs - 60) < 1e-9);
  const c = C.analyse(eight(() => -90), t0, T);
  assert.equal(c.offset, -C.OFFSET_CAP); assert.ok(Math.abs(c.meanAbs - 30) < 1e-9);
  assert.equal(C.tendency(b.drift, b.missing), 'steady');
});

test('a steady 5 % rush reads as about +5 % with an error that keeps growing', () => {
  const a = C.analyse(Array.from({ length: 8 }, (_, k) => on(0) + k * T / 1.05), t0, T);
  assert.ok(Math.abs(a.drift - 5) < 0.01, String(a.drift));
  assert.equal(C.tendency(a.drift, a.missing), 'rushing');
  for (let k = 1; k < 8; k++) assert.ok(a.raw[k] < a.raw[k - 1], 'more and more early');
  assert.ok(a.meanAbs > 40 && a.meanAbs < 80, String(a.meanAbs));
  const d = C.analyse(Array.from({ length: 8 }, (_, k) => on(0) + k * T / 0.94), t0, T);
  assert.ok(Math.abs(d.drift + 6) < 0.01); assert.equal(C.tendency(d.drift, d.missing), 'dragging');
  for (let k = 1; k < 8; k++) assert.ok(d.raw[k] > d.raw[k - 1]);
});

test('missing beats cost a whole beat each; no taps at all is the worst case', () => {
  const a = C.analyse([on(0), on(1)], t0, T);
  assert.equal(a.missing, 6); assert.equal(a.raw.length, 2); assert.equal(a.adj.length, 8);
  assert.ok(Math.abs(a.meanAbs - 6 * T / 8) < 1e-9);
  assert.equal(C.tendency(a.drift, a.missing), 'missed');
  const none = C.analyse([], t0, T);
  assert.equal(none.missing, 8); assert.equal(none.meanAbs, T); assert.equal(none.drift, 0);
  assert.equal(C.rankFromAvg(none.meanAbs), 4); assert.equal(C.ratingFromMs(none.meanAbs), 3);
  // a wildly late tap never costs more than a missed beat
  const late = C.analyse(eight(k => (k === 7 ? 5000 : 0)), t0, T);
  assert.ok(Math.abs(late.meanAbs - T / 8) < 1e-9);
});

test('extra taps beyond eight are ignored; taps are matched in order', () => {
  const base = eight(k => (k % 2 ? 12 : -12));
  const a = C.analyse(base, t0, T), b = C.analyse([...base, on(8), on(9), on(10)], t0, T);
  assert.deepEqual(b, a);
  const skipped = C.analyse([on(0), on(2), on(3)], t0, T);      // skipping beat 1 shifts everything after it
  assert.equal(skipped.raw[1], T); assert.equal(skipped.missing, 5);
});

test('score curve, ratings and ranks', () => {
  assert.equal(C.scoreFromMs(0), 100);
  assert.equal(C.scoreFromMs(70), 36.8);
  assert.ok(C.scoreFromMs(20) > C.scoreFromMs(40) && C.scoreFromMs(40) > C.scoreFromMs(120));
  assert.ok(C.scoreFromMs(600) >= 0 && C.scoreFromMs(600) < 1);
  assert.deepEqual([0, 15, 15.1, 35, 35.1, 80, 80.1].map(C.ratingFromMs), [0, 0, 1, 1, 2, 2, 3]);
  assert.deepEqual([15, 15.1, 30, 30.1, 55, 55.1, 100, 100.1].map(C.rankFromAvg), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
  assert.deepEqual([[1.4, 0], [1.5, 0], [-1.5, 0], [9, 2]].map(a => C.tendency(...a)), ['steady', 'rushing', 'dragging', 'missed']);
  assert.equal(C.median([3, 1, 2]), 2); assert.equal(C.median([4, 1, 2, 3]), 2.5); assert.equal(C.median([]), 0);
});

test('simulated tappers land in the intended bands', () => {
  const rng = C.mulberry32(7), U = (a, b) => a + (b - a) * rng();
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rng(); return (u - 3) / Math.sqrt(.5); };
  const player = g => bpm => {
    const P = C.beatMs(bpm), d = U(-g.drift, g.drift) / 100, s = U(g.jit[0], g.jit[1]), l = U(0, g.lat), taps = [];
    for (let k = 0; k < 8; k++) taps.push(C.idealTime(0, P, 0) + k * P / (1 + d) + l + gauss() * s);
    return C.analyse(taps.sort((a, b) => a - b), 0, P).meanAbs;
  };
  const med = (g, n = 400) => {
    const p = player(g), a = [];
    for (let i = 0; i < n; i++) a.push(C.dailyTempos(20260000 + i).map(p).reduce((x, y) => x + y) / 5);
    return a.sort((x, y) => x - y)[n >> 1];
  };
  const bot = med({ jit: [0, 0], drift: 0, lat: 0 }), pro = med({ jit: [8, 16], drift: 1, lat: 40 });
  const amateur = med({ jit: [25, 45], drift: 3, lat: 40 }), sloppy = med({ jit: [80, 120], drift: 8, lat: 60 });
  assert.equal(C.rankFromAvg(bot), 0, 'a perfect bot is SSS');
  assert.ok(C.rankFromAvg(pro) <= 1, `pro ${pro}`);
  assert.ok(amateur > 22 && amateur < 55 && [1, 2].includes(C.rankFromAvg(amateur)), `steady amateur ${amateur}`);
  assert.ok(sloppy > 80 && C.rankFromAvg(sloppy) >= 3, `sloppy ${sloppy}`);
  const random = [];
  for (let i = 0; i < 200; i++) random.push(C.dailyTempos(i + 1).map(b => { const P = C.beatMs(b), taps = []; for (let k = 0; k < 8; k++) taps.push(C.idealTime(0, P, 0) + U(-.5, 7.5) * P); return C.analyse(taps.sort((x, y) => x - y), 0, P).meanAbs; }).reduce((x, y) => x + y) / 5);
  random.forEach(v => assert.equal(C.rankFromAvg(v), 4, 'random tapping is the bottom rank'));
  assert.ok(bot < pro && pro < amateur && amateur < sloppy);
});

test('streak and date seed', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.equal(C.dayBefore(20270101), 20261231);
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 4 }, 20261211), { last: 20261211, count: 5 });
  assert.deepEqual(C.nextStreak({ last: 20261201, count: 4 }, 20261211), { last: 20261211, count: 1 });
  assert.deepEqual(C.nextStreak({ last: 20261211, count: 4 }, 20261211), { last: 20261211, count: 4 });
});

test('three languages carry the same keys and placeholders', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const l of langs) {
    assert.deepEqual(Object.keys(C.I18N[l]), Object.keys(C.I18N.en), l);
    for (const k of Object.keys(C.I18N.en)) {
      const v = C.I18N[l][k];
      if (typeof v === 'string') { assert.ok(v.length > 0, `${l}.${k}`); assert.equal(ph(v), ph(C.I18N.en[k]), `${l}.${k} placeholders`); }
    }
    assert.equal(C.I18N[l].ranks.length, 5);
    C.I18N[l].ranks.forEach(r => { assert.equal(r.length, 2); assert.ok(r[0] && r[1]); });
  }
  assert.equal(C.I18N.en.title, 'HUMAN METRONOME');
  assert.equal(C.I18N['zh-Hans'].title, '人类节拍器');
  assert.equal(C.I18N['zh-Hant'].title, '人類節拍器');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr', 'en-GB']), 'en');
  assert.equal(C.pickLang('zh-Hant', ['en']), 'zh-Hant');
  assert.equal(C.pickLang('xx', ['ja']), 'en');
});

test('text helpers', () => {
  assert.equal(C.fmt('rushing +{p}%', { p: '4.0' }), 'rushing +4.0%');
  const m = s => s.length * 10;
  for (const txt of [C.I18N['zh-Hans'].taunt, C.I18N.en.taunt]) {
    const lines = C.wrapText(m, txt, 140);
    assert.ok(lines.length > 1);
    assert.equal(lines.join('').replace(/\s/g, ''), txt.replace(/\s/g, ''));
  }
});
