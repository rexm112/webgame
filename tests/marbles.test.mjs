import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../marbles/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'ROUNDS', 'MAX_MARBLES', 'PALETTES', 'JAR_H',
  'COUNT_RANGES', 'jarRadius', 'jarVolume', 'makeRounds', 'wallLimit', 'latticeSites', 'packJar', 'G_MIN', 'G_MAX', 'G_START', 'scrubPos',
  'scrubValue', 'missPct', 'scoreFromMiss', 'ratingFromMiss', 'rankFromAvg', 'fmtMiss', 'summarize', 'roundResult', 'RANKS', 'RATINGS',
  'fmt', 'wrapText', 'I18N', 'pickLang']);

test('daily jars: same for everyone that day, different the next', () => {
  assert.deepEqual(C.makeRounds(20261211), C.makeRounds(20261211));
  assert.notDeepEqual(C.makeRounds(20261211).map(r => r.n), C.makeRounds(20261212).map(r => r.n));
  const a = C.packJar(C.makeRounds(20261211)[2]), b = C.packJar(C.makeRounds(20261211)[2]);
  assert.deepEqual(Array.from(a.pos), Array.from(b.pos));
});

test('counts climb through the intended bands, are never round numbers, and size / shape / fill give nothing away', () => {
  const sizeOrder = new Set(), fills = [];
  for (let seed = 20261201; seed < 20261301; seed++) {
    const rs = C.makeRounds(seed);
    assert.equal(rs.length, C.ROUNDS);
    assert.deepEqual(rs.map(r => r.shape).sort(), [0, 1, 2, 3, 4], 'every jar shape once a day');
    rs.forEach((r, i) => {
      const [lo, hi] = C.COUNT_RANGES[i];
      assert.ok(r.n >= lo && r.n <= hi + 3, `round ${i}: ${r.n}`);
      assert.notEqual(r.n % 5, 0, `round number ${r.n}`);
      assert.ok(r.n <= C.MAX_MARBLES);
      assert.ok(r.a >= .085 && r.a <= .34);
      assert.ok(r.pal >= 0 && r.pal < C.PALETTES);
      if (i) assert.ok(r.n > rs[i - 1].n);
    });
    const packed = rs.map(C.packJar);
    sizeOrder.add(packed.map((p, i) => i).sort((x, y) => packed[x].a - packed[y].a).join(''));
    packed.forEach(p => fills.push(p.top / p.H));
  }
  assert.ok(sizeOrder.size > 3, 'marble size is not tied to the round order');
  assert.ok(Math.min(...fills) < .6 && Math.max(...fills) > .9, 'some jars half empty, some brim-full');
});

test('packing: exactly N marbles, none overlapping, all inside the glass, ordered bottom to top', () => {
  let worst = 1;
  for (let seed = 1; seed <= 60; seed++) for (const spec of C.makeRounds(seed * 7919)) {
    const p = C.packJar(spec), d = 2 * p.a;
    assert.equal(p.n, spec.n); assert.equal(p.pos.length, spec.n * 3);
    assert.ok(p.a <= spec.a + 1e-12 && p.a > .04);
    for (let i = 0; i < p.n; i++) {
      const x = p.pos[i * 3], y = p.pos[i * 3 + 1], z = p.pos[i * 3 + 2];
      assert.ok(Number.isFinite(x + y + z));
      assert.ok(y >= p.a - 1e-4 && y <= p.H - p.a + 1e-4, `height ${y}`);
      assert.ok(Math.hypot(x, z) <= C.jarRadius(spec.shape, y) - p.a + 1e-4, 'through the wall');
      if (i) assert.ok(y >= p.pos[(i - 1) * 3 + 1] - 1e-6, 'counted bottom to top');
      for (let j = i + 1; j < p.n; j++) {
        const dy = p.pos[j * 3 + 1] - y; if (dy > d) break;
        const l = Math.hypot(p.pos[j * 3] - x, dy, p.pos[j * 3 + 2] - z) / d; if (l < worst) worst = l;
      }
    }
    assert.ok(p.top <= p.H + 1e-4);
  }
  assert.ok(worst > .97, `marbles overlap by ${((1 - worst) * 100).toFixed(1)}% of a diameter`);
});

test('a jar that cannot hold N at the asked size gets smaller marbles, not fewer', () => {
  for (const shape of [0, 1, 2, 3, 4]) {
    const spec = { n: 453, shape, a: .34, pal: 0, seed: 77 + shape }, p = C.packJar(spec);
    assert.equal(p.n, 453); assert.ok(p.a < .34);
    assert.deepEqual(Array.from(C.packJar(spec).pos), Array.from(p.pos));
  }
  const few = C.packJar({ n: 3, shape: 2, a: .34, pal: 0, seed: 5 });
  assert.equal(few.n, 3);
});

test('guess dial: every whole number from 10 to 999 is reachable, in order, and it opens at a neutral 100', () => {
  assert.equal(C.G_START, 100);
  for (let v = C.G_MIN; v <= C.G_MAX; v++) assert.equal(C.scrubValue(C.scrubPos(v)), v);
  const seen = new Set(); let prev = 0;
  for (let p = C.scrubPos(C.G_MIN) - 5; p <= C.scrubPos(C.G_MAX) + 5; p += .05) { const v = C.scrubValue(p); assert.ok(v >= prev); prev = v; seen.add(v); }
  assert.equal(seen.size, 990);
  assert.equal(C.scrubValue(-1e6), 10); assert.equal(C.scrubValue(1e6), 999);
  assert.ok(C.scrubPos(31) - C.scrubPos(30) > 3, 'fine at the low end');
  assert.ok(C.scrubPos(999) - C.scrubPos(100) < 560, 'the top is about one and a half swipes away');
});

test('miss, score, ratings and ranks', () => {
  assert.ok(Math.abs(C.missPct(80, 213) - -62.44) < .01);
  assert.equal(C.fmtMiss(C.missPct(80, 213)), '−62%');
  assert.equal(C.fmtMiss(C.missPct(250, 200)), '+25%');
  assert.equal(C.fmtMiss(0), '±0%'); assert.equal(C.fmtMiss(-.3), '±0%'); assert.equal(C.fmtMiss(18.24, 1), '+18.2%');
  assert.equal(C.scoreFromMiss(0), 100);
  assert.equal(C.scoreFromMiss(10), C.scoreFromMiss(-10));
  let prev = 101; for (let m = 0; m <= 300; m += 2.5) { const s = C.scoreFromMiss(m); assert.ok(s <= prev && s >= 0); prev = s; }
  assert.deepEqual([0, 3, -3.1, 10, 10.1, -25, 25.1, 400].map(C.ratingFromMiss), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([0, 5, 5.01, 12, 12.01, 22, 22.01, 40, 40.01].map(C.rankFromAvg), [0, 0, 1, 1, 2, 2, 3, 3, 4]);
  const rounds = [[30, 28], [50, 61], [100, 131], [300, 222], [150, 409]].map(([g, n]) => C.roundResult(g, n));
  const s = C.summarize(rounds);
  assert.ok(Math.abs(s.avg - rounds.reduce((a, r) => a + Math.abs(r.miss), 0) / 5) < 1e-9);
  assert.equal(s.bestI, 0); assert.equal(s.worstI, 4); assert.equal(s.rank, C.rankFromAvg(s.avg));
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
});

test('simulated guessers land in the intended bands', () => {
  const rng = C.mulberry32(9), gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rng(); return (u - 3) / Math.SQRT1_2; };
  const play = model => {
    const avgs = [], ranks = [0, 0, 0, 0, 0];
    for (let s = 0; s < 300; s++) { const sm = C.summarize(C.makeRounds(1000 + s).map(sp => C.roundResult(Math.min(999, Math.max(10, Math.round(model(sp.n)))), sp.n))); avgs.push(sm.avg); ranks[sm.rank]++; }
    return { med: avgs.sort((a, b) => a - b)[150], ranks };
  };
  const precise = play(n => n * Math.exp(gauss() * .035));
  const careful = play(n => n * (1 - .07 * Math.max(0, Math.log10(n / 30))) * Math.exp(gauss() * .2));       // people under-count big piles
  const casual = play(n => Math.pow(n, .86) * 1.25 * Math.exp(gauss() * .38));
  assert.ok(precise.med < 5 && precise.ranks[0] > 250, 'a near-exact counter earns SSS');
  assert.ok(careful.med >= 10 && careful.med <= 25, `careful ${careful.med}`);
  assert.ok(careful.ranks[1] + careful.ranks[2] > 200, 'careful guessers mostly land on S / A');
  assert.ok(casual.med >= 28 && casual.med <= 60, `casual ${casual.med}`);
  assert.ok(casual.ranks[3] + casual.ranks[4] > 240, 'casual guessers mostly land on B / C');
});

test('three languages carry the same keys and placeholders', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  const walk = (a, b, path) => {
    if (typeof a === 'string') { assert.equal(typeof b, 'string', path); assert.ok(b.length > 0, path); assert.equal(ph(b), ph(a), path + ' placeholders'); return; }
    assert.deepEqual(Object.keys(b), Object.keys(a), path);
    for (const k of Object.keys(a)) walk(a[k], b[k], path + '.' + k);
  };
  for (const l of langs) { walk(C.I18N.en, C.I18N[l], l); assert.equal(C.I18N[l].ranks.length, 5); }
  assert.equal(C.I18N.en.title, 'COUNT IN 3'); assert.equal(C.I18N['zh-Hans'].title, '三秒数豆'); assert.equal(C.I18N['zh-Hant'].title, '三秒數豆');
  assert.equal(C.I18N.en.rule, 'Three seconds with the jar. How many?');
  assert.equal(C.I18N['zh-Hans'].rule, '看 3 秒，猜罐子里有多少颗'); assert.equal(C.I18N['zh-Hant'].rule, '看 3 秒，猜罐子裡有多少顆');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant'); assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans'); assert.equal(C.pickLang(null, ['de']), 'en');
});

test('streak and text helpers', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261130, count: 2 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('a {x} b {y}', { x: 1 }), 'a 1 b {y}');
  const m = s => s.length * 10;
  for (const l of Object.keys(C.I18N)) { const lines = C.wrapText(m, C.I18N[l].challenge, 180); assert.ok(lines.length > 1); lines.forEach(q => assert.ok(m(q) <= 200, q)); }
});
