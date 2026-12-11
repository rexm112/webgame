import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const C = loadCore('../pitch/index.html', ['mulberry32', 'dateSeed', 'nextStreak', 'hashSeed', 'ROUNDS', 'SPAN_OCT', 'STRIP_PAD', 'STRIP_Y',
  'ROUND_DEFS', 'MEL_PAUSE', 'MEL_STEP', 'MEL_NOTES', 'midiToFreq', 'freqToMidi', 'posToFreq', 'freqToPos', 'cents', 'noteName', 'fmtCents',
  'formatNote', 'distractorMelody', 'dailyRounds', 'scoreFromCents', 'ratingFromCents', 'rankFromAvg', 'RANKS', 'RATINGS', 'fmt', 'wrapText',
  'I18N', 'pickLang']);
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const pc = m => ((Math.round(m) % 12) + 12) % 12;

test('cents and note names: A4 = 440, an octave = 1200 cents', () => {
  assert.ok(near(C.midiToFreq(69), 440));
  assert.ok(near(C.freqToMidi(880), 81));
  assert.ok(near(C.cents(880, 440), 1200));
  assert.ok(near(C.cents(220, 440), -1200));
  assert.ok(near(C.cents(440 * Math.pow(2, 1 / 12), 440), 100, 1e-9));
  assert.equal(C.cents(440, 440), 0);
  assert.deepEqual([C.noteName(440).name, C.noteName(261.6256).name, C.noteName(466.164).name, C.noteName(27.5).name, C.noteName(4186.01).name],
    ['A4', 'C4', 'A♯4', 'A0', 'C8']);
  assert.ok(Math.abs(C.noteName(440 * Math.pow(2, 38 / 1200)).dev - 38) < 1e-6);
  assert.equal(C.noteName(440 * Math.pow(2, 62 / 1200)).name, 'A♯4', 'past the half-way point it is named from the next key');
  assert.equal(C.formatNote(440), 'A4');
  assert.equal(C.formatNote(440 * Math.pow(2, 38 / 1200)), 'A4 +38¢');
  assert.equal(C.formatNote(440 * Math.pow(2, -21 / 1200)), 'A4 −21¢');
  assert.deepEqual([38.4, -12.5, 0.3, -0.4, 1199.6].map(C.fmtCents), ['+38', '−13', '±0', '±0', '+1200']);
});

test('strip mapping: log scale, ±1 octave, monotone and exactly invertible for every round offset', () => {
  for (let seed = 20261201; seed < 20261261; seed++) for (const d of C.dailyRounds(seed)) {
    assert.ok(near(C.posToFreq(d.center, 0.5), d.center, 1e-9));
    assert.ok(near(C.posToFreq(d.center, 1) / C.posToFreq(d.center, 0), 4, 1e-9), 'two octaves end to end');
    let prev = 0;
    for (let i = 0; i <= 200; i++) {
      const p = i / 200, f = C.posToFreq(d.center, p);
      assert.ok(f > prev, 'monotone'); prev = f;
      assert.ok(near(C.freqToPos(d.center, f), p, 1e-12), 'inverse');
    }
    // equal steps on the strip are equal steps in cents
    assert.ok(near(C.cents(C.posToFreq(d.center, 0.31), C.posToFreq(d.center, 0.30)), 24, 1e-6));
    assert.ok(near(C.cents(C.posToFreq(d.center, 0.91), C.posToFreq(d.center, 0.90)), 24, 1e-6));
  }
});

test('daily rounds: same for everyone, harder by design, target always reachable, position never a cue', () => {
  const a = C.dailyRounds(20261211), b = C.dailyRounds(20261211), c = C.dailyRounds(20261212);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.map(r => r.target), c.map(r => r.target));
  assert.equal(a.length, C.ROUNDS);
  const pT = [], starts = [];
  let detunedDays = 0, gridDays = 0;
  for (let seed = 20260101; seed < 20260501; seed++) {
    const rs = C.dailyRounds(seed);
    let det = 0;
    rs.forEach((r, i) => {
      const def = C.ROUND_DEFS[i];
      assert.equal(r.level, i); assert.equal(r.dur, def.dur); assert.equal(r.gap, def.gap);
      assert.ok(r.midi >= def.lo - 0.5 && r.midi <= def.hi + 0.5, `round ${i} register`);
      assert.ok(near(r.target, C.midiToFreq(r.midi)));
      const p = C.freqToPos(r.center, r.target);
      assert.ok(p >= 0.19 && p <= 0.81, `target sits inside the strip with room either side (${p})`);
      assert.ok(r.start >= 0.06 && r.start <= 0.94);
      assert.ok(Math.abs(r.start - p) >= 0.2, 'the knob never starts on the answer');
      assert.equal(!!r.distract, i === 3);
      const dev = Math.abs(C.noteName(r.target).dev);
      assert.ok(dev < 1e-6 || (dev >= 14.999 && dev <= 45.001), `on a key or clearly between keys (${dev})`);
      if (dev > 1) det++;
      pT.push(p); starts.push(r.start);
    });
    assert.ok(det >= 2 && det <= 3, 'a mix of on-key and between-key notes every day');
    if (det === 3) detunedDays++; else gridDays++;
  }
  assert.ok(detunedDays > 20 && gridDays > 20);
  // the answer's place on the strip is spread out, not parked at one spot
  const lo = pT.filter(p => p < 0.4).length, hi = pT.filter(p => p > 0.6).length;
  assert.ok(lo > pT.length * 0.2 && hi > pT.length * 0.2);
  assert.ok(C.ROUND_DEFS[1].hi <= C.ROUND_DEFS[0].lo, 'round 2 is the low register');
  assert.equal(C.ROUND_DEFS[2].gap, 4000);
  assert.equal(C.ROUND_DEFS[4].dur, 500);
  assert.ok(C.ROUND_DEFS[3].gap >= C.MEL_PAUSE + C.MEL_STEP * C.MEL_NOTES, 'the tune fits inside its gap');
});

test('the distractor tune never contains the target pitch class', () => {
  const rng = C.mulberry32(77);
  for (let i = 0; i < 4000; i++) {
    const midi = 50 + rng() * 30, mel = C.distractorMelody(rng, i % 3 ? midi : Math.round(midi));
    const m = i % 3 ? midi : Math.round(midi);
    assert.equal(mel.length, C.MEL_NOTES);
    for (let k = 0; k < mel.length; k++) {
      assert.ok(Number.isInteger(mel[k]));
      assert.notEqual(pc(mel[k]), pc(Math.floor(m)));
      assert.notEqual(pc(mel[k]), pc(Math.ceil(m)));
      assert.ok(Math.abs(mel[k] - m) <= 8);
      if (k) assert.notEqual(mel[k], mel[k - 1], 'no repeated note');
    }
  }
  for (let seed = 20261201; seed < 20261301; seed++) {
    const r = C.dailyRounds(seed)[3];
    for (const m of r.distract) assert.ok(Math.abs(C.cents(C.midiToFreq(m), r.target)) % 1200 > 50 && Math.abs(C.cents(C.midiToFreq(m), r.target)) % 1200 < 1150);
  }
});

test('scoring curve, ratings and rank boundaries', () => {
  assert.equal(C.scoreFromCents(0), 100);
  assert.equal(C.scoreFromCents(70), 36.8);
  assert.equal(C.scoreFromCents(-70), 36.8);
  assert.ok(C.scoreFromCents(10) > 85 && C.scoreFromCents(1200) < 0.1);
  for (let c = 0; c < 400; c += 3) assert.ok(C.scoreFromCents(c + 3) <= C.scoreFromCents(c));
  assert.deepEqual([0, 10, -10, 10.1, 30, 30.1, -80, 80.1, 600].map(C.ratingFromCents), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
  assert.deepEqual([0, 10, 10.1, 25, 25.1, 50, 50.1, 100, 100.1].map(C.rankFromAvg), [0, 0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(C.RANKS.length, 5); assert.equal(C.RATINGS.length, 4);
});

test('simulated listeners land in the intended bands', () => {
  const rng = C.mulberry32(9), gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rng(); return (s - 3) * Math.SQRT2; };
  // a listener = pitch-memory noise (cents) + finger noise on a ~334 px strip (7 cents per px)
  const run = sigma => { let sum = 0; for (let i = 0; i < 5; i++) sum += Math.abs(gauss() * sigma + gauss() * 4); return sum / 5; };
  const band = sigma => { const a = []; for (let i = 0; i < 600; i++) a.push(C.rankFromAvg(run(sigma))); return a; };
  const share = (a, ok) => a.filter(ok).length / a.length;
  assert.ok(share(band(0), r => r === 0) > 0.95, 'a perfect ear with a human finger is still the top rank');
  assert.ok(share(band(10), r => r <= 1) > 0.9, 'musician: SSS or S');
  assert.ok(median(band(10)) <= 1);
  assert.ok(share(band(55), r => r === 2 || r === 3) > 0.8, 'casual: A or B');
  assert.ok(share(band(220), r => r === 4) > 0.9, 'tone-deaf: C');
  // sliding at random: the answer is uniform over the strip, the target somewhere in its middle 60 %
  const blind = []; for (let i = 0; i < 600; i++) { let sum = 0; for (let k = 0; k < 5; k++) sum += Math.abs((rng() - (0.2 + rng() * 0.6)) * 2400); blind.push(C.rankFromAvg(sum / 5)); }
  assert.ok(share(blind, r => r === 4) > 0.99, 'random sliding: C');
});

test('three languages carry the same keys and placeholders; streak; helpers', () => {
  const langs = Object.keys(C.I18N);
  assert.deepEqual(langs, ['en', 'zh-Hans', 'zh-Hant']);
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join();
  const walk = (a, b, path) => {
    if (typeof a === 'string') { assert.equal(typeof b, 'string', path); assert.ok(b.length > 0, path); assert.equal(ph(b), ph(a), path + ' placeholders'); return; }
    assert.deepEqual(Object.keys(b), Object.keys(a), path);
    for (const k of Object.keys(a)) walk(a[k], b[k], path + '.' + k);
  };
  for (const l of langs) { walk(C.I18N.en, C.I18N[l], l); assert.equal(C.I18N[l].ranks.length, 5); C.I18N[l].ranks.forEach(r => assert.equal(r.length, 2)); }
  assert.equal(C.I18N.en.title, 'HUMAN TUNER'); assert.equal(C.I18N['zh-Hans'].title, '人类调音器'); assert.equal(C.I18N['zh-Hant'].title, '人類調音器');
  assert.equal(C.pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(C.pickLang(null, ['zh-CN', 'en']), 'zh-Hans');
  assert.equal(C.pickLang(null, ['ja', 'en-GB']), 'en');
  assert.equal(C.pickLang('zh-Hans', ['en']), 'zh-Hans');
  assert.deepEqual(C.nextStreak({ last: 20261210, count: 2 }, 20261211), { last: 20261211, count: 3 });
  assert.deepEqual(C.nextStreak({ last: 20261130, count: 9 }, 20261211), { last: 20261211, count: 1 });
  assert.equal(C.dateSeed(new Date(2026, 11, 11)), 20261211);
  assert.equal(C.fmt('{a} and {b}', { a: 1 }), '1 and {b}');
  const m = s => s.length * 10, txt = '今天所有人同一组音，不服来找，比我准算你赢';
  const lines = C.wrapText(m, txt, 120); assert.ok(lines.length > 1); assert.equal(lines.join(''), txt);
});
