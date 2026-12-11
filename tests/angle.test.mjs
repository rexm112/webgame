import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../angle/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'mod360', 'wrap180', 'clampSwing', 'bearingOf',
  'snapSwing', 'dragSwing', 'answerOf', 'missOf', 'fmtMiss', 'isLandmark', 'dailyRounds', 'layout', 'scoreFromMiss', 'ratingFromMiss',
  'rankFromAvg', 'RANKS', 'RATINGS', 'ROUNDS', 'SWING_MAX', 'fmt', 'wrapText', 'I18N', 'pickLang']);
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
// a finger moving around the pivot: bearings from `from` to `to` in small steps (degrees may exceed ±180; they are wrapped like atan2 does)
function drag(swing, base, from, to, step = 3) {
  const wrap = C.wrap180, n = Math.ceil(Math.abs(to - from) / step);
  let last = wrap(from); swing = C.snapSwing(swing, base, last);
  const seen = [swing];
  for (let i = 1; i <= n; i++) { const b = wrap(from + (to - from) * i / n); swing = C.dragSwing(swing, last, b); last = b; seen.push(swing); }
  return { swing, seen };
}

test('bearings: screen up is +90, wrap180 lands in (-180, 180]', () => {
  near(C.bearingOf(10, 0), 0); near(C.bearingOf(0, -10), 90); near(C.bearingOf(-10, 0), 180); near(C.bearingOf(0, 10), -90);
  assert.equal(C.wrap180(190), -170); assert.equal(C.wrap180(-190), 170); assert.equal(C.wrap180(180), 180); assert.equal(C.wrap180(-180), 180);
  assert.equal(C.wrap180(540), 180); assert.equal(C.wrap180(-725), -5);
  assert.equal(C.mod360(-10), 350); assert.equal(C.mod360(725), 5);
});

test('a continuous drag crosses the ±180° seam without a jump, in both directions', () => {
  const up = drag(0, 0, 0, 250);
  near(up.swing, 250, 1e-6);
  for (let i = 1; i < up.seen.length; i++) assert.ok(up.seen[i] - up.seen[i - 1] > 0 && up.seen[i] - up.seen[i - 1] < 4, 'monotone, small steps');
  const down = drag(0, 0, 0, -250);
  near(down.swing, -250, 1e-6);
  for (let i = 1; i < down.seen.length; i++) assert.ok(down.seen[i] - down.seen[i - 1] < 0 && down.seen[i] - down.seen[i - 1] > -4);
  // from a tilted baseline too: the swing is relative to the baseline
  near(drag(0, 245, 245, 245 + 200).swing, 200, 1e-6);
  near(drag(0, 245, 245, 245 - 130).swing, -130, 1e-6);
});

test('the swing stops just short of a full turn and unwinds at once', () => {
  const over = drag(0, 0, 0, 500);
  assert.equal(over.swing, C.SWING_MAX);
  for (let i = 1; i < over.seen.length; i++) assert.ok(over.seen[i] >= over.seen[i - 1], 'never jumps back while pushing past a full turn');
  near(C.dragSwing(over.swing, 140, 130), C.SWING_MAX - 10, 1e-9);
  assert.equal(drag(0, 0, 0, -800).swing, -C.SWING_MAX);
  assert.equal(C.clampSwing(1000), C.SWING_MAX); assert.equal(C.clampSwing(-1000), -C.SWING_MAX);
});

test('a fresh touch brings the hand under the finger by the nearest route', () => {
  near(C.snapSwing(200, 0, -150), 210);          // already past 180: stay on that side
  near(C.snapSwing(-200, 0, 150), -210);
  near(C.snapSwing(0, 0, 170), 170); near(C.snapSwing(0, 0, -170), -170);
  near(C.snapSwing(30, 245, C.wrap180(245 + 50)), 50);
  near(C.snapSwing(350, 0, 20), C.SWING_MAX);     // would be 380: clamped
});

test('the reading is taken in the round\'s direction, whichever way the hand got there', () => {
  const ccw = { dir: 1 }, cw = { dir: -1 };
  near(C.answerOf(ccw, 137), 137); near(C.answerOf(ccw, 250), 250);
  near(C.answerOf(ccw, -60), 300);                 // went the short way round for a reflex angle
  near(C.answerOf(cw, -40), 40); near(C.answerOf(cw, 40), 320); near(C.answerOf(cw, -250), 250);
  assert.equal(C.answerOf(ccw, 0), 0); assert.equal(C.answerOf(cw, 0), 0);
  for (const s of [-359.9, -200, -1, 0.3, 123.4, 359.9]) { const a = C.answerOf(cw, s); assert.ok(a >= 0 && a < 360); }
});

test('signed miss wraps correctly and is kept to a tenth of a degree', () => {
  assert.equal(C.missOf(141.23, 137), 4.2); assert.equal(C.missOf(130, 137), -7);
  assert.equal(C.missOf(10, 300), 70);             // went on past the full turn
  assert.equal(C.missOf(355, 6), -11);             // started the wrong way on a tiny angle
  assert.equal(C.missOf(137.04, 137), 0); assert.ok(Object.is(C.missOf(136.96, 137), 0), 'no negative zero');
  assert.equal(C.fmtMiss(4.2), '+4.2°'); assert.equal(C.fmtMiss(-7), '−7.0°'); assert.equal(C.fmtMiss(0), '±0.0°');
});

test('daily rounds: same for everyone, designed order, never an easy angle', () => {
  assert.deepEqual(C.dailyRounds(20261211), C.dailyRounds(20261211));
  assert.notDeepEqual(C.dailyRounds(20261211).map(r => r.target), C.dailyRounds(20261212).map(r => r.target));
  const last = new Set();
  for (let seed = 1; seed <= 3000; seed++) {
    const r = C.dailyRounds(seed);
    assert.equal(r.length, C.ROUNDS);
    assert.deepEqual(r.slice(0, 4).map(x => x.kind), ['acute', 'obtuse', 'reflex', 'tilted']);
    for (const x of r) {
      assert.ok(Number.isInteger(x.target) && Number.isInteger(x.base), 'whole degrees');
      assert.ok(!C.isLandmark(x.target), `target ${x.target} is too easy`);
      assert.ok(x.dir === 1 || x.dir === -1);
    }
    assert.ok(r[0].target >= 20 && r[0].target < 90 && r[0].base === 0 && r[0].dir === 1);
    assert.ok(r[1].target > 90 && r[1].target < 180 && r[1].base === 0);
    assert.ok(r[2].target >= 190 && r[2].target <= 340);
    assert.ok(!C.isLandmark(r[3].base) && r[3].base % 90 >= 20 && r[3].base % 90 <= 70, `baseline ${r[3].base} should look tilted`);
    const f = r[4];
    if (f.kind === 'clockwise') { assert.equal(f.dir, -1); assert.ok(f.base === 0 || f.base === 180); assert.ok(f.target >= 35 && f.target <= 160); }
    else { assert.equal(f.kind, 'tiny'); assert.ok(f.target >= 4 && f.target <= 11); assert.equal(f.len, 1, 'tiny angles get the long hand'); }
    last.add(f.kind + f.dir);
  }
  assert.deepEqual([...last].sort(), ['clockwise-1', 'tiny-1', 'tiny1']);
  for (const a of [0, 3, 12, 15, 30, 43, 45, 48, 90, 92, 118, 135, 177, 180, 270, 357, 360]) assert.ok(C.isLandmark(a), a + ' is a landmark');
  for (const a of [4, 11, 19, 34, 52, 71, 86, 94, 139, 191, 263]) assert.ok(!C.isLandmark(a), a + ' is fair game');
});

test('scoring curve, round ratings and rank boundaries', () => {
  assert.equal(C.scoreFromMiss(0), 100);
  assert.equal(C.scoreFromMiss(3), C.scoreFromMiss(-3));
  assert.ok(C.scoreFromMiss(2) > 85 && C.scoreFromMiss(5) > 65 && C.scoreFromMiss(5) < 75 && C.scoreFromMiss(20) < 30);
  let prev = 101; for (let m = 0; m <= 180; m += 0.5) { const s = C.scoreFromMiss(m); assert.ok(s <= prev && s >= 0); prev = s; }
  assert.deepEqual([0, 1, -1, 1.1, 3, -3.1, 8, 8.1, -90].map(C.ratingFromMiss), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([0, 1.2, 1.21, 2.5, 2.51, 5, 5.01, 10, 10.01, 90].map(C.rankFromAvg), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
});

test('simulated players land in the intended bands', () => {
  const rng = C.mulberry32(9), gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rng(); return (u - 3) / Math.sqrt(.5); };
  // people are best on acute angles and tiny ones, worst on reflex angles
  const SD = { acute: 2.4, obtuse: 3, reflex: 4.6, tilted: 3.6, clockwise: 3.6, tiny: 1.6 };
  const play = k => {
    const avgs = [], ranks = [0, 0, 0, 0, 0];
    for (let n = 0; n < 2000; n++) {
      let a = 0; for (const s of C.dailyRounds(n * 7 + 1)) a += Math.abs(C.missOf(s.target + gauss() * SD[s.kind] * k, s.target));
      avgs.push(a / 5); ranks[C.rankFromAvg(a / 5)]++;
    }
    avgs.sort((x, y) => x - y); return { med: avgs[1000], ranks: ranks.map(v => v / 2000) };
  };
  const perfect = play(0), careful = play(1), casual = play(3), wild = play(9);
  assert.equal(perfect.ranks[0], 1, 'a perfect eye is SSS');
  assert.ok(careful.med >= 2 && careful.med <= 4, 'careful ' + careful.med);
  assert.ok(careful.ranks[1] + careful.ranks[2] > 0.85, 'careful players are S or A');
  assert.ok(casual.med >= 6 && casual.med <= 12, 'casual ' + casual.med);
  assert.ok(casual.ranks[3] > 0.5, 'casual players are mostly B');
  assert.ok(wild.ranks[4] > 0.9, 'guessing is C');
});

test('the instrument fits the screen on every phone shape', () => {
  for (const [W, H] of [[320, 568], [360, 640], [375, 667], [390, 780], [390, 844], [430, 932], [480, 900], [480, 520]]) {
    const L = C.layout(W, H);
    assert.ok(L.px - L.R * 1.16 >= 0 && L.px + L.R * 1.16 <= W, `labels fit across ${W}x${H}`);
    assert.ok(L.py - L.R * 1.16 > H * 0.27, `clear of the target numerals on ${W}x${H}`);
    assert.ok(L.py + L.R * 1.16 < H - 84, `clear of the lock button on ${W}x${H}`);
    assert.ok(L.R >= 110, 'big enough to judge: ' + L.R);
  }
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
  assert.equal(C.I18N.en.title, 'HUMAN PROTRACTOR'); assert.equal(C.I18N['zh-Hans'].title, '人类量角器'); assert.equal(C.I18N['zh-Hant'].title, '人類量角器');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant'); assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['fr']), 'en'); assert.equal(C.pickLang('zh-Hant', ['en']), 'zh-Hant');
});

test('streak and text helpers', () => {
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261201, count: 9 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.fmt('#{d} ±{e}°', { d: 7, e: '3.4' }), '#7 ±3.4°');
  const m = s => s.length * 10;
  for (const txt of [C.I18N['zh-Hans'].taunt, C.I18N.en.taunt]) {
    const lines = C.wrapText(m, txt, 200);
    assert.ok(lines.length > 1); assert.equal(lines.join('').replace(/\s/g, ''), txt.replace(/\s/g, ''));
  }
});
