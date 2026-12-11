import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../color/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'PIGMENTS', 'BASE_WHITE', 'MAX_DROPS', 'ROUNDS', 'countsOf', 'mixLin',
  'linToSrgb', 'srgbToLin', 'hexLin', 'labFromLin', 'labFromSrgb', 'deltaE00', 'matchFromDE', 'ratingFromMatch', 'rankFromAvg', 'RANKS', 'RATINGS',
  'dailyRecipes', 'NAME_BINS', 'binOf', 'fmt', 'wrapText', 'I18N', 'pickLang', 'chipNames', 'judge']);
const lab = c => C.labFromLin(C.mixLin(c));
const hue = l => (Math.atan2(l[2], l[1]) * 180 / Math.PI + 360) % 360;
const chroma = l => Math.hypot(l[1], l[2]);
const toDrops = c => { const d = []; c.forEach((n, i) => { for (let k = 0; k < n; k++) d.push(i); }); return d; };
const pct = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor(a.length * p)];

test('paint mixes like paint, not like light', () => {
  const empty = lab([0, 0, 0, 0, 0]);
  assert.ok(empty[0] > 97 && chroma(empty) < 3, 'an untouched pot is white');
  const green = lab([0, 2, 2, 0, 0]);
  assert.ok(hue(green) > 108 && hue(green) < 165 && green[1] < -10, `blue + yellow is green (hue ${hue(green)})`);
  const orange = lab([2, 2, 0, 0, 0]);
  assert.ok(hue(orange) > 48 && hue(orange) < 78, `red + yellow is orange (hue ${hue(orange)})`);
  const violet = lab([2, 0, 2, 0, 0]);
  assert.ok(hue(violet) > 290 && hue(violet) < 345, `red + blue is purple (hue ${hue(violet)})`);
  const mud = C.mixLin([3, 3, 3, 0, 0]), mudLab = C.labFromLin(mud);
  assert.ok(mud[0] > mud[1] && mud[1] > mud[2], 'all three make brown');
  assert.ok(chroma(mudLab) < chroma(lab([3, 0, 0, 0, 0])) && mudLab[0] < lab([0, 3, 0, 0, 0])[0], 'and the brown is duller than its parts');
  // subtractive: a mix never reflects more than the plain average of its parts would
  const rng = C.mulberry32(4);
  for (let n = 0; n < 300; n++) {
    const c = [0, 1, 2, 3, 4].map(() => Math.floor(rng() * 5)), m = C.mixLin(c), tot = C.BASE_WHITE + c.reduce((s, v) => s + v, 0);
    for (let ch = 0; ch < 3; ch++) {
      const mean = (C.BASE_WHITE * C.PIGMENTS[4].lin[ch] + c.reduce((s, v, i) => s + v * C.PIGMENTS[i].lin[ch], 0)) / tot;
      assert.ok(m[ch] <= mean + 1e-12 && m[ch] > 0 && m[ch] < 1);
    }
  }
  let prev = 101;
  for (let k = 0; k <= 8; k++) { const L = lab([1, 2, 0, k, 0])[0]; assert.ok(L < prev, 'each drop of black is darker'); prev = L; }
  prev = -1;
  for (let k = 0; k <= 8; k++) { const L = lab([0, 0, 3, 1, k])[0]; assert.ok(L > prev, 'each drop of white is lighter'); prev = L; }
  let pc = -1;
  for (let k = 0; k <= 10; k++) { const ch = chroma(lab([k, 0, 0, 0, 0])); assert.ok(ch > pc, 'more pigment is more saturated'); pc = ch; }
});

test('only the drop counts matter: any order gives the same pot, and undo restores it exactly', () => {
  const rng = C.mulberry32(11);
  for (let n = 0; n < 100; n++) {
    const drops = []; for (let k = 0; k < 1 + Math.floor(rng() * 14); k++) drops.push(Math.floor(rng() * 5));
    const shuffled = drops.slice().sort(() => rng() - .5), recipe = [1, 1, 1, 0, 0];
    assert.deepEqual(C.countsOf(drops), C.countsOf(shuffled));
    assert.deepEqual(C.judge(recipe, drops), C.judge(recipe, shuffled));
    const before = C.mixLin(C.countsOf(drops)), more = drops.concat([Math.floor(rng() * 5)]);
    assert.deepEqual(C.mixLin(C.countsOf(more.slice(0, -1))), before);
  }
  assert.deepEqual(C.countsOf([]), [0, 0, 0, 0, 0]);
  assert.deepEqual(C.countsOf([0, 0, 4, 2, 2, 2]), [2, 0, 3, 0, 1]);
});

test('sRGB → Lab matches the reference values', () => {
  const near = (got, want, tol = 0.01) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < tol, `${got} vs ${want}`));
  near(C.labFromSrgb(255, 255, 255), [100, 0, 0]);
  near(C.labFromSrgb(0, 0, 0), [0, 0, 0]);
  near(C.labFromSrgb(255, 0, 0), [53.2408, 80.0925, 67.2032]);
  near(C.labFromSrgb(0, 255, 0), [87.7347, -86.1827, 83.1793]);
  near(C.labFromSrgb(0, 0, 255), [32.2970, 79.1875, -107.8602]);
  near(C.labFromSrgb(119, 119, 119), [50.03, 0, 0], 0.05);
  for (const v of [0, 0.001, 0.02, 0.2, 0.5, 0.9, 1]) assert.ok(Math.abs(C.srgbToLin(C.linToSrgb(v)) - v) < 1e-9);
  assert.equal(C.hexLin([1, 1, 1]), '#FFFFFF'); assert.equal(C.hexLin([0, 0, 0]), '#000000'); assert.equal(C.hexLin([1, 0, 2]), '#FF00FF');
  assert.match(C.hexLin(C.mixLin([1, 2, 3, 0, 1])), /^#[0-9A-F]{6}$/);
});

test('CIEDE2000 reproduces the published Sharma–Wu–Dalal test pairs', () => {
  const refs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412], [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 0, 0], [50, -1, 2], 2.3669], [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
    [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195], [[50, -0.001, 2.49], [50, 0.0009, -2.49], 4.8045],
    [[50, 2.5, 0], [50, 0, -2.5], 4.3065], [[50, 2.5, 0], [73, 25, -18], 27.1492], [[50, 2.5, 0], [61, -5, 29], 22.8977],
    [[50, 2.5, 0], [56, -27, -3], 31.903], [[50, 2.5, 0], [58, 24, 15], 19.4535],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[63.0109, -31.0961, -5.8663], [62.8187, -29.7946, -4.0864], 1.263],
    [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373], [[36.4612, 47.858, 18.3852], [36.2715, 50.5065, 21.2231], 1.4146],
    [[90.8027, -2.0831, 1.441], [91.1528, -1.6435, 0.0447], 1.4441], [[6.7747, -0.2908, -2.4247], [5.8714, -0.0985, -2.2286], 0.6377],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082]];
  for (const [a, b, want] of refs) {
    assert.ok(Math.abs(C.deltaE00(a, b) - want) < 1e-4, `${a} vs ${b}: ${C.deltaE00(a, b)} want ${want}`);
    assert.ok(Math.abs(C.deltaE00(b, a) - want) < 1e-4, 'symmetric');
  }
  assert.equal(C.deltaE00([40, 10, -20], [40, 10, -20]), 0);
});

test('match %, rating and rank boundaries', () => {
  assert.equal(C.matchFromDE(0), 99.9);
  let prev = 100;
  for (let d = 0; d <= 80; d += 0.5) { const m = C.matchFromDE(d); assert.ok(m <= prev && m >= 0 && m <= 99.9); prev = m; }
  assert.ok(C.matchFromDE(1) >= 97, 'a just-noticeable difference still reads as a match');
  assert.ok(C.matchFromDE(6) > 70 && C.matchFromDE(6) < 85);
  assert.ok(C.matchFromDE(30) < 20 && C.matchFromDE(60) < 2);
  assert.deepEqual([99.9, 92, 91.9, 78, 77.9, 50, 49.9, 0].map(C.ratingFromMatch), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([99.9, 90, 89.9, 80, 79.9, 66, 65.9, 45, 44.9, 0].map(C.rankFromAvg), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
});

test('daily recipes: same for everyone, harder each round, always a real and distinct colour', () => {
  assert.deepEqual(C.dailyRecipes(20261211), C.dailyRecipes(20261211));
  assert.notDeepEqual(C.dailyRecipes(20261211), C.dailyRecipes(20261212));
  const white = lab([0, 0, 0, 0, 0]);
  let clashes = 0;
  for (let seed = 20260101; seed < 20260101 + 400; seed++) {
    const rs = C.dailyRecipes(seed);
    assert.equal(rs.length, C.ROUNDS);
    const used = rs.map(r => r.filter(n => n > 0).length), total = rs.map(r => r.reduce((s, n) => s + n, 0));
    assert.equal(used[0], 2); assert.equal(used[1], 2); assert.equal(used[2], 3); assert.equal(used[3], 3); assert.equal(used[4], 4);
    assert.ok(total[0] >= 3 && total[0] <= 5 && total[1] >= 5 && total[1] <= 7 && total[2] >= 6 && total[2] <= 9 && total[3] >= 8 && total[3] <= 11 && total[4] >= 10 && total[4] <= 14, total.join());
    const labs = rs.map(r => { r.forEach(n => assert.ok(Number.isInteger(n) && n >= 0)); assert.ok(r[3] <= 2, 'black stays small'); assert.ok(total[rs.indexOf(r)] <= C.MAX_DROPS); return lab(r); });
    labs.forEach((l, i) => {
      assert.ok(l[0] >= 20, 'not nearly black'); assert.ok(C.deltaE00(l, white) >= 12, 'not nearly white');
      for (let j = 0; j < i; j++) if (C.deltaE00(l, labs[j]) < 14) clashes++;
    });
    rs.forEach(r => assert.equal(C.judge(r, toDrops(r)).match, 99.9, 'every target can be mixed exactly'));
  }
  assert.equal(clashes, 0, 'no two rounds of a day look alike');
});

test('names: 36 bins, a catalogue name and a deadpan name for each, in every language', () => {
  assert.equal(C.NAME_BINS, 36);
  const seen = new Set();
  for (let L = 2; L <= 98; L += 4) for (let a = -90; a <= 90; a += 6) for (let b = -90; b <= 90; b += 6) {
    const bin = C.binOf([L, a, b]); assert.ok(Number.isInteger(bin) && bin >= 0 && bin < 36); seen.add(bin);
  }
  assert.equal(seen.size, 36, 'every bin can be reached');
  for (const l of Object.keys(C.I18N)) for (const list of ['catalog', 'deadpan']) {
    const names = C.I18N[l][list];
    assert.equal(names.length, 36, `${l}.${list}`);
    assert.equal(new Set(names).size, 36, `${l}.${list} has duplicates`);
    names.forEach(n => assert.ok(typeof n === 'string' && n.trim().length >= 2));
    for (const n of names) assert.ok(!C.I18N[l][list === 'catalog' ? 'deadpan' : 'catalog'].includes(n));
  }
  // families land where you would expect
  assert.equal(C.I18N.en.catalog[C.binOf(C.labFromSrgb(255, 255, 255))], 'Porcelain');
  assert.equal(C.I18N.en.catalog[C.binOf(C.labFromSrgb(20, 20, 20))], 'Charcoal');
  assert.equal(C.I18N.en.catalog[C.binOf(C.labFromSrgb(40, 80, 200))], 'Cobalt');
  assert.equal(C.I18N.en.catalog[C.binOf(C.labFromSrgb(245, 225, 60))], 'Lemon');
  assert.equal(C.I18N.en.catalog[C.binOf(C.labFromSrgb(30, 110, 50))], 'Forest');
  assert.equal(C.I18N.en.catalog[C.binOf(C.labFromSrgb(200, 30, 40))], 'Signal Red');
  assert.equal(C.I18N['zh-Hans'].catalog[C.binOf(lab([0, 0, 2, 0, 0]))], '雾霾蓝');
  assert.equal(C.I18N['zh-Hans'].deadpan[C.binOf(lab([0, 2, 2, 0, 0]))], '隔夜抹茶');
  // only a spot-on mix earns the catalogue name
  assert.deepEqual(C.chipNames('en', 24, 16, 0), { sample: 'Haze Blue', yours: 'Sage' });
  assert.deepEqual(C.chipNames('en', 24, 16, 1), { sample: 'Haze Blue', yours: 'Day-old Matcha' });
  assert.deepEqual(C.chipNames('zh-Hans', 24, 16, 3), { sample: '雾霾蓝', yours: '隔夜抹茶' });
  assert.deepEqual(C.chipNames('zh-Hant', 24, 16, 2), { sample: '霧霾藍', yours: '隔夜抹茶' });
});

test('judging a round', () => {
  const j = C.judge([0, 2, 2, 0, 0], [1, 2, 1, 2]);
  assert.equal(j.match, 99.9); assert.equal(j.rating, 0); assert.equal(j.dE, 0); assert.equal(j.tHex, j.mHex); assert.equal(j.tBin, j.mBin); assert.equal(j.drops, 4);
  const none = C.judge([0, 2, 2, 0, 0], []);
  assert.equal(none.mHex, C.hexLin(C.mixLin([0, 0, 0, 0, 0]))); assert.ok(none.match < 60 && none.drops === 0);
  const wrong = C.judge([0, 2, 2, 0, 0], [0, 0, 0, 0, 3]);
  assert.ok(wrong.match < none.match && wrong.rating === 3);
  const close = C.judge([2, 3, 0, 1, 0], [0, 0, 1, 1, 1, 1, 3]);
  assert.ok(close.match > none.match && close.match < 99.9 && close.dE > 0);
});

test('simulated mixers land in the intended bands', () => {
  const rng = C.mulberry32(9), gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rng(); return (s - 3) / 0.707; };
  // remembers the colour roughly: overall strength off by a factor, each pigment off by some drops, sometimes a stray pigment
  const mixer = (sc, sd, stray) => c => { const k = Math.exp(gauss() * sc); return c.map(n => Math.max(0, Math.round(n * k + gauss() * (n ? sd : 0) + (n === 0 && rng() < stray ? 1 : 0)))); };
  const models = { exact: c => c.slice(), careful: mixer(.18, .75, .08), casual: mixer(.4, 1.6, .3), random: () => [0, 1, 2, 3, 4].map(i => rng() < .5 ? 0 : Math.floor(rng() * (i === 3 ? 3 : 6))) };
  const out = {};
  for (const [name, f] of Object.entries(models)) {
    const dEs = [], avgs = [];
    for (let s = 0; s < 300; s++) { let sum = 0; for (const r of C.dailyRecipes(1000 + s)) { const j = C.judge(r, toDrops(f(r))); dEs.push(j.dE); sum += j.match; } avgs.push(sum / 5); }
    out[name] = { dE: pct(dEs, .5), avg: pct(avgs, .5), rank: C.rankFromAvg(pct(avgs, .5)) };
  }
  assert.equal(out.exact.avg, 99.9); assert.equal(out.exact.rank, 0);
  assert.ok(out.careful.dE >= 3 && out.careful.dE <= 9, `careful ΔE ${out.careful.dE}`);
  assert.ok(out.careful.avg >= 68 && out.careful.avg <= 88 && out.careful.rank >= 1 && out.careful.rank <= 2, `careful ${out.careful.avg}`);
  assert.ok(out.casual.dE >= 7 && out.casual.dE <= 18, `casual ΔE ${out.casual.dE}`);
  assert.ok(out.casual.avg >= 45 && out.casual.avg <= 68 && out.casual.rank === 3, `casual ${out.casual.avg}`);
  assert.ok(out.random.dE >= 20, `random ΔE ${out.random.dE}`);
  assert.ok(out.random.avg < 35 && out.random.rank === 4, `random ${out.random.avg}`);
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
  for (const l of langs) { assert.equal(C.I18N[l].ranks.length, 5); C.I18N[l].ranks.forEach(r => assert.equal(r.length, 2)); }
  assert.equal(C.I18N.en.title, 'COLOR BY FEEL'); assert.equal(C.I18N['zh-Hans'].title, '凭感觉调色'); assert.equal(C.I18N['zh-Hant'].title, '憑感覺調色');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr']), 'en');
  assert.equal(C.pickLang('zh-Hant', ['en']), 'zh-Hant');
});

test('streak and text helpers', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261130, count: 2 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('{a} → {b} {c}', { a: 1, b: 2 }), '1 → 2 {c}');
  const m = s => s.length * 10;
  for (const txt of [C.I18N['zh-Hans'].taunt, C.I18N.en.taunt]) {
    const lines = C.wrapText(m, txt, 140);
    assert.ok(lines.length > 1); lines.forEach(l => assert.ok(m(l) <= 150, l));
    assert.equal(lines.join('').replace(/\s/g, ''), txt.replace(/\s/g, ''));
  }
});
