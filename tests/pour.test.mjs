import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../pour/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'N', 'H', 'R_MIN', 'R_MAX', 'WALL', 'BASE',
  'GLASS_M', 'LIQUID_M', 'FLOW', 'RAMP', 'ROUNDS', 'TIERS', 'makeRadii', 'radiusAt', 'volumeAt', 'heightForVolume', 'makeVessel', 'runVessels',
  'mlAtHeight', 'heightForMl', 'pouredAt', 'holdTimeFor', 'newPour', 'pourStep', 'missPct', 'roundScore', 'ratingFromMiss', 'rankFromAvg',
  'RANKS', 'RATINGS', 'latheIndex', 'glassProfile', 'liquidProfile', 'revolve', 'fmt', 'signedMl', 'wrapText', 'I18N', 'pickLang']);
const { N, H } = C;
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

test('volume of a cylinder and a cone frustum is exact', () => {
  const cyl = new Float32Array(N).fill(.5);
  for (const h of [0, .1, .777, 1.2, 2.39, H]) close(C.volumeAt(cyl, h), Math.PI * .25 * h, 1e-6, 'cylinder h=' + h);
  close(C.volumeAt(cyl, H + 3), Math.PI * .25 * H, 1e-6, 'clamped above the brim');
  assert.equal(C.volumeAt(cyl, -1), 0);
  const cone = Float32Array.from({ length: N }, (_, i) => .2 + .8 * i / (N - 1));      // r = .2 → 1.0, linear
  for (const h of [.3, 1.111, H]) { const r1 = .2 + .8 * h / H; close(C.volumeAt(cone, h), Math.PI * h / 3 * (.04 + .2 * r1 + r1 * r1), 2e-5, 'frustum h=' + h); }
  close(C.heightForVolume(cyl, Math.PI * .25 * 1.5), 1.5, 1e-6);
});

test('for every glass shape, level ↔ volume is monotone and exactly invertible', () => {
  for (let tier = 0; tier < 5; tier++) for (let tpl = 0; tpl < C.TIERS[tier].length; tpl++) for (let s = 0; s < 12; s++) {
    const r = C.makeRadii(C.TIERS[tier][tpl].pts, C.mulberry32(s * 31 + tier)), cap = C.volumeAt(r, H);
    let prev = -1;
    for (let k = 0; k <= 240; k++) {
      const h = H * k / 240, v = C.volumeAt(r, h);
      assert.ok(v > prev, `volume must rise (tier ${tier} h=${h})`); prev = v;
      close(C.heightForVolume(r, v), h, 2e-6, `inverse tier ${tier} tpl ${tpl}`);
    }
    for (let k = 1; k < 40; k++) { const v = cap * k / 40; close(C.volumeAt(r, C.heightForVolume(r, v)), v, cap * 1e-7, 'volume round trip'); }
    assert.equal(C.heightForVolume(r, 0), 0); assert.equal(C.heightForVolume(r, cap * 2), H);
    for (let i = 0; i < N; i++) assert.ok(r[i] >= C.R_MIN - 1e-6 && r[i] <= C.R_MAX + 1e-6);
  }
});

test('daily glasses: same for everyone, one per tier, sensible capacity and a non-trivial target', () => {
  const a = C.runVessels(20261211), b = C.runVessels(20261211), c = C.runVessels(20261212);
  assert.equal(a.length, C.ROUNDS);
  a.forEach((v, i) => {
    assert.equal(v.tier, i);
    assert.deepEqual(Array.from(v.r), Array.from(b[i].r)); assert.equal(v.targetMl, b[i].targetMl); assert.equal(v.capMl, b[i].capMl);
    assert.notDeepEqual(Array.from(v.r), Array.from(c[i].r));
  });
  assert.deepEqual(a.map(v => v.liquid).sort(), [0, 1, 2, 3, 4], 'five different drinks');
  const ids = new Set();
  for (let seed = 20261201; seed < 20261201 + 400; seed++) for (const v of C.runVessels(seed)) {
    ids.add(v.id);
    assert.equal(v.capMl % 10, 0); assert.equal(v.targetMl % 10, 0);
    assert.ok(v.capMl >= 200 && v.capMl <= 1000, 'capacity ' + v.capMl);
    const f = v.targetMl / v.capMl;
    assert.ok(f >= .2 && f <= .85, `target fraction ${f}`);
    assert.ok(Math.abs(f - .5) >= .04, `never "about half": ${v.targetMl}/${v.capMl}`);
    close(C.mlAtHeight(v, H), v.capMl, 1e-6, 'brim-full equals the stated capacity');
    close(C.mlAtHeight(v, C.heightForMl(v, v.targetMl)), v.targetMl, 1e-4);
    const fill = C.holdTimeFor(v.capMl);
    assert.ok(fill > 1.6 && fill < 9, 'fills in a playable time: ' + fill);
  }
  assert.equal(ids.size, 10, 'all ten shapes turn up');
});

test('the tap: smooth ramp, constant flow, partition-independent, overflow at the brim', () => {
  close(C.pouredAt(C.RAMP), C.FLOW * C.RAMP / 2, 1e-9);
  close(C.pouredAt(C.RAMP + 1) - C.pouredAt(C.RAMP), C.FLOW, 1e-9, 'steady flow per second');
  assert.equal(C.pouredAt(0), 0); assert.equal(C.pouredAt(-1), 0);
  assert.ok(C.pouredAt(.1) < 3, 'a quick tap is only a splash');
  let prev = -1; for (let t = 0; t <= 6; t += .01) { const v = C.pouredAt(t); assert.ok(v >= prev); prev = v; close(C.holdTimeFor(v), t, 1e-9); }
  const a = C.newPour(480), b = C.newPour(480), rng = C.mulberry32(4);
  for (let i = 0; i < 120; i++) C.pourStep(a, 1 / 60);
  let tt = 0; while (tt < 2 - 1e-9) { const dt = Math.min(2 - tt, .003 + rng() * .04); C.pourStep(b, dt); tt += dt; }
  close(a.ml, b.ml, 1e-6, 'frame rate does not change the amount'); close(a.ml, C.pouredAt(2), 1e-6);
  assert.equal(a.over, false);
  const o = C.newPour(300); let steps = 0; while (!o.over && steps < 1000) { C.pourStep(o, 1 / 60); steps++; }
  assert.equal(o.ml, 300); assert.ok(Math.abs(steps / 60 - C.holdTimeFor(300)) < 1 / 30);
  const t0 = o.t; C.pourStep(o, 1); assert.equal(o.t, t0, 'nothing more after the spill');
});

test('scoring curve, ratings and ranks', () => {
  assert.equal(C.roundScore(250, 250, false), 100);
  assert.equal(C.roundScore(480, 250, true), 0);
  assert.equal(C.missPct(262, 250, false), 4.8);
  assert.equal(C.missPct(238, 250, false), 4.8);
  assert.equal(C.missPct(900, 250, false), 100, 'capped');
  assert.equal(C.missPct(250, 250, true), 100, 'a spill is a total miss');
  assert.equal(C.roundScore(105, 100, false), 74.1);
  assert.equal(C.roundScore(115, 100, false), 40.7);
  assert.ok(C.roundScore(0, 100, false) < 1);
  assert.deepEqual([0, 1.5, 1.6, 5, 5.1, 12, 12.1, 100].map(m => C.ratingFromMiss(m, false)), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(C.ratingFromMiss(3, true), 4);
  assert.deepEqual([2, 2.01, 5, 5.01, 10, 10.01, 20, 20.01].map(C.rankFromAvg), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 5);
  assert.equal(C.signedMl(12), '+12 ml'); assert.equal(C.signedMl(-30), '−30 ml'); assert.equal(C.signedMl(0), '±0 ml');
});

test('simulated players land in the intended bands', () => {
  const rng = C.mulberry32(99), gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rng(); return (s - 3) / Math.sqrt(.5); };
  const play = sigma => {                                      // volume-estimate error + release reaction jitter
    const avgs = [], ranks = [];
    for (let seed = 1; seed <= 300; seed++) {
      let sum = 0;
      for (const v of C.runVessels(seed * 7919)) {
        const ml = Math.max(0, Math.round(v.targetMl * (1 + gauss() * sigma) + gauss() * .06 * C.FLOW)), over = ml >= v.capMl;
        sum += C.missPct(ml, v.targetMl, over);
      }
      avgs.push(sum / 5); ranks.push(C.rankFromAvg(sum / 5));
    }
    return { avg: median(avgs), rank: median(ranks) };
  };
  const careful = play(.05), casual = play(.17), wild = play(.45);
  assert.ok(careful.avg >= 3 && careful.avg <= 7, 'careful ' + careful.avg);
  assert.ok(careful.rank === 1 || careful.rank === 2, 'careful rank ' + careful.rank);
  assert.ok(casual.avg >= 10 && casual.avg <= 20, 'casual ' + casual.avg);
  assert.equal(casual.rank, 3);
  assert.ok(wild.avg > 20 && wild.rank === 4, 'wild ' + wild.avg);
});

test('glass and drink meshes are closed, face outward and match the maths', () => {
  const seg = 20, rng = C.mulberry32(6);
  const build = (M, fill) => {
    const p = new Float32Array(M * 2), n = new Float32Array(M * 2), pos = new Float32Array((seg + 1) * M * 3), nor = new Float32Array((seg + 1) * M * 3);
    fill(p, n); C.revolve(p, n, M, pos, nor, seg);
    const I = C.latheIndex(M, seg); let vol = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      vol += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
    }
    for (let v = 0; v < (seg + 1) * M; v++) {
      assert.ok(Math.abs(Math.hypot(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]) - 1) < 1e-4, 'unit normal');
      assert.ok(Number.isFinite(pos[v * 3]) && Number.isFinite(pos[v * 3 + 1]));
    }
    for (let m = 0; m < M; m++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(pos[m * 3 + k] - pos[(seg * M + m) * 3 + k]) < 1e-5, 'seam closes');
    assert.equal(p[0], 0); assert.equal(p[(M - 1) * 2], 0);          // starts and ends on the axis → watertight
    return { vol, pos, nor, p };
  };
  const polyScale = seg / (2 * Math.PI) * Math.sin(2 * Math.PI / seg);   // a 20-gon holds a little less than a circle
  for (let tier = 0; tier < 5; tier++) for (const tpl of C.TIERS[tier]) {
    const r = C.makeRadii(tpl.pts, rng);
    const glass = build(C.GLASS_M, (p, n) => C.glassProfile(r, p, n));
    assert.ok(glass.vol > 0, 'glass faces outward');
    const outer = Float32Array.from(r, x => x + C.WALL);
    const expect = (C.volumeAt(outer, H) + Math.PI * (r[0] + C.WALL) ** 2 * C.BASE - C.volumeAt(r, H)) * polyScale;
    close(glass.vol, expect, expect * .06, 'glass material volume');
    for (const frac of [.05, .3, .62, 1]) {
      const h = H * frac, drink = build(C.LIQUID_M, (p, n) => C.liquidProfile(r, h, p, n)), truth = C.volumeAt(r, h) * polyScale;
      assert.ok(drink.vol > 0, 'drink faces outward');
      assert.ok(drink.vol <= truth * 1.001 && drink.vol > truth * .86, `drink sits just inside the glass: ${drink.vol} vs ${truth}`);
      const top = drink.p[(C.LIQUID_M - 1) * 2 + 1]; close(top, h, 1e-6, 'surface at the level');
    }
    build(C.LIQUID_M, (p, n) => C.liquidProfile(r, .002, p, n));      // nearly empty must not produce NaN
  }
});

test('three languages carry the same keys, list shapes and placeholders', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  const walk = (a, b, path) => {
    if (typeof a === 'string') { assert.equal(typeof b, 'string', path); assert.ok(b.length > 0, path); assert.equal(ph(b), ph(a), path + ' placeholders'); return; }
    assert.deepEqual(Object.keys(b), Object.keys(a), path);
    for (const k of Object.keys(a)) walk(a[k], b[k], path + '.' + k);
  };
  for (const l of langs) { walk(C.I18N.en, C.I18N[l], l); assert.equal(C.I18N[l].ranks.length, 5); }
  assert.equal(C.I18N['zh-Hans'].hint, '按住倒，松手停');
  assert.equal(C.I18N['zh-Hant'].hint, '按住倒，鬆手停');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr']), 'en');
  assert.equal(C.pickLang('zh-Hant', ['en']), 'zh-Hant');
});

test('streak and text helpers', () => {
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak(null, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('a {x} {y}', { x: 1 }), 'a 1 {y}');
  const m = s => s.length * 10, txt = '今晚同一批杯子，倒得比我准，这轮我请', lines = C.wrapText(m, txt, 90);
  assert.ok(lines.length > 1); assert.equal(lines.join(''), txt); lines.forEach(l => assert.ok(m(l) <= 100));
});
