import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../witness/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'FEATS', 'LEVELS', 'CAT', 'NF', 'F_GAP', 'F_WIDTH', 'CRIMES',
  'featDist', 'credit', 'makeFace', 'makeCase', 'dailyCases', 'randomCase', 'startAnswers', 'credibility', 'wrongFeatures', 'tierFromScore',
  'faceDims', 'drawFace', 'anchor', 'drawMarks', 'HAIR_FILL', 'fmt', 'wrapText', 'I18N', 'pickLang']);
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

// a 2D context that only writes down what was drawn
function recorder() {
  const log = []; let depth = 0, bad = 0;
  const g = new Proxy({}, {
    get(t, k) {
      if (k === 'log') return log; if (k === 'depth') return depth; if (k === 'bad') return bad;
      return (...a) => {
        if (k === 'save') depth++; if (k === 'restore') depth--;
        for (const v of a.flat()) if (typeof v === 'number' && !Number.isFinite(v)) bad++;
        log.push(k + '(' + a.map(v => typeof v === 'number' ? v.toFixed(3) : JSON.stringify(v)).join(',') + ')');
      };
    },
    set(t, k, v) { log.push(k + '=' + v); return true; },
  });
  return g;
}

test('daily cases: same for everyone that day, three steps of difficulty', () => {
  const a = C.dailyCases(20261211), b = C.dailyCases(20261211), c = C.dailyCases(20261212);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map(x => x.face), c.map(x => x.face));
  for (let seed = 20261201; seed < 20261290; seed++) {
    const cases = C.dailyCases(seed);
    assert.equal(cases.length, 3);
    cases.forEach((cs, lv) => {
      assert.equal(cs.level, lv);
      assert.equal(cs.face.length, C.NF);
      const cat = cs.asked.filter(f => f < C.CAT), slide = cs.asked.filter(f => f >= C.CAT);
      if (lv === 0) { assert.equal(cat.length, 4); assert.equal(slide.length, 0); }
      if (lv === 1) { assert.equal(cat.length, 5); assert.equal(slide.length, 1); }
      if (lv === 2) { assert.equal(slide.length, 2); assert.equal(cat.length, cs.face[1] === 0 ? 7 : 8); }
      assert.deepEqual(cs.asked, cs.asked.slice().sort((x, y) => x - y));
      if (cs.face[1] === 0) assert.ok(!cs.asked.includes(2), 'a bald suspect has no hair shade to recall');
      for (const f of cat) {
        const ch = cs.choices[f], n = C.FEATS[f].n;
        assert.ok(ch.includes(cs.face[f]), 'the truth is always on offer');
        assert.equal(ch.length, Math.min(n, C.LEVELS[lv].opt));
        assert.ok(ch.length <= 6, 'fits the six option slots');
        assert.deepEqual(ch, [...new Set(ch)].sort((x, y) => x - y));
        ch.forEach(o => assert.ok(Number.isInteger(o) && o >= 0 && o < n));
      }
      for (const f of slide) { const v = cs.face[f]; assert.ok(v >= 0 && v <= 1 && Math.abs(v - .5) >= .19, 'slider truth is never the resting middle: ' + v); }
      assert.equal(cs.limit, C.LEVELS[lv].limit);
      assert.ok(cs.crime >= 0 && cs.crime < C.CRIMES && cs.no >= 1000 && cs.no <= 9999);
    });
    assert.ok(cases[0].limit < cases[1].limit && cases[1].limit < cases[2].limit);
  }
  const rng = C.mulberry32(5), levels = new Set();
  for (let i = 0; i < 60; i++) levels.add(C.randomCase(rng).level);
  assert.equal(levels.size, 3);
});

test('every option list is well formed and has a usable likeness distance', () => {
  assert.equal(C.FEATS.length, C.NF);
  for (let f = 0; f < C.CAT; f++) {
    const F = C.FEATS[f];
    assert.equal(F.c.length, F.n);
    let max = 0;
    for (let a = 0; a < F.n; a++) for (let b = 0; b < F.n; b++) {
      const d = C.featDist(f, a, b);
      assert.ok(d >= 0 && d <= 1 + 1e-9);
      assert.equal(d, C.featDist(f, b, a));
      if (a === b) assert.equal(d, 0); else assert.ok(d > 0.05, `${F.k} options ${a} and ${b} are indistinguishable`);
      max = Math.max(max, d);
    }
    assert.ok(Math.abs(max - 1) < 1e-9);
  }
  assert.equal(C.HAIR_FILL.length, C.FEATS[2].n);
  for (const l of Object.keys(C.I18N)) { assert.equal(C.I18N[l].feats.length, C.NF); assert.equal(C.I18N[l].crimes.length, C.CRIMES); }
});

test('credibility: exact = 99.9, nothing recalled = 0, a near miss beats a far miss', () => {
  const rng = C.mulberry32(11);
  for (let i = 0; i < 300; i++) {
    const cs = C.makeCase(i % 3, rng);
    assert.equal(C.credibility(cs.face.slice(), cs), 99.9);
    assert.deepEqual(C.wrongFeatures(cs.face.slice(), cs), []);
    const blank = C.startAnswers(cs);
    assert.equal(C.credibility(blank, cs), 0);
    assert.deepEqual(C.wrongFeatures(blank, cs), cs.asked);
    cs.asked.forEach(f => assert.equal(blank[f], null));
    blank.forEach((v, f) => { if (!cs.asked.includes(f)) assert.equal(v, cs.face[f]); });
  }
  // mouth: smile(0) vs smirk(4) is close, smile vs frown(2) is opposite
  assert.ok(C.credit(6, 4, 0) > C.credit(6, 2, 0));
  assert.equal(C.credit(6, 0, 0), 1);
  assert.ok(C.credit(6, 4, 0) < 0.7 + 1e-9, 'a miss never earns as much as the truth');
  assert.ok(C.credit(3, 4, 0) > C.credit(3, 2, 0), 'bushy is nearer to flat than stern is');
  const cs = { face: [0, 1, 0, 0, 0, 0, 0, 0, .2, .8], asked: [3, 6], choices: {} };
  const near = cs.face.slice(), far = cs.face.slice(); near[6] = 4; far[6] = 2;
  assert.ok(C.credibility(near, cs) > C.credibility(far, cs));
  const one = cs.face.slice(); one[6] = null;
  assert.deepEqual(C.wrongFeatures(one, cs), [6]);
});

test('sliders: a small dead zone, then credit falls steadily to nothing', () => {
  assert.equal(C.credit(C.F_GAP, .2, .2), 1);
  assert.equal(C.credit(C.F_GAP, .24, .2), 1);
  assert.equal(C.credit(C.F_WIDTH, null, .2), 0);
  let prev = 1;
  for (let d = .06; d <= 1; d += .02) { const c = C.credit(C.F_GAP, d, 0); assert.ok(c <= prev + 1e-12 && c >= 0); prev = c; }
  assert.equal(C.credit(C.F_GAP, .9, .1), 0);
  assert.ok(C.credit(C.F_WIDTH, .5, .2) < .6, 'leaving the slider in the middle is not a free pass');
});

test('tiers follow the 92 / 80 / 60 / 35 boundaries', () => {
  assert.deepEqual([99.9, 92, 91.9, 80, 79.9, 60, 59.9, 35, 34.9, 0].map(C.tierFromScore), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('simulated witnesses land in the intended bands', () => {
  const rng = C.mulberry32(42);
  const witness = (cs, g) => {
    const a = C.startAnswers(cs);
    for (const f of cs.asked) {
      if (f < C.CAT) {
        const ch = cs.choices[f], t = cs.face[f], u = rng(), others = ch.filter(x => x !== t);
        if (g.random) a[f] = ch[Math.floor(rng() * ch.length)];
        else if (u < g.exact) a[f] = t;
        else if (u < g.exact + g.near) a[f] = others.sort((x, y) => C.featDist(f, x, t) - C.featDist(f, y, t))[0];
        else a[f] = others[Math.floor(rng() * others.length)];
      } else a[f] = g.random ? rng() : Math.min(1, Math.max(0, cs.face[f] + (rng() * 2 - 1) * g.sig * 1.7));
    }
    return a;
  };
  const run = g => { const sc = []; for (let n = 0; n < 900; n++) { const cs = C.makeCase(n % 3, rng); sc.push(C.credibility(witness(cs, g), cs)); } return median(sc); };
  const careful = run({ exact: .72, near: .18, sig: .1 }), hazy = run({ exact: .5, near: .25, sig: .2 }), random = run({ random: true });
  assert.ok(careful >= 70 && careful <= 88, `careful ${careful}`);
  assert.ok(hazy >= 40 && hazy < careful, `hazy ${hazy}`);
  assert.ok(random < 40, `random ${random}`);
});

test('the face routine draws every option differently, cleanly, and survives a blank vector', () => {
  const base = [0, 2, 1, 0, 1, 1, 0, 0, .5, .5];
  for (let f = 0; f < C.CAT; f++) {
    const seen = new Map();
    for (let o = 0; o < C.FEATS[f].n; o++) {
      const p = base.slice(); p[f] = o;
      const g = recorder(); C.drawFace(g, p, 100, 100, 40);
      assert.equal(g.depth, 0, 'save/restore balanced');
      assert.equal(g.bad, 0, 'no NaN coordinates');
      const sig = g.log.join('|');
      assert.ok(!seen.has(sig), `${C.FEATS[f].k}: option ${o} draws exactly like option ${seen.get(sig)}`);
      seen.set(sig, o);
    }
  }
  for (const f of [C.F_GAP, C.F_WIDTH]) {
    const a = base.slice(), b = base.slice(); a[f] = .1; b[f] = .9;
    const ga = recorder(), gb = recorder(); C.drawFace(ga, a, 0, 0, 1); C.drawFace(gb, b, 0, 0, 1);
    assert.notEqual(ga.log.join('|'), gb.log.join('|'));
  }
  const blank = recorder(); C.drawFace(blank, new Array(C.NF).fill(null), 50, 50, 20);
  assert.equal(blank.depth, 0); assert.equal(blank.bad, 0);
  assert.ok(blank.log.some(l => l.startsWith('setLineDash')), 'unknown face shape is a dashed placeholder');
  // every combination a daily case can produce draws without bad numbers
  const rng = C.mulberry32(3);
  for (let i = 0; i < 400; i++) {
    const cs = C.makeCase(i % 3, rng), g = recorder();
    C.drawFace(g, cs.face, 10, 10, 30); C.drawMarks(g, cs.face, cs.asked, 10, 10, 30, '#FFC400');
    assert.equal(g.bad, 0); assert.equal(g.depth, 0);
    const d = C.faceDims(cs.face);
    assert.ok(d.ex + .16 <= d.W + .02, 'eyes and glasses stay inside the face');
    for (let f = 0; f < C.NF; f++) { const a = C.anchor(f, cs.face); assert.ok(Math.abs(a[0]) < 1.4 && Math.abs(a[1]) < 1.6); }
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
  for (const l of langs) { walk(C.I18N.en, C.I18N[l], l); assert.equal(C.I18N[l].tiers.length, 5); assert.equal(C.I18N[l].quips.length, 5); }
  assert.equal(C.I18N['zh-Hans'].title, '三秒目击者');
  assert.equal(C.I18N['zh-Hant'].title, '三秒目擊者');
  assert.equal(C.I18N.en.title, '3-SECOND WITNESS');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['de']), 'en');
});

test('streak and text helpers', () => {
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261130, count: 2 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('Wanted for {c}', { c: 'x' }), 'Wanted for x');
  const m = s => s.length * 10, txt = '警方感谢你的热心，并礼貌地把画像收进了抽屉';
  const lines = C.wrapText(m, txt, 110);
  assert.ok(lines.length >= 2); lines.forEach(l => assert.ok(m(l) <= 120));
  assert.equal(lines.join(''), txt);
});
