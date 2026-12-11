import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../pottery/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'TEMPLATES', 'makeProfile', 'dailyPieces',
  'randomPiece', 'freshClay', 'brush', 'stroke', 'profileScore', 'tierFromScore', 'profile', 'latheStatic', 'fillLathe',
  'PROFILE_M', 'N', 'HEIGHT', 'R_MIN', 'R_MAX', 'WALL', 'CLAY_R', 'fmt', 'wrapText', 'I18N', 'pickLang', 'pieceNames']);
const N = C.N;
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
// traces an outline bottom→top→bottom in 8 s at 60 fps, the way a finger would
function trace(shape, rng, jitter = 0) {
  const r = C.freshClay(), frames = 240;
  let pi = 0, pr = shape[0];
  for (let p = 0; p < 2; p++) for (let f = 0; f <= frames; f++) {
    const u = p ? 1 - f / frames : f / frames, idx = u * (N - 1), a = Math.floor(idx), q = idx - a;
    const rr = shape[a] * (1 - q) + shape[Math.min(N - 1, a + 1)] * q + (rng() * 2 - 1) * jitter;
    C.stroke(r, pi, pr, idx, rr, 1 / 60); pi = idx; pr = rr;
  }
  return r;
}

test('daily pieces: same for everyone that day, one per tier, always throwable', () => {
  const a = C.dailyPieces(20261211), b = C.dailyPieces(20261211), c = C.dailyPieces(20261212);
  assert.equal(a.length, 3);
  a.forEach((p, i) => {
    assert.equal(C.TEMPLATES[p.tpl].tier, i);
    assert.deepEqual(Array.from(p.radii), Array.from(b[i].radii));
    assert.notDeepEqual(Array.from(p.radii), Array.from(c[i].radii));
  });
  for (let seed = 20261201; seed < 20261260; seed++) for (const p of C.dailyPieces(seed)) {
    assert.equal(p.radii.length, N);
    for (let i = 0; i < N; i++) {
      assert.ok(p.radii[i] >= C.R_MIN && p.radii[i] <= C.R_MAX, `radius ${p.radii[i]}`);
      if (i) assert.ok(Math.abs(p.radii[i] - p.radii[i - 1]) < 0.2, 'no cliffs');
    }
  }
});

test('nine templates, each named in every language', () => {
  assert.equal(C.TEMPLATES.length, 9);
  assert.equal(new Set(C.TEMPLATES.map(t => t.id)).size, 9);
  for (const l of Object.keys(C.I18N)) for (const t of C.TEMPLATES) assert.ok(C.I18N[l].shapes[t.id], `${l} ${t.id}`);
  const rng = C.mulberry32(1);
  const seen = new Set(); for (let i = 0; i < 200; i++) seen.add(C.randomPiece(rng).tpl);
  assert.equal(seen.size, 9);
});

test('likeness: perfect copy tops out, untouched clay and wrong vessels flop', () => {
  const rng = C.mulberry32(8);
  for (let tpl = 0; tpl < 9; tpl++) for (let n = 0; n < 20; n++) {
    const tg = C.makeProfile(tpl, rng);
    assert.equal(C.profileScore(tg, tg), 99.9);
    assert.ok(C.profileScore(C.freshClay(), tg) < 40, `cylinder vs ${tpl}: ${C.profileScore(C.freshClay(), tg)}`);
    const flat = new Float32Array(N).fill(tg.reduce((a, b) => a + b) / N);
    assert.ok(C.profileScore(flat, tg) < 50, 'a best-fit straight tube cannot pass');
    const other = C.makeProfile((tpl + 4) % 9, rng);
    assert.ok(C.profileScore(other, tg) < 60);
  }
});

test('likeness falls as the copy gets sloppier, and lands in the intended bands', () => {
  const rng = C.mulberry32(42);
  const wobble = (amp, scale) => { const k = []; for (let i = 0; i < N / scale + 3; i++) k.push((rng() * 2 - 1) * amp); return i => { const x = i / scale, a = Math.floor(x), u = x - a, s = u * u * (3 - 2 * u); return k[a] * (1 - s) + k[a + 1] * s; }; };
  const remembered = (tg, g) => {
    const mean = tg.reduce((a, b) => a + b) / N, wn = wobble(g.warp, 16), nn = wobble(g.noise, 6), sc = 1 + (rng() * 2 - 1) * g.amp, sh = (rng() * 2 - 1) * g.shift, o = new Float32Array(N);
    for (let i = 0; i < N; i++) { const j = Math.min(N - 1, Math.max(0, i + sh + wn(i) * N)), a = Math.floor(j), u = j - a, v = tg[a] * (1 - u) + tg[Math.min(N - 1, a + 1)] * u; o[i] = Math.min(C.R_MAX, Math.max(C.R_MIN, mean + (v - mean) * sc + nn(i))); }
    return o;
  };
  const groups = { exact: { warp: 0, amp: 0, noise: 0, shift: 0 }, precise: { warp: .01, amp: .05, noise: .02, shift: 1 }, careful: { warp: .03, amp: .15, noise: .05, shift: 2.5 }, shaky: { warp: .07, amp: .35, noise: .11, shift: 5 }, wild: { warp: .15, amp: .8, noise: .22, shift: 10 } };
  const med = {};
  for (const [name, g] of Object.entries(groups)) {
    const sc = []; for (let n = 0; n < 270; n++) { const tg = C.makeProfile(n % 9, rng); sc.push(C.profileScore(trace(remembered(tg, g), rng, .02), tg)); }
    med[name] = median(sc);
  }
  assert.ok(med.exact >= 92, `tracing the true outline through the brush reaches the top tier (${med.exact})`);
  assert.ok(med.precise >= 90 && med.precise <= 99, `precise ${med.precise}`);
  assert.ok(med.careful >= 70 && med.careful <= 90, `careful ${med.careful}`);
  assert.ok(med.shaky >= 35 && med.shaky <= 72, `shaky ${med.shaky}`);
  assert.ok(med.wild >= 10 && med.wild <= 45, `wild ${med.wild}`);
  assert.ok(med.exact >= med.precise && med.precise > med.careful && med.careful > med.shaky && med.shaky > med.wild);
});

test('even the hardest tier can reach 90+ with the brush', () => {
  const rng = C.mulberry32(5);
  for (let tpl = 6; tpl < 9; tpl++) { const sc = []; for (let n = 0; n < 30; n++) { const tg = C.makeProfile(tpl, rng); sc.push(C.profileScore(trace(tg, rng), tg)); } assert.ok(median(sc) >= 90, `template ${tpl}: ${median(sc)}`); }
});

test('brush: bounded, smooth, no gaps on a fast stroke, same result from either side', () => {
  const rng = C.mulberry32(3), r = C.freshClay();
  let pi = rng() * 63, pr = rng() * 1.6;
  for (let f = 0; f < 720; f++) { const i = rng() * 63, t = rng() * 1.6; C.stroke(r, pi, pr, i, t, 1 / 60); pi = i; pr = t; }
  for (let i = 0; i < N; i++) {
    assert.ok(Number.isFinite(r[i]) && r[i] >= C.R_MIN - 1e-6 && r[i] <= C.R_MAX + 1e-6);
    if (i > 0 && i < N - 1) assert.ok(Math.abs(r[i - 1] - 2 * r[i] + r[i + 1]) < 0.2, 'no spikes');
  }
  const fast = C.freshClay(); C.stroke(fast, 0, 1.0, 0, 1.0, 1 / 60); C.stroke(fast, 0, 1.0, 63, 1.0, 1 / 60);   // touch, then the whole height in one frame
  for (let i = 0; i < N; i++) assert.ok(fast[i] > C.CLAY_R + 0.03, `gap at ${i}`);
  const hold = C.freshClay(); for (let f = 0; f < 60; f++) C.stroke(hold, 30, .3, 30, .3, 1 / 60);
  assert.ok(Math.abs(hold[30] - .3) < 0.01, 'holding still reaches the finger');
  assert.ok(Math.abs(hold[10] - C.CLAY_R) < 1e-3 && Math.abs(hold[50] - C.CLAY_R) < 1e-3, 'far clay is untouched');
  const left = C.freshClay(), right = C.freshClay();                      // caller passes |x|, so both sides are identical
  C.brush(left, 20, Math.abs(-0.9), .3); C.brush(right, 20, Math.abs(0.9), .3);
  assert.deepEqual(Array.from(left), Array.from(right));
});

test('tiers follow the spec boundaries', () => {
  assert.deepEqual([99.9, 92, 91.9, 80, 79.9, 60, 59.9, 35, 34.9, 0].map(C.tierFromScore), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('lathe mesh is a closed thick-walled solid facing outward', () => {
  const seg = 24, st = C.latheStatic(seg), rng = C.mulberry32(2);
  assert.equal(st.count, (seg + 1) * C.PROFILE_M);
  const shapes = [C.freshClay(), new Float32Array(N).fill(C.R_MIN), new Float32Array(N).fill(C.R_MAX)];
  for (let tpl = 0; tpl < 9; tpl++) shapes.push(C.makeProfile(tpl, rng));
  for (const radii of shapes) {
    const pos = new Float32Array(st.count * 3), nor = new Float32Array(st.count * 3), uv = new Float32Array(st.uv);
    C.fillLathe(radii, pos, nor, uv, seg);
    let vol = 0; const I = st.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      vol += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) + pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
    }
    // expected: solid of revolution of the outer wall minus the inner cavity
    let expect = 0; const dy = C.HEIGHT / (N - 1);
    for (let i = 0; i < N - 1; i++) { const ro = (radii[i] + radii[i + 1]) / 2, ri = Math.max(.08, ro - C.WALL), y = (i + .5) * dy; expect += Math.PI * dy * (ro * ro - (y > .14 ? ri * ri : 0)); }
    assert.ok(vol > 0, 'outward winding');
    assert.ok(Math.abs(vol - expect) / expect < 0.08, `volume ${vol} vs ${expect}`);
    for (let v = 0; v < st.count; v++) {
      const l = Math.hypot(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]);
      assert.ok(Math.abs(l - 1) < 1e-4 && Number.isFinite(pos[v * 3]));
      assert.ok(uv[v * 2] >= 0 && uv[v * 2] <= 1 && uv[v * 2 + 1] >= 0 && uv[v * 2 + 1] <= 1);
    }
    // seam closes: first and last ring coincide
    for (let m = 0; m < C.PROFILE_M; m++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(pos[m * 3 + k] - pos[(seg * C.PROFILE_M + m) * 3 + k]) < 1e-5);
    // outer wall normals point away from the axis on a plain cylinder
    if (radii === shapes[0]) assert.ok(nor[30 * 3] > 0.99);
  }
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
  for (const l of langs) walk(C.I18N.en, C.I18N[l], l);
  for (const l of langs) { assert.equal(C.I18N[l].glazes.length, 5); assert.equal(C.I18N[l].tiers.length, 5); assert.equal(C.I18N[l].quips.length, 5); assert.equal(C.I18N[l].myNames.length, 5); }
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['de']), 'en');
});

test('exhibit names', () => {
  assert.deepEqual(C.pieceNames('zh-Hans', 3, 0, 1), { official: '天青葫芦瓶', mine: '仿天青葫芦瓶' });
  assert.deepEqual(C.pieceNames('zh-Hant', 3, 0, 2), { official: '天青葫蘆瓶', mine: '疑似天青葫蘆瓶' });
  assert.deepEqual(C.pieceNames('en', 3, 0, 2), { official: 'Celadon Double Gourd', mine: 'Possibly a Celadon Double Gourd' });
  assert.equal(C.pieceNames('en', 0, 4, 4).mine, 'Unidentified ceramic object');
});

test('streak and text helpers', () => {
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261130, count: 2 }, 20261211), { last: 20261211, count: 1 });
  const m = s => s.length * 10;
  const lines = C.wrapText(m, '毕加索看了沉默，大英博物馆连夜撤回收藏申请', 110);
  assert.ok(lines.length >= 2); lines.forEach(l => assert.ok(m(l) <= 120));
  assert.equal(lines.join(''), '毕加索看了沉默，大英博物馆连夜撤回收藏申请');
});
