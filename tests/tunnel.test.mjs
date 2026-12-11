import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../tunnel/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'ROUNDS', 'KINDS', 'makeRound', 'dailyRounds',
  'floorTime', 'posAt', 'speedAt', 'timeAt', 'timings', 'judge', 'scoreFromPct', 'ratingFromPct', 'rankFromAvg', 'RANKS', 'RATINGS',
  'fmtMiss', 'rulerPos', 'fmt', 'wrapText', 'I18N', 'pickLang']);
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
const DAYS = Array.from({ length: 300 }, (_, i) => 20260101 + i * 37);

test('kinematics match the closed forms', () => {
  const steady = { x0: -10, v0: 30, a: 0, vFloor: 9 };
  assert.equal(C.posAt(steady, 0), -10);
  assert.ok(near(C.posAt(steady, 2.5), 65));
  assert.equal(C.speedAt(steady, 7), 30);
  assert.ok(near(C.timeAt(steady, 65), 2.5));
  const accel = { x0: -12, v0: 20, a: 6, vFloor: 6 };
  for (const t of [0.3, 1, 2.7, 5]) {
    assert.ok(near(C.posAt(accel, t), -12 + 20 * t + 3 * t * t));
    assert.ok(near(C.speedAt(accel, t), 20 + 6 * t));
  }
  // braking: constant deceleration until the floor speed, then a steady crawl — position and speed stay continuous
  const decel = { x0: -9, v0: 60, a: -10, vFloor: 18 };
  const tf = C.floorTime(decel);
  assert.ok(near(tf, 4.2));
  assert.ok(near(C.posAt(decel, 2), -9 + 120 - 20));
  assert.ok(near(C.speedAt(decel, 2), 40));
  const xf = -9 + 60 * tf - 5 * tf * tf;
  assert.ok(near(C.posAt(decel, tf), xf));
  assert.ok(near(C.posAt(decel, tf + 3), xf + 54));
  assert.equal(C.speedAt(decel, tf + 3), 18);
  assert.ok(Math.abs(C.posAt(decel, tf + 1e-6) - C.posAt(decel, tf - 1e-6)) < 1e-3);
  assert.equal(C.posAt(decel, -1), -9, 'parked before dispatch');
});

test('timeAt inverts posAt for every kind of round, including past the braking floor', () => {
  for (const day of DAYS.slice(0, 60)) for (const s of C.dailyRounds(day)) {
    for (let f = 0.01; f <= 1.3; f += 0.043) {
      const x = s.x0 + f * (s.xOut - s.x0), t = C.timeAt(s, x);
      assert.ok(Number.isFinite(t) && t > 0);
      assert.ok(Math.abs(C.posAt(s, t) - x) < 1e-6, `${s.kind}: ${C.posAt(s, t)} vs ${x}`);
    }
    let prev = -Infinity;                                       // always moving forward
    for (let t = 0; t < 30; t += 0.25) { const x = C.posAt(s, t); assert.ok(x > prev); prev = x; assert.ok(C.speedAt(s, t) > 0); }
  }
});

test('the five rounds are designed, in order, and the same for everyone that day', () => {
  assert.equal(C.ROUNDS, 5);
  assert.deepEqual(C.dailyRounds(20261211), C.dailyRounds(20261211));
  assert.notDeepEqual(C.dailyRounds(20261211), C.dailyRounds(20261212));
  let flips = 0, n = 0;
  for (const day of DAYS) {
    const rs = C.dailyRounds(day);
    assert.deepEqual(rs.map(r => r.kind), ['steady', 'fast', 'long', 'accel', 'decel']);
    const T = rs.map(C.timings);
    rs.forEach((s, i) => {
      assert.ok(s.x0 < 0 && 0 < s.xIn && s.xIn < s.xMark && s.xMark < s.xOut && s.xOut < s.L, 'course order');
      assert.ok(s.L >= 320 && s.L <= 400 && s.trainLen > 30 && s.trainLen < 50);
      assert.ok(s.v0 > 0 && s.vFloor > 0 && s.vFloor < s.v0);
      const t = T[i];
      assert.ok(t.tIn >= 1.1, `enough open running to read the speed (${s.kind}: ${t.tIn})`);
      assert.ok(t.tOut - t.tMark >= 0.45, 'room to overshoot before the far portal');
      assert.ok(Number.isFinite(t.tOut) && t.tOut > t.tMark && t.tMark > t.tIn);
      flips += s.flip ? 1 : 0; n++;
    });
    assert.ok(T[0].hidden >= 3.5 - 1e-9 && T[0].hidden <= 4.4 + 1e-9);                 // slow and steady
    assert.ok(T[1].hidden >= 1.35 - 1e-9 && T[1].hidden <= 1.9 + 1e-9);                // fast
    assert.ok(T[2].hidden >= 5.6 - 1e-9 && T[2].hidden <= 7.4 + 1e-9);                 // long tunnel
    assert.ok(rs[1].v0 / rs[1].L > rs[0].v0 / rs[0].L * 1.2, 'round 2 crosses the screen clearly faster than round 1');
    assert.ok((rs[2].xMark - rs[2].xIn) / (rs[2].xOut - rs[2].xIn) >= 0.78, 'round 3 mark is far in');
    assert.ok((rs[2].xOut - rs[2].xIn) / rs[2].L > (rs[0].xOut - rs[0].xIn) / rs[0].L + 0.05, 'round 3 tunnel is longer');
    assert.equal(rs[0].a, 0); assert.equal(rs[1].a, 0); assert.equal(rs[2].a, 0);
    assert.ok(rs[3].a > 0 && rs[4].a < 0);
    const up = C.speedAt(rs[3], T[3].tMark) / rs[3].v0, down = C.speedAt(rs[4], T[4].tMark) / rs[4].v0;
    assert.ok(up >= 2.0 - 1e-6 && up <= 2.6 + 1e-6, `accelerating ${up}`);
    assert.ok(down >= 0.42 - 1e-6 && down <= 0.55 + 1e-6, `braking ${down}`);
    assert.ok(C.speedAt(rs[3], T[3].tIn) / rs[3].v0 > 1.25, 'the acceleration is already visible in the open');
    assert.ok(C.speedAt(rs[4], T[4].tIn) / rs[4].v0 < 0.88, 'the braking is already visible in the open');
    assert.ok(C.floorTime(rs[4]) > T[4].tMark, 'the floor never changes the law before the mark');
  }
  assert.ok(flips > n * 0.35 && flips < n * 0.65, 'direction of travel flips about half the time');
});

test('a braking train always reaches the far portal', () => {
  for (const day of DAYS) {
    const s = C.dailyRounds(day)[4], tOut = C.timeAt(s, s.xOut);
    assert.ok(Number.isFinite(tOut) && tOut < 30, `tOut ${tOut}`);
    assert.ok(C.speedAt(s, tOut) >= s.vFloor - 1e-9);
    assert.ok(C.posAt(s, tOut + 5) > s.xOut + 5 * s.vFloor - 1e-6);
  }
  const harsh = { x0: -10, v0: 50, a: -40, vFloor: 15, xIn: 100, xMark: 200, xOut: 380, L: 400 };   // would stop dead at 21 m without the floor
  assert.ok(Number.isFinite(C.timeAt(harsh, harsh.xOut)));
  assert.ok(Math.abs(C.posAt(harsh, C.timeAt(harsh, 380)) - 380) < 1e-6);
});

test('judging: signed metres, share of the hidden distance, running the station', () => {
  for (const day of DAYS.slice(0, 80)) for (const s of C.dailyRounds(day)) {
    const t = C.timings(s), hid = s.xMark - s.xIn;
    const on = C.judge(s, t.tMark);
    assert.ok(Math.abs(on.miss) < 1e-6 && on.pct < 1e-6 && on.score === 100 && on.rating === 0 && !on.ran);
    const early = C.judge(s, t.tMark - 0.3), late = C.judge(s, t.tMark + 0.3);
    assert.ok(early.miss < 0 && late.miss > 0);
    assert.ok(near(early.pct, -early.miss / hid * 100) && near(late.pct, late.miss / hid * 100));
    assert.ok(near(early.x - s.xMark, early.miss));
    const atPortal = C.judge(s, t.tIn);
    assert.ok(near(atPortal.miss, -hid, 1e-6) && near(atPortal.pct, 100, 1e-6));
    for (const never of [null, undefined, t.tOut, t.tOut + 2]) {
      const r = C.judge(s, never);
      assert.ok(r.ran && r.score === 0 && r.pct === 100 && r.rating === 3);
      assert.ok(near(r.miss, s.xOut - s.xMark));
    }
    const lastGasp = C.judge(s, t.tOut - 1e-4);
    assert.ok(!lastGasp.ran && lastGasp.miss > 0);
  }
});

test('score curve, ratings and ranks', () => {
  assert.equal(C.scoreFromPct(0), 100);
  assert.equal(C.scoreFromPct(100), 0.7);
  let prev = 101; for (let p = 0; p <= 100; p += 0.5) { const s = C.scoreFromPct(p); assert.ok(s <= prev && s >= 0); prev = s; }
  assert.deepEqual([0, 2, 2.01, 6, 6.01, 15, 15.01, 100].map(C.ratingFromPct), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([0, 2.5, 2.51, 5.5, 5.51, 10, 10.01, 18, 18.01, 100].map(C.rankFromAvg), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
  assert.equal(C.fmtMiss(12.44), '+12.4');
  assert.equal(C.fmtMiss(-3.04), '−3.0');
  assert.equal(C.fmtMiss(0.04), '0.0');
  assert.equal(C.fmtMiss(-0.049), '0.0');
  assert.equal(C.rulerPos({ ran: true, miss: 9, hid: 100 }), 1);
  assert.equal(C.rulerPos({ ran: false, miss: 0, hid: 100 }), 0);
  assert.equal(C.rulerPos({ ran: false, miss: 25, hid: 100 }), 0.5);
  assert.equal(C.rulerPos({ ran: false, miss: -80, hid: 100 }), -1);
});

test('simulated drivers land in the intended ranks', () => {
  const rng = C.mulberry32(9), gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rng(); return (u - 3) / Math.sqrt(0.5); };
  // tap = portal time + hidden time × (1 + bias + σ·N); people run late on an accelerating train and early on a braking one
  const drive = (sig, bias) => {
    const avg = [], ranks = [0, 0, 0, 0, 0];
    for (let n = 0; n < 1500; n++) {
      let p = 0;
      C.dailyRounds(20270000 + n).forEach((s, i) => { const t = C.timings(s), b = i === 3 ? bias : i === 4 ? -bias : 0; p += C.judge(s, t.tIn + t.hidden * Math.max(0.02, 1 + b + sig * gauss())).pct; });
      avg.push(p / 5); ranks[C.rankFromAvg(p / 5)]++;
    }
    avg.sort((a, b) => a - b);
    return { med: avg[750], ranks: ranks.map(x => x / 1500) };
  };
  const perfect = drive(0, 0), careful = drive(0.08, 0.04), casual = drive(0.2, 0.1), wild = drive(0.5, 0.2);
  assert.equal(perfect.ranks[0], 1);
  assert.ok(careful.med > 3.5 && careful.med < 10, `careful ${careful.med}`);
  assert.ok(careful.ranks[1] + careful.ranks[2] > 0.75, 'careful drivers are mostly S or A');
  assert.ok(casual.med > 12 && casual.med < 26, `casual ${casual.med}`);
  assert.ok(casual.ranks[3] + casual.ranks[4] > 0.75, 'casual drivers are mostly B or C');
  assert.ok(wild.ranks[4] > 0.9);
  assert.ok(careful.med < casual.med && casual.med < wild.med);
});

test('three languages carry the same keys, list lengths and placeholders', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  const walk = (a, b, path) => {
    if (typeof a === 'string') { assert.equal(typeof b, 'string', path); assert.ok(b.length > 0, path); assert.equal(ph(b), ph(a), path + ' placeholders'); return; }
    assert.deepEqual(Object.keys(b), Object.keys(a), path);
    for (const k of Object.keys(a)) walk(a[k], b[k], path + '.' + k);
  };
  for (const l of langs) { walk(C.I18N.en, C.I18N[l], l); assert.equal(C.I18N[l].ranks.length, 5); C.I18N[l].ranks.forEach(r => assert.equal(r.length, 2)); }
  assert.equal(C.I18N.en.title, 'TUNNEL STOP'); assert.equal(C.I18N['zh-Hans'].title, '隧道盲停'); assert.equal(C.I18N['zh-Hant'].title, '隧道盲停');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr']), 'en');
  assert.equal(C.pickLang('zh-Hant', ['en']), 'zh-Hant');
});

test('streak and text helpers', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261201, count: 2 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('{m} m', { m: '+1.3' }), '+1.3 m');
  const m = s => s.length * 10, txt = '今天所有人同五条隧道，不服来开，停得比我准算你赢';
  const lines = C.wrapText(m, txt, 120);
  assert.ok(lines.length > 1); assert.equal(lines.join(''), txt); lines.forEach(l => assert.ok(m(l) <= 130));
});
