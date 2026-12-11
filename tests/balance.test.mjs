import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../balance/index.html', ['mulberry32', 'dateSeed', 'dayBefore', 'nextStreak', 'hashSeed', 'rotM', 'sdf', 'makeShape',
  'buildField', 'buildSamples', 'surfaceNets', 'recenter', 'centreOfMass', 'xform', 'footprintRadius', 'undersideAt', 'lowestY',
  'footprintMask', 'missPercent', 'scoreFromMiss', 'ratingFromMiss', 'rankFromAvg', 'BAL', 'RANKS', 'RATINGS', 'fmt', 'wrapText',
  'I18N', 'pickLang', 'T_SPHERE', 'T_BOX', 'T_TORUS']);
const S = loadCore('../split/index.html', ['mulberry32', 'hashSeed', 'makeShape', 'buildField', 'buildSamples']);

const level = (i, seed) => C.makeShape(i, C.mulberry32(C.hashSeed(seed, i)));
const samples = shape => C.buildSamples(C.buildField(shape, 72));
const I3 = C.rotM(0, 0, 0);
// column-major world matrix: uniform scale s, then translate
const place = (s, x, y, z) => [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, x, y, z, 1];
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);

test('centre of mass: sphere and box sit on their centres', () => {
  const sp = samples({ prims: [{ t: C.T_SPHERE, p: [0.3, -0.2, 0.1], m: I3, r: 0.7 }], k: 0 });
  const a = C.centreOfMass(sp); near(a[0], 0.3, 2e-3); near(a[1], -0.2, 2e-3); near(a[2], 0.1, 2e-3);
  const bx = samples({ prims: [{ t: C.T_BOX, p: [-0.1, 0.25, 0], m: C.rotM(0.4, 0.9, -0.3), b: [0.7, 0.4, 0.55], r: 0.08 }], k: 0 });
  const b = C.centreOfMass(bx); near(b[0], -0.1, 2e-3); near(b[1], 0.25, 2e-3); near(b[2], 0, 2e-3);
});

test('centre of mass: two unequal spheres match the analytic lever rule', () => {
  const r1 = 0.6, r2 = 0.35, d = 1.3;
  const s = samples({ prims: [{ t: C.T_SPHERE, p: [0, 0, 0], m: I3, r: r1 }, { t: C.T_SPHERE, p: [d, 0, 0], m: I3, r: r2 }], k: 0 });
  const exact = d * r2 ** 3 / (r1 ** 3 + r2 ** 3), c = C.centreOfMass(s);
  near(c[0], exact, 3e-3, 'lever rule'); near(c[1], 0, 2e-3); near(c[2], 0, 2e-3);
  assert.ok(exact > 0.1, 'well away from the big sphere centre');
});

test('same day gives the same solids, and they are SPLIT 50/50\'s solids', () => {
  for (const seed of [20261211, 20261212, 20270101]) for (let i = 0; i < 5; i++) {
    const mine = level(i, seed), theirs = S.makeShape(i, S.mulberry32(S.hashSeed(seed, i)));
    assert.deepEqual(mine, level(i, seed));
    assert.deepEqual(mine, theirs, `level ${i} seed ${seed}`);
    if (i === 4) near(samples(mine).volume, S.buildSamples(S.buildField(theirs, 72)).volume, 1e-9);
  }
  assert.notDeepEqual(level(1, 20261211).pose, level(1, 20261212).pose);
});

test('world-space helpers on a scaled, moved sphere', () => {
  const r = 0.8, s = samples({ prims: [{ t: C.T_SPHERE, p: [0, 0, 0], m: I3, r }], k: 0 });
  const sc = 1.25, e = place(sc, 0.4, 2.5, -0.3), R = r * sc, tol = s.h * sc;
  assert.deepEqual(C.xform(e, [1, 2, 3]), [1.25 + 0.4, 2.5 + 2.5, 3.75 - 0.3]);
  near(C.footprintRadius(s, e), R, tol);
  near(C.undersideAt(s, e, 0.4, -0.3, tol), 2.5 - R, tol, 'underside below the centre');
  near(C.undersideAt(s, e, 0.4 + R * 0.6, -0.3, tol), 2.5 - R * 0.8, tol * 1.5, 'underside off-centre (3-4-5)');
  assert.equal(C.undersideAt(s, e, 0.4 + R * 1.2, -0.3, tol), null, 'nothing overhead outside the footprint');
  near(C.lowestY(s, e, 1), 2.5 - R, tol);
  assert.ok(C.lowestY(s, e, 9) >= C.lowestY(s, e, 1));
  const N = 120, mask = C.footprintMask(s, e, N, R * 1.25), area = mask.reduce((a, b) => a + b, 0), k = N / (2 * R * 1.25);
  near(area, Math.PI * (R * k) ** 2, Math.PI * (R * k) ** 2 * 0.12, 'footprint disc area');
  assert.equal(mask[(N / 2) * N + N / 2], 1); assert.equal(mask[0], 0);
  // a quarter-turn about the vertical axis moves the centre of mass with the solid
  const two = samples({ prims: [{ t: C.T_SPHERE, p: [0, 0, 0], m: I3, r: 0.5 }, { t: C.T_SPHERE, p: [1, 0, 0], m: I3, r: 0.5 }], k: 0 });
  const quarter = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1], c = C.xform(quarter, C.centreOfMass(two));
  near(c[0], 0, 3e-3); near(c[2], -0.5, 3e-3);
});

test('a ring balances over its hole: nothing to rest on at the true point', () => {
  const ring = samples({ prims: [{ t: C.T_TORUS, p: [0, 0, 0], m: I3, R: 0.78, r: 0.22, e: 0.35 }], k: 0 });
  const e = place(1, 0, 2.5, 0), c = C.xform(e, C.centreOfMass(ring));
  assert.ok(Math.hypot(c[0], c[2]) > 0.02, 'the fat side pulls the centre of mass off the axis');
  assert.equal(C.undersideAt(ring, e, c[0], c[2], ring.h), null);
  assert.notEqual(C.undersideAt(ring, e, 0.78, 0, ring.h), null);
});

test('miss, score curve, ratings and ranks', () => {
  assert.equal(C.missPercent(0.3, 0.4, 0, 0, 1), 50);
  near(C.missPercent(1, 1, 1.03, 0.96, 2), 2.5, 1e-9);
  assert.equal(C.scoreFromMiss(0), 100);
  assert.equal(C.scoreFromMiss(3), 87.4);
  assert.equal(C.scoreFromMiss(10), 63.8);
  assert.equal(C.scoreFromMiss(30), 25.9);
  let prev = 101; for (let m = 0; m <= 120; m += 0.5) { const s = C.scoreFromMiss(m); assert.ok(s <= prev && s >= 0); prev = s; }
  assert.equal(C.BAL, 2.5);
  assert.deepEqual([0, 2.5, 2.51, 7, 7.01, 15, 15.01, 80].map(C.ratingFromMiss), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([0, 2.5, 2.51, 5, 5.01, 9, 9.01, 15, 15.01, 60].map(C.rankFromAvg), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
});

test('simulated players land in the intended ranks', () => {
  const rng = C.mulberry32(9), gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185 * rng());
  const play = sigma => {                                  // finger scatter: 2-D gaussian, sigma in % of the footprint radius
    const ranks = [0, 0, 0, 0, 0]; let total = 0;
    for (let r = 0; r < 1500; r++) { let s = 0; for (let k = 0; k < 5; k++) { const m = Math.hypot(gauss() * sigma, gauss() * sigma); s += m; total += C.scoreFromMiss(m); } ranks[C.rankFromAvg(s / 5)]++; }
    return { share: ranks.map(v => v / 1500), total: total / 1500 };
  };
  const precise = play(1.2), careful = play(3.5), casual = play(9), wild = play(25);
  assert.ok(precise.share[0] > 0.9, 'pixel-perfect players reach SSS');
  assert.ok(careful.share[1] + careful.share[2] > 0.9 && careful.share[1] > 0.5, 'careful players sit in S / A');
  assert.ok(casual.share[2] + casual.share[3] > 0.85 && casual.share[3] > 0.5, 'casual players sit in A / B');
  assert.ok(wild.share[4] > 0.9, 'wild guesses are C');
  assert.ok(precise.total > careful.total && careful.total > casual.total && casual.total > wild.total);
  assert.ok(careful.total > 380 && careful.total < 450 && casual.total > 260 && casual.total < 360);
});

test('the day\'s solids are never trivially centred after level 1', () => {
  // if the centre of mass sat on the spin axis, the middle of the turning shadow would give the answer away
  let off = 0, n = 0;
  for (let seed = 20261211; seed < 20261223; seed++) for (const i of [1, 3]) {
    const shape = level(i, seed), f = C.buildField(shape, 48), s = C.buildSamples(f), m = C.surfaceNets(f, shape);
    C.recenter(s, m);
    const c = C.centreOfMass(s); off += Math.hypot(c[0], c[1], c[2]) / s.radius; n++;
  }
  assert.ok(off / n > 0.08, `mean offset ${(off / n).toFixed(3)} of the radius`);
});

test('three languages carry the same keys and placeholders', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const l of langs) {
    assert.deepEqual(Object.keys(C.I18N[l]), Object.keys(C.I18N.en));
    for (const k of Object.keys(C.I18N.en)) {
      const v = C.I18N[l][k];
      if (typeof v === 'string') { assert.ok(v.length > 0, `${l}.${k}`); assert.equal(ph(v), ph(C.I18N.en[k]), `${l}.${k} placeholders`); }
    }
    assert.equal(C.I18N[l].ranks.length, 5);
    C.I18N[l].ranks.forEach((r, i) => { assert.equal(r.length, 2); assert.equal(ph(r[1]), ph(C.I18N.en.ranks[i][1])); });
  }
  assert.equal(C.I18N.en.title, 'BALANCE POINT'); assert.equal(C.I18N['zh-Hans'].title, '一指禅'); assert.equal(C.I18N['zh-Hant'].title, '一指禪');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr', 'en-GB']), 'en');
  assert.equal(C.pickLang('zh-Hant', ['en']), 'zh-Hant');
});

test('streak and text helpers', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 4 }, 20261211), { last: 20261211, count: 5 });
  assert.deepEqual(C.nextStreak({ last: 20261201, count: 4 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('round {n} of {m}', { n: 3 }), 'round 3 of {m}');
  const m = s => s.length * 10, txt = '你不是在找重心，你是在把它推倒';
  const lines = C.wrapText(m, txt, 90);
  assert.ok(lines.length > 1); assert.equal(lines.join(''), txt); lines.forEach(l => assert.ok(m(l) <= 100, l));
});
