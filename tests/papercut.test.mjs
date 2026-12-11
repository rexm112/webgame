import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../papercut/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'G', 'CELLS', 'SECTOR_N', 'BRUSH_R',
  'sectorMask', 'paperCount', 'wget', 'unfoldAt', 'primHit', 'rasterize', 'erode', 'sheetHolds', 'validTarget', 'makeTarget',
  'dailyPieces', 'randomPiece', 'brushStroke', 'cutBand', 'cutTerritories', 'likeness', 'tierFromScore', 'blurCell', 'fmt', 'wrapText',
  'I18N', 'pickLang', 'pieceNames']);
const G = C.G, r = C.BRUSH_R;
const quant = (a, p) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * p)];

// --- simulated players: they know where the sample's cuts are and dab the real brush there, with hand error ---
const PAD = 10, N = G + 2 * PAD;
function distField(target) {                 // distance from each (padded) cell centre to the nearest sample paper cell
  const D = new Float32Array(N * N), W = 9;
  for (let J = 0; J < N; J++) for (let I = 0; I < N; I++) {
    let best = W * W + 1;
    for (let dj = -W; dj <= W; dj++) { const j = J - PAD + dj; if (j < 0 || j >= G) continue;
      for (let di = -W; di <= W; di++) { const i = I - PAD + di; if (i < j || i >= G) continue; if (target[j * G + i]) { const d = di * di + dj * dj; if (d < best) best = d; } } }
    D[J * N + I] = Math.sqrt(best) / G;
  }
  return D;
}
const gauss = rng => { let s = 0; for (let k = 0; k < 6; k++) s += rng(); return (s - 3) / 0.7071; };
function dabs(piece, rng, { off = 0, jit = 0, grow = 0, forget = 0 } = {}) {
  const D = distField(piece.mask), out = [];
  const cuts = piece.cuts.map(c => ({ c, dx: gauss(rng) * off, dy: gauss(rng) * off, g: gauss(rng) * grow, skip: false }));
  if (forget && cuts.length > 1 && rng() < forget) cuts[Math.floor(rng() * cuts.length)].skip = true;
  for (let J = 0; J < N; J += 2) for (let I = 0; I < N; I += 2) {
    const x = (I - PAD + .5) / G, y = (J - PAD + .5) / G, d = D[J * N + I];
    if (d < 0.004) continue;
    let cut = cuts.find(q => q.c.prims.some(p => C.primHit(p, x, y)));
    if (!cut) { if (d <= r) continue; cut = { dx: 0, dy: 0, g: 0, skip: false }; }
    if (cut.skip || d <= r - cut.g) continue;
    out.push([x + cut.dx + gauss(rng) * jit, y + cut.dy + gauss(rng) * jit]);
  }
  return out;
}
function player(piece, rng, o) { const m = C.sectorMask(); for (const [x, y] of dabs(piece, rng, o)) C.brushStroke(m, x, y, x, y, r); return m; }
function scribble(rng, strokes) { const m = C.sectorMask(); let x = rng(), y = rng() * x; for (let s = 0; s < strokes; s++) { const nx = rng(), ny = rng(); C.brushStroke(m, x, y, nx, ny, r); x = nx; y = ny; } return m; }

test('the wedge is one eighth of the sheet', () => {
  const m = C.sectorMask();
  assert.equal(C.paperCount(m), C.SECTOR_N);
  assert.equal(C.SECTOR_N, G * (G + 1) / 2);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) assert.equal(m[j * G + i], j <= i ? 1 : 0);
});

test('unfolding: all eight dihedral images of a wedge point read the same cell', () => {
  const rng = C.mulberry32(3), piece = C.makeTarget(2, C.mulberry32(11)), m = piece.mask;
  for (let n = 0; n < 4000; n++) {
    const x = rng() * 0.999, y = rng() * x, v = m[Math.floor(y * G) * G + Math.floor(x * G)];
    for (const [X, Y] of [[x, y], [-x, y], [x, -y], [-x, -y], [y, x], [-y, x], [y, -x], [-y, -x]]) assert.equal(C.unfoldAt(m, X, Y), v);
  }
  assert.equal(C.unfoldAt(C.sectorMask(), 1.0, 0.2), 0);
  assert.equal(C.unfoldAt(C.sectorMask(), -0.3, 1.2), 0);
  assert.equal(C.unfoldAt(C.sectorMask(), 0, 0), 1);
  // reading through the folds mirrors, and stops at the rim
  for (let n = 0; n < 500; n++) {
    const i = Math.floor(rng() * G), j = Math.floor(rng() * (i + 1)), v = m[j * G + i];
    assert.equal(C.wget(m, i, j), v); assert.equal(C.wget(m, j, i), v); assert.equal(C.wget(m, -1 - i, j), v); assert.equal(C.wget(m, i, -1 - j), v);
  }
  assert.equal(C.wget(C.sectorMask(), G, 3), 0);
});

test('daily pieces: same for everyone that day, three rising tiers', () => {
  const a = C.dailyPieces(20261211), b = C.dailyPieces(20261211), c = C.dailyPieces(20261212);
  assert.equal(a.length, 3);
  a.forEach((p, t) => {
    assert.equal(p.tier, t);
    assert.deepEqual(Array.from(p.mask), Array.from(b[t].mask));
    assert.notDeepEqual(Array.from(p.mask), Array.from(c[t].mask));
  });
  for (let seed = 20261201; seed < 20261240; seed++) {
    const [p0, p1, p2] = C.dailyPieces(seed);
    assert.equal(p0.cuts.length, 2);
    assert.ok(p1.cuts.length >= 3 && p1.cuts.length <= 4);
    assert.ok(p2.cuts.length >= 4 && p2.cuts.length <= 5);
    assert.ok(p0.cuts.length < p1.cuts.length && p1.cuts.length <= p2.cuts.length);
  }
  const rng = C.mulberry32(5), tiers = new Set(); for (let n = 0; n < 40; n++) tiers.add(C.randomPiece(rng).tier);
  assert.equal(tiers.size, 3);
});

test('every sample is one sturdy piece of paper with a sensible amount left, and has a name', () => {
  const rims = new Set(), motifs = new Set();
  for (let seed = 20261201; seed < 20261201 + 150; seed++) for (const p of C.dailyPieces(seed)) {
    assert.ok(p.left >= .35 && p.left <= .85, `paper left ${p.left}`);
    assert.equal(p.left, C.paperCount(p.mask) / C.SECTOR_N);
    assert.ok(C.sheetHolds(p.mask), 'in one piece');
    assert.ok(C.validTarget(p.mask), 'no hair-thin bridges');
    assert.deepEqual(Array.from(C.rasterize(p.cuts)), Array.from(p.mask));
    for (let j = 0; j < G; j++) for (let i = 0; i < j; i++) assert.equal(p.mask[j * G + i], 0, 'no paper outside the wedge');
    for (const c of p.cuts) assert.ok(['rim', 'tip', 'notch'].includes(c.kind) && c.prims.length >= 1);
    for (const l of Object.keys(C.I18N)) { assert.ok(C.I18N[l].rims[p.rim], `${l} rim ${p.rim}`); assert.ok(C.I18N[l].motifs[p.motif], `${l} motif ${p.motif}`); }
    rims.add(p.rim); motifs.add(p.motif);
  }
  assert.deepEqual([...rims].sort(), ['round', 'scallop', 'star', 'zig']);
  assert.deepEqual([...motifs].sort(), ['disc', 'heart', 'slot', 'tri']);
});

test('"holds together" on the wedge really means the unfolded sheet is one piece', () => {
  const whole = m => {                        // brute force on the full 2G×2G sheet
    const S = 2 * G, seen = new Uint8Array(S * S), at = (I, J) => C.unfoldAt(m, (I + .5) / G - 1, (J + .5) / G - 1);
    let parts = 0;
    for (let J = 0; J < S; J++) for (let I = 0; I < S; I++) {
      if (seen[J * S + I] || !at(I, J)) continue;
      parts++; const st = [[I, J]]; seen[J * S + I] = 1;
      while (st.length) { const [a, b] = st.pop(); for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = a + da, y = b + db; if (x < 0 || y < 0 || x >= S || y >= S || seen[y * S + x] || !at(x, y)) continue; seen[y * S + x] = 1; st.push([x, y]); } }
    }
    return parts === 1;
  };
  for (const p of C.dailyPieces(20261211)) { assert.ok(C.sheetHolds(p.mask)); assert.ok(whole(p.mask)); }
  // a cut right across the wedge from fold to fold: the centre falls out
  const across = C.sectorMask(); C.brushStroke(across, .5, -0.05, .5, .6, .04);
  assert.equal(C.sheetHolds(across), false); assert.equal(whole(across), false);
  // cutting off the diagonal fold only: eight… no, four separate pairs
  const strip = C.sectorMask(); for (let k = 0; k <= 20; k++) C.brushStroke(strip, k / 20, k / 20, k / 20, k / 20, .04);
  assert.equal(C.sheetHolds(strip), false); assert.equal(whole(strip), false);
  const hole = C.sectorMask(); C.brushStroke(hole, .6, .2, .6, .2, .08);
  assert.equal(C.sheetHolds(hole), true); assert.equal(whole(hole), true);
});

test('scissors: only ever remove paper, leave no gaps at any speed, stay within reach', () => {
  const m = C.sectorMask(), x0 = .2, y0 = .05, x1 = .95, y1 = .5;
  const n = C.brushStroke(m, x0, y0, x1, y1, r);          // one event spanning most of the wedge
  assert.equal(n, C.SECTOR_N - C.paperCount(m));
  assert.ok(n > 300);
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
  for (let j = 0; j < G; j++) for (let i = j; i < G; i++) {
    const cx = (i + .5) / G, cy = (j + .5) / G, t = Math.max(0, Math.min(1, ((cx - x0) * dx + (cy - y0) * dy) / l2)), d = Math.hypot(cx - x0 - dx * t, cy - y0 - dy * t);
    if (d < r - 1e-9) assert.equal(m[j * G + i], 0, `gap at ${i},${j}`);
    if (d > r + 1e-9) assert.equal(m[j * G + i], 1, `overcut at ${i},${j}`);
  }
  const before = Uint8Array.from(m), rng = C.mulberry32(9);
  for (let s = 0; s < 200; s++) { C.brushStroke(m, rng() * 1.4 - .2, rng() * 1.4 - .2, rng() * 1.4 - .2, rng() * 1.4 - .2, r); }
  for (let k = 0; k < C.CELLS; k++) { assert.ok(m[k] <= before[k], 'paper never comes back'); if ((k % G) < Math.floor(k / G)) assert.equal(m[k], 0); }
  assert.equal(C.brushStroke(C.sectorMask(), .2, .9, .3, .95, r), 0, 'cutting air (above the diagonal fold) removes nothing');
  assert.equal(C.brushStroke(C.sectorMask(), 1.3, .2, 1.4, .3, r), 0);
});

test('likeness: a perfect copy tops out; untouched, shredded and wrong patterns flop', () => {
  for (let seed = 1; seed <= 25; seed++) for (const p of C.dailyPieces(seed)) {
    assert.equal(C.likeness(p.mask, p.mask), 99.9);
    assert.equal(C.likeness(C.sectorMask(), p.mask), 0, 'untouched sheet');
    assert.equal(C.likeness(new Uint8Array(C.CELLS), p.mask), 0, 'nothing left');
    const t = C.cutTerritories(p.mask);
    assert.equal(t.areas.length, p.cuts.length, 'each cut of the sample is judged separately');
    // leaving out any one cut costs real points, whichever cut it is
    for (const c of p.cuts) { const s = C.likeness(C.rasterize(p.cuts.filter(q => q !== c)), p.mask); assert.ok(s < 88 && s > 5, `forgot the ${c.kind}: ${s}`); }
  }
  const [a, , b] = C.dailyPieces(77);
  assert.ok(C.likeness(b.mask, a.mask) < 80);
});

test('tiers follow the 92 / 80 / 60 / 35 boundaries', () => {
  assert.deepEqual([99.9, 92, 91.9, 80, 79.9, 60, 59.9, 35, 34.9, 0].map(C.tierFromScore), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('simulated players land in the intended bands', () => {
  const rng = C.mulberry32(7), pieces = [];
  for (let s = 0; s < 12; s++) pieces.push(...C.dailyPieces(20270101 + s));
  const run = o => pieces.map(p => C.likeness(player(p, rng, o), p.mask));
  const exact = run({}), precise = run({ off: .008, jit: .004, grow: .004 }), careful = run({ off: .022, jit: .008, grow: .012 });
  const shaky = run({ off: .045, jit: .015, grow: .025 }), wild = run({ off: .11, jit: .03, grow: .04, forget: .8 });
  const med = a => quant(a, .5);
  assert.ok(quant(exact, .1) >= 92, `tracing the true cuts with the real brush reaches the top tier (p10 ${quant(exact, .1)})`);
  assert.ok(med(precise) >= 90, `precise ${med(precise)}`);
  assert.ok(med(careful) >= 68 && med(careful) <= 90, `careful ${med(careful)}`);
  assert.ok(med(shaky) >= 25 && med(shaky) <= 68, `shaky ${med(shaky)}`);
  assert.ok(med(wild) < 35, `wild ${med(wild)}`);
  assert.ok(med(exact) > med(precise) && med(precise) > med(careful) && med(careful) > med(shaky) && med(shaky) > med(wild));
  for (const strokes of [2, 6, 12]) { const sc = pieces.map(() => 0).map((_, i) => C.likeness(scribble(rng, strokes), pieces[i].mask)); assert.ok(Math.max(...sc) < 35, `random scribble (${strokes} strokes) max ${Math.max(...sc)}`); }
});

test('drawing field: soft edge between paper and cut, continuous across the folds', () => {
  const m = C.sectorMask();
  assert.equal(C.blurCell(m, 40, 0), 1, 'fold edge is not an edge of the paper');
  assert.equal(C.blurCell(m, 40, 40), 1);
  assert.ok(C.blurCell(m, G - 1, 30) < 1 && C.blurCell(m, G - 1, 30) > .5, 'the rim is');
  C.brushStroke(m, .5, .2, .5, .2, .1);
  assert.equal(C.blurCell(m, 64, 25), 0);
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
  for (const l of langs) for (const k of ['colors', 'myNames', 'tiers', 'quips']) assert.equal(C.I18N[l][k].length, 5, `${l}.${k}`);
  assert.equal(C.I18N.en.title, 'SNIP & UNFOLD'); assert.equal(C.I18N['zh-Hans'].title, '一剪成花'); assert.equal(C.I18N['zh-Hant'].title, '一剪成花');
  assert.equal(C.I18N['zh-Hans'].rule, '看 3 秒，剪折好的纸，展开见真章'); assert.equal(C.I18N['zh-Hant'].rule, '看 3 秒，剪摺好的紙，展開見真章');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant'); assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans'); assert.equal(C.pickLang(null, ['de']), 'en');
});

test('exhibit names, streak and text helpers', () => {
  assert.deepEqual(C.pieceNames('zh-Hans', 'heart', 'scallop', 1), { official: '同心莲瓣', mine: '仿同心莲瓣' });
  assert.deepEqual(C.pieceNames('zh-Hant', 'disc', 'round', 2), { official: '連珠團花', mine: '疑似連珠團花' });
  assert.deepEqual(C.pieceNames('en', 'heart', 'star', 2), { official: 'Heart Star', mine: 'Possibly a Heart Star' });
  assert.equal(C.pieceNames('en', 'tri', 'zig', 4).mine, 'Unidentified scraps');
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261130, count: 2 }, 20261211), { last: 20261211, count: 1 });
  const m = s => s.length * 10, lines = C.wrapText(m, '蒙德里安看了想报警，奶奶看了想收走剪刀', 110);
  assert.ok(lines.length >= 2); lines.forEach(l => assert.ok(m(l) <= 120));
  assert.equal(lines.join(''), '蒙德里安看了想报警，奶奶看了想收走剪刀');
});
