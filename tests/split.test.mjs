import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../split/index.html', ['mulberry32', 'dateSeed', 'dayBefore', 'nextStreak', 'hashSeed', 'rotM', 'sdf',
  'makeShape', 'buildField', 'buildSamples', 'cutRatio', 'halfCentroids', 'surfaceNets', 'recenter', 'scoreFromErr',
  'ratingFromErr', 'rankFromAvg', 'fmt', 'wrapText', 'I18N', 'pickLang', 'T_SPHERE', 'T_BOX']);

const sphere = r => ({ prims: [{ t: C.T_SPHERE, p: [0, 0, 0], m: C.rotM(0, 0, 0), r }], k: 0 });
const level = (i, seed) => C.makeShape(i, C.mulberry32(C.hashSeed(seed, i)));

test('mulberry32 is deterministic and in [0,1)', () => {
  const a = C.mulberry32(20261211), b = C.mulberry32(20261211);
  for (let i = 0; i < 1000; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1); }
  assert.notEqual(C.mulberry32(1)(), C.mulberry32(2)());
});

test('date seed and streak', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.equal(C.dayBefore(20270101), 20261231);
  assert.equal(C.dayBefore(20260301), 20260228);
  assert.deepEqual(C.nextStreak(null, 20261211), { last: 20261211, count: 1 });
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 4 }, 20261211), { last: 20261211, count: 5 });
  assert.deepEqual(C.nextStreak({ last: 20261211, count: 5 }, 20261211), { last: 20261211, count: 5 });
  assert.deepEqual(C.nextStreak({ last: 20261205, count: 9 }, 20261211), { last: 20261211, count: 1 });
});

test('same day gives the same five shapes, another day differs', () => {
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(level(i, 20261211), level(i, 20261211));
    assert.notDeepEqual(level(i, 20261211).pose, level(i, 20261212).pose);
  }
});

test('sphere volume and plane cuts match the analytic answer within 0.05 points', () => {
  const r = 0.8, f = C.buildField(sphere(r), 72), s = C.buildSamples(f);
  const exact = 4 / 3 * Math.PI * r ** 3;
  assert.ok(Math.abs(s.volume - exact) / exact < 0.003, `volume ${s.volume} vs ${exact}`);
  assert.ok(Math.abs(C.cutRatio(s, 1, 0, 0, 0) - 0.5) < 0.0005);
  const dirs = [[1, 0, 0], [0, 1, 0], [0.6, 0.8, 0], [0.577350269, 0.577350269, 0.577350269], [0.267, -0.535, 0.802]];
  for (const [nx, ny, nz] of dirs) for (const d of [-0.5, -0.2, 0, 0.13, 0.4, 0.7]) {
    // keep side n·p - d >= 0  → spherical cap of height r - d
    const h = r - d, capFrac = (Math.PI * h * h * (3 * r - h) / 3) / exact;
    const got = C.cutRatio(s, nx, ny, nz, -d);
    assert.ok(Math.abs(got - capFrac) < 0.0005, `dir ${nx},${ny},${nz} d=${d}: ${got} vs ${capFrac}`);
    assert.ok(Math.abs(got + C.cutRatio(s, -nx, -ny, -nz, d) - 1) < 1e-9, 'two sides sum to 1');
  }
});

test('symmetric box cut through the middle reads 49.5–50.5', () => {
  const box = { prims: [{ t: C.T_BOX, p: [0, 0, 0], m: C.rotM(0.4, 0.9, -0.3), b: [0.7, 0.5, 0.6], r: 0.1 }], k: 0 };
  const s = C.buildSamples(C.buildField(box, 58));
  for (const n of [[1, 0, 0], [0, 0, 1], [0.6, 0, 0.8], [0.36, 0.48, 0.8]]) {
    const v = C.cutRatio(s, n[0], n[1], n[2], 0);
    assert.ok(v > 0.495 && v < 0.505, String(v));
  }
});

test('weighted samples agree with a 2M-point Monte Carlo reference on the trickiest shapes', () => {
  const planes = [[1, 0, 0, 0.05], [0.6, 0.8, 0, -0.1], [0.267, -0.535, 0.802, 0.02], [0, 0.6, 0.8, 0.2]];
  for (const [i, seed] of [[2, 20261211], [2, 7], [4, 20261211], [4, 99], [3, 5]]) {
    const shape = level(i, seed), f = C.buildField(shape, 72), s = C.buildSamples(f), rng = C.mulberry32(seed + i);
    const ex = [(f.nx - 1) * f.h, (f.ny - 1) * f.h, (f.nz - 1) * f.h], pos = [0, 0, 0, 0];
    let inside = 0;
    for (let q = 0; q < 2e6; q++) {
      const x = f.min[0] + rng() * ex[0], y = f.min[1] + rng() * ex[1], z = f.min[2] + rng() * ex[2];
      if (C.sdf(shape, x, y, z) >= 0) continue;
      inside++;
      for (let p = 0; p < 4; p++) if (planes[p][0] * x + planes[p][1] * y + planes[p][2] * z + planes[p][3] >= 0) pos[p]++;
    }
    planes.forEach(([nx, ny, nz, c], p) => {
      const ref = pos[p] / inside, got = C.cutRatio(s, nx, ny, nz, c);
      assert.ok(Math.abs(ref - got) < 0.0045, `level ${i} seed ${seed} plane ${p}: ${got} vs reference ${ref}`);
    });
  }
});

test('a sharp box cut parallel to a face matches the exact slab fraction', () => {
  const box = { prims: [{ t: C.T_BOX, p: [0.013, -0.007, 0.004], m: C.rotM(0, 0, 0), b: [0.7, 0.5, 0.6], r: 0.002 }], k: 0 };
  const s = C.buildSamples(C.buildField(box, 72));
  for (const d of [-0.5, -0.21, 0, 0.1337, 0.4]) {
    const exact = (0.7 - (d - 0.013)) / 1.4;
    assert.ok(Math.abs(C.cutRatio(s, 1, 0, 0, -d) - exact) < 0.001, `d=${d}`);
  }
});

test('cut ratio moves monotonically as the plane slides', () => {
  const s = C.buildSamples(C.buildField(level(4, 77), 58));
  let prev = 2;
  for (let d = -2; d <= 2; d += 0.05) { const v = C.cutRatio(s, 0.6, 0.64, 0.48, -d); assert.ok(v <= prev + 1e-9); prev = v; }
  assert.ok(C.cutRatio(s, 1, 0, 0, 5) > 0.9999 && C.cutRatio(s, 1, 0, 0, -5) < 1e-4);
});

test('every level meshes into a closed, outward-facing surface whose volume matches the samples', () => {
  for (const seed of [20261211, 20261212, 20270101, 5, 99991, 31337]) for (let i = 0; i < 5; i++) {
    const shape = level(i, seed), f = C.buildField(shape, 72), s = C.buildSamples(f), m = C.surfaceNets(f, shape);
    assert.ok(m.indices.length > 600, 'has triangles');
    const P = m.positions, I = m.indices, edges = new Map();
    let vol = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
      vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? u + ':' + v : v + ':' + u; edges.set(k, (edges.get(k) || 0) + (u < v ? 1 : -1)); }
    }
    for (const [k, v] of edges) assert.equal(v, 0, `open edge ${k} (level ${i}, seed ${seed})`);
    assert.ok(vol > 0, 'outward winding');
    assert.ok(Math.abs(vol - s.volume) / s.volume < 0.04, `level ${i} seed ${seed}: mesh ${vol} vs samples ${s.volume}`);
    // normals point outward: stepping along them increases the SDF
    let good = 0; const N = m.normals, cnt = P.length / 3;
    for (let v = 0; v < cnt; v += 37) if (C.sdf(shape, P[v * 3] + N[v * 3] * 0.02, P[v * 3 + 1] + N[v * 3 + 1] * 0.02, P[v * 3 + 2] + N[v * 3 + 2] * 0.02) > C.sdf(shape, P[v * 3], P[v * 3 + 1], P[v * 3 + 2])) good++;
    assert.ok(good / Math.ceil(cnt / 37) > 0.98);
    C.recenter(s, m);
    assert.ok(s.radius > 0.4 && s.radius < 2.6, 'sane size ' + s.radius);
    const cen = C.halfCentroids(s, 1, 0, 0, 0);
    assert.ok(cen.a[0] > 0 && cen.b[0] < 0);
  }
});

test('levels are single connected pieces', () => {
  for (const seed of [20261211, 20261212, 42, 4242, 123456, 8, 9, 10, 11, 12]) for (let i = 0; i < 5; i++) {
    const f = C.buildField(level(i, seed), 30), { vals, nx, ny, nz } = f, seen = new Uint8Array(vals.length);
    let start = -1, inside = 0;
    for (let q = 0; q < vals.length; q++) if (vals[q] < 0) { inside++; if (start < 0) start = q; }
    const stack = [start]; seen[start] = 1; let reached = 0;
    while (stack.length) {
      const q = stack.pop(); reached++;
      const x = q % nx, y = Math.floor(q / nx) % ny, z = Math.floor(q / (nx * ny));
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const X = x + dx, Y = y + dy, Z = z + dz; if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const r = X + Y * nx + Z * nx * ny; if (!seen[r] && vals[r] < 0) { seen[r] = 1; stack.push(r); }
      }
    }
    assert.equal(reached, inside, `level ${i} seed ${seed} is in pieces`);
  }
});

test('scoring curve and tiers follow the spec', () => {
  assert.equal(C.scoreFromErr(0), 100);
  assert.equal(C.scoreFromErr(1), 88.7);
  assert.equal(C.scoreFromErr(5), 54.9);
  assert.equal(C.scoreFromErr(15), 16.5);
  assert.deepEqual([0.5, 0.51, 1.5, 1.51, 3.5, 3.51, 7, 7.01].map(C.rankFromAvg), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.deepEqual([0.2, 1, 4, 20].map(C.ratingFromErr), [0, 1, 2, 3]);
});

test('three languages carry the same keys and placeholders', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(C.I18N.en)) for (const l of langs) {
    const v = C.I18N[l][k];
    assert.ok(v !== undefined && v !== '', `${l}.${k} missing`);
    if (typeof v === 'string') assert.equal(ph(v), ph(C.I18N.en[k]), `${l}.${k} placeholders`);
  }
  for (const l of langs) {
    assert.equal(Object.keys(C.I18N[l]).length, Object.keys(C.I18N.en).length);
    assert.equal(C.I18N[l].ranks.length, 5);
    C.I18N[l].ranks.forEach(r => assert.equal(r.length, 2));
  }
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-HK', 'en']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr-FR', 'en-US']), 'en');
  assert.equal(C.pickLang(null, ['ja']), 'en');
  assert.equal(C.pickLang('zh-Hans', ['en']), 'zh-Hans');
  assert.equal(C.pickLang('xx', ['zh']), 'zh-Hans');
});

test('text helpers', () => {
  assert.equal(C.fmt('a {x} b {y}', { x: 1 }), 'a 1 b {y}');
  const m = s => s.length * 10;
  for (const txt of ['你管这叫平分？这是把零头分给了自己', 'Same shapes for everyone today. Beat my error and you win.']) {
    const lines = C.wrapText(m, txt, 120);
    assert.ok(lines.length > 1);
    assert.equal(lines.join('').replace(/\s/g, ''), txt.replace(/\s/g, ''));
    lines.forEach(l => assert.ok(m(l) <= 130, l));
  }
  assert.ok(!'，。？'.includes(C.wrapText(m, '你管这叫平分？这是把零头分给了自己', 70)[1][0]));
});
