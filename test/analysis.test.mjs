// Run: node --test test/analysis.test.mjs   (no dependencies)
// Set MOUSECAL_SAMPLE_CSV to a capture CSV (t seconds, dx, dy, device) to also check real data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as A from '../analysis.js';
import { SETTINGS_TEMPLATE } from '../settings-template.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- helpers
function rng(seed) { // mulberry32
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }

/*
 * Back-and-forth swipes along a direction `theta` degrees above horizontal (screen y down,
 * so dy = -sin). Per-stroke angle noise `angSd`, per-sample jitter `jit` counts (it also
 * dithers the integer rounding), bell-shaped velocity. gapMs = pause between strokes
 * (0 = continuous reversal). stepMs = event interval. Samples are {t (ms), dx, dy}.
 */
function synth({ theta, n = 80, len = 2000, angSd = 1, jit = 2, stepMs = 1, strokeMs = 160, gapMs = 0, seed = 1, rightBias = 0 }) {
  const r = rng(seed), out = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const right = i % 2 === 0;
    const a = (theta + (right ? rightBias : -rightBias) + gauss(r) * angSd) * Math.PI / 180;
    const L = len * (0.8 + 0.4 * r());
    const k = Math.max(2, Math.round(strokeMs / stepMs));
    let prev = 0;
    for (let j = 1; j <= k; j++) {
      const u = j / k, cum = (1 - Math.cos(Math.PI * u)) / 2;
      const d = (cum - prev) * L; prev = cum;
      const sgn = right ? 1 : -1;
      t += stepMs;
      out.push({ t, dx: sgn * d * Math.cos(a) + gauss(r) * jit, dy: -sgn * d * Math.sin(a) + gauss(r) * jit });
    }
    t += gapMs;
  }
  return out.map((s) => ({ t: s.t, dx: Math.round(s.dx), dy: Math.round(s.dy) })); // device reports integers
}

function frames(s, dt) { // aggregate to display-frame sized events
  const out = []; let cur = null;
  for (const x of s) {
    const k = Math.floor(x.t / dt);
    if (!cur || cur.k !== k) { if (cur) out.push({ t: cur.t, dx: cur.dx, dy: cur.dy }); cur = { k, t: x.t, dx: 0, dy: 0 }; }
    cur.dx += x.dx; cur.dy += x.dy; cur.t = x.t;
  }
  if (cur) out.push({ t: cur.t, dx: cur.dx, dy: cur.dy });
  return out;
}

// ------------------------------------------------------------------ units
test('fold / vecAngle follow the documented convention', () => {
  assert.equal(A.fold(100), -80);
  assert.equal(A.fold(-90), 90);
  assert.equal(A.fold(90), 90);
  assert.ok(Math.abs(A.fold(-175) - 5) < 1e-9);
  assert.ok(Math.abs(A.vecAngle(100, -10) - 5.7106) < 1e-3); // right swipe drifting UP is positive
  assert.ok(Math.abs(A.vecAngle(-100, 10) - 5.7106) < 1e-3); // left swipe folds to the same sign
  assert.ok(A.vecAngle(100, 10) < 0);
});

test('median, weighted median, quantile, pca', () => {
  assert.equal(A.median([3, 1, 2]), 2);
  assert.equal(A.median([4, 1, 2, 3]), 2.5);
  assert.equal(A.weightedMedianOf([1, 2, 3], [1, 1, 10]), 3);
  assert.equal(A.quantile([1, 2, 3, 4, 5], 0.25), 2);
  const t = 7 * Math.PI / 180, v = [];
  for (let i = -5; i <= 5; i++) v.push([i * 10 * Math.cos(t), -i * 10 * Math.sin(t)]);
  assert.ok(Math.abs(A.pcaAngle(v) - 7) < 1e-9);
  assert.equal(A.pcaAngle([]), null);
});

test('confidence labels', () => {
  assert.equal(A.confidenceLabel(0.3, 14), 'insufficient');
  assert.equal(A.confidenceLabel(0.3, 15), 'high');
  assert.equal(A.confidenceLabel(0.59, 40), 'high');
  assert.equal(A.confidenceLabel(0.6, 40), 'medium');
  assert.equal(A.confidenceLabel(1.19, 40), 'medium');
  assert.equal(A.confidenceLabel(1.2, 40), 'low');
});

test('verdict thresholds: software |theta| <= 1, physical |theta| <= 2', () => {
  assert.equal(A.verdict(1, 'software'), 'pass');
  assert.equal(A.verdict(-1, 'software'), 'pass');
  assert.equal(A.verdict(1.01, 'software'), 'fail');
  assert.equal(A.verdict(2, 'physical'), 'pass');
  assert.equal(A.verdict(-2.01, 'physical'), 'fail');
  assert.equal(A.verdict(1.5, 'physical'), 'pass');
  assert.equal(A.verdict(NaN, 'physical'), 'fail');
  assert.throws(() => A.verdict(0, 'other'));
});

test('rawAccelSettings changes only "Degrees of rotation", rounded to 0.1', () => {
  const out = A.rawAccelSettings(SETTINGS_TEMPLATE, 8.24);
  assert.ok(/"Degrees of rotation": 8\.2,/.test(out));
  const a = SETTINGS_TEMPLATE.split('\n'), b = out.split('\n');
  assert.equal(a.length, b.length);
  assert.equal(a.filter((l, i) => l !== b[i]).length, 1);
  assert.equal(JSON.parse(A.rawAccelSettings(SETTINGS_TEMPLATE, -3.06)).profiles[0]['Degrees of rotation'], -3.1);
  assert.equal(JSON.parse(A.rawAccelSettings(SETTINGS_TEMPLATE, -0.04)).profiles[0]['Degrees of rotation'], 0);
  assert.doesNotThrow(() => JSON.parse(out));
  assert.throws(() => A.rawAccelSettings('{"a":1}', 1));
});

// -------------------------------------------------------------- synthetic
for (const theta of [5, -3, 0]) {
  test(`synthetic ${theta >= 0 ? '+' : ''}${theta} deg recovered within 0.3 deg`, () => {
    for (const seed of [1, 2, 3]) {
      const res = A.analyze(synth({ theta, seed }));
      assert.ok(res.n >= 70, `kept ${res.n} strokes`);
      assert.ok(Math.abs(res.median - theta) < 0.3, `seed ${seed}: median ${res.median}`);
      assert.ok(Math.abs(res.weightedMedian - theta) < 0.4, `seed ${seed}: weightedMedian ${res.weightedMedian}`);
      assert.ok(Math.abs(res.seNaive - 1.2533 * res.std / Math.sqrt(res.n)) < 1e-12);
      assert.ok(res.se >= res.seNaive);
      assert.ok(res.se < 0.6);
      assert.equal(res.confidence, 'high');
      assert.ok(Math.abs(res.pca - theta) < 0.6, `pca ${res.pca}`);
      assert.ok(res.iqr > 0);
    }
  });
}

test('segmentStrokes returns stroke objects', () => {
  const st = A.segmentStrokes(synth({ theta: 5, n: 20 }));
  assert.ok(Array.isArray(st) && st.length >= 18);
  for (const s of st) {
    for (const k of ['t0', 't1', 'dx', 'dy', 'len', 'angle']) assert.equal(typeof s[k], 'number');
    assert.ok(s.dir === 'left' || s.dir === 'right');
    assert.equal(s.dir, s.dx > 0 ? 'right' : 'left');
    assert.ok(s.len >= 150);
  }
  assert.ok(st.some((s) => s.dir === 'left') && st.some((s) => s.dir === 'right'));
});

test('browser-like conditions: 60/144 Hz events, small DPI, pauses between strokes', () => {
  for (const [step, theta] of [[16.67, 5], [6.94, -3], [16.67, 0]]) {
    const raw = synth({ theta, seed: 7, len: 500, stepMs: 1, gapMs: 0, angSd: 1, jit: 0.5 });
    const res = A.analyze(frames(raw, step));
    assert.ok(res.n >= 60, `${step}ms: kept ${res.n}`);
    assert.ok(Math.abs(res.median - theta) < 0.4, `${step}ms: median ${res.median}`);
  }
  // pauses between strokes; averaged over seeds (single-seed noise alone is ~0.2-0.4 deg here)
  let err = 0;
  for (const seed of [9, 10, 11, 12, 13]) {
    const p = A.analyze(synth({ theta: 4, seed, gapMs: 150, len: 800, jit: 0.5 }));
    assert.ok(p.n >= 70, `paused: kept ${p.n}`);
    err += p.median - 4;
  }
  assert.ok(Math.abs(err / 5) < 0.3, `paused: mean error ${err / 5}`);
});

test('adaptive minimum stroke length discards short junk but keeps real strokes', () => {
  const good = synth({ theta: 5, seed: 4, n: 40 });
  const junk = [];
  let t = good[good.length - 1].t + 500;
  for (let i = 0; i < 20; i++) { junk.push({ t, dx: 0, dy: 60 }, { t: t + 5, dx: 0, dy: -20 }); t += 300; }
  const res = A.analyze(good.concat(junk));
  assert.equal(res.n, 40);
  assert.ok(Math.abs(res.median - 5) < 0.4);
  assert.ok(res.minLen >= 150);
});

test('warnings: wrist-arc, inconsistent, few-strokes', () => {
  const arc = A.analyze(synth({ theta: 5, seed: 5, rightBias: 2.5 })); // right 7.5, left 2.5
  assert.ok(arc.warnings.includes('wrist-arc'), `diff ${arc.rightMedian - arc.leftMedian}`);
  const flat = A.analyze(synth({ theta: 5, seed: 5 }));
  assert.ok(!flat.warnings.includes('wrist-arc') && !flat.warnings.includes('few-strokes'));
  const messy = A.analyze(synth({ theta: 5, seed: 5, angSd: 8 }));
  assert.ok(messy.std > 4 && messy.warnings.includes('inconsistent'), `std ${messy.std}`);
  const few = A.analyze(synth({ theta: 5, n: 8 }));
  assert.equal(few.confidence, 'insufficient');
  assert.ok(few.warnings.includes('few-strokes'));
  const none = A.analyze([]);
  assert.equal(none.n, 0);
  assert.equal(none.confidence, 'insufficient');
});

test('histogram counts add up and cover the median', () => {
  const res = A.analyze(synth({ theta: 5, seed: 6 }));
  const h = res.hist;
  assert.equal(h.counts.reduce((a, b) => a + b, 0), res.n);
  assert.ok(h.lo <= res.median && h.lo + h.counts.length * h.binDeg >= res.median);
});

test('samples may also be [t, dx, dy] arrays and unsorted', () => {
  const objs = synth({ theta: 5, seed: 2 });
  const arrs = objs.map((s) => [s.t, s.dx, s.dy]).reverse();
  assert.equal(A.analyze(arrs).median, A.analyze(objs).median);
});

// ------------------------------------------------------------- real data
const csv = process.env.MOUSECAL_SAMPLE_CSV || path.join(here, '..', '..', 'logs', 'capture_20261014_200432.csv');
function loadCsv() {
  const rows = readFileSync(csv, 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
  const c = new Map(); rows.forEach((r) => c.set(r[3], (c.get(r[3]) || 0) + 1));
  const dev = [...c.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return rows.filter((r) => r[3] === dev).map((r) => ({ t: +r[0] * 1000, dx: +r[1], dy: +r[2] })).sort((a, b) => a.t - b.t);
}

test('real capture: median within 0.3 deg of +8.22', { skip: !existsSync(csv) && 'no sample CSV' }, () => {
  const s = loadCsv();
  const res = A.analyze(s);
  assert.ok(Math.abs(res.median - 8.22) < 0.3, `median ${res.median}`);
  assert.equal(res.n, 132);
  for (const dt of [6.94, 16.67]) { // still right when events are aggregated to display-frame rate
    const r = A.analyze(frames(s, dt));
    assert.ok(Math.abs(r.median - 8.22) < 0.4, `${dt}ms: ${r.median}`);
  }
});

test('trimTail drops samples within 300 ms of the end (and anything after it), keeps the input shape', () => {
  const s = [{ t: 0, dx: 1, dy: 0 }, { t: 699, dx: 2, dy: 0 }, { t: 700, dx: 3, dy: 0 }, { t: 701, dx: 4, dy: 0 }, { t: 1000, dx: 5, dy: 0 }, { t: 1200, dx: 6, dy: 0 }];
  assert.deepEqual(A.trimTail(s, 1000).map((x) => x.dx), [1, 2, 3]);   // t <= 700 stays
  assert.deepEqual(A.trimTail(s, 1000, 0).map((x) => x.dx), [1, 2, 3, 4, 5]);
  assert.deepEqual(A.trimTail(s, 1000, 1000).map((x) => x.dx), [1]);
  assert.deepEqual(A.trimTail([[0, 1, 1], [900, 2, 2]], 1000), [[0, 1, 1]]);
  assert.deepEqual(A.trimTail([], 1000), []);
  assert.deepEqual(A.trimTail(null, 1000), []);
  assert.equal(s.length, 6); // input untouched
});

test('dropLast removes exactly the final stroke, even when it is too short to count', () => {
  const s = synth({ theta: 5, n: 20, len: 2000, angSd: 0.5, gapMs: 0, seed: 11 });
  const full = A.analyze(s);
  const dropped = A.analyze(s, { dropLast: true });
  assert.equal(dropped.n, full.n - 1);
  assert.deepEqual(dropped.strokes, full.strokes.slice(0, -1));
  // a tiny unfinished twitch at the very end is the stroke that gets dropped, not a real one
  const t1 = s[s.length - 1].t;
  const twitch = s.concat([1, 2, 3, 4, 5, 6].map((i) => ({ t: t1 + i, dx: 40, dy: 0 })));
  assert.equal(A.analyze(twitch, { dropLast: true }).n, A.analyze(twitch).n);
});

test('analyzeTimed = trimTail + dropLast: the stop-key swing at the end cannot skew the result', () => {
  const good = synth({ theta: 6, n: 30, len: 2000, angSd: 0.8, gapMs: 0, seed: 5 });
  const end = good[good.length - 1].t;
  // the hand swings wildly in the last 250 ms (reaching for the stop key)
  const junk = [];
  for (let i = 1; i <= 25; i++) junk.push({ t: end + i * 10, dx: 400, dy: 300 });
  const all = good.concat(junk), endT = end + 260;
  const timed = A.analyzeTimed(all, endT);
  assert.ok(Math.abs(timed.median - 6) < 1, 'timed median ' + timed.median);
  assert.ok(timed.n >= 25 && timed.n <= 30, 'n ' + timed.n);
  // the unfinished stroke is gone: one fewer than a plain analysis of the trimmed data
  assert.equal(timed.n, A.analyze(A.trimTail(all, endT)).n - 1);
  // options pass through
  assert.equal(A.analyzeTimed(good, end + 300, { minStrokes: 1000 }).confidence, 'insufficient');
});

test('isShaky: se > 1, std > 5, n < 20 or right/left gap > 4 deg flags the result; a steady one does not', () => {
  const ok = { median: 8, n: 30, se: 0.8, std: 3, rightMedian: 8.5, leftMedian: 7.5 };
  assert.equal(A.isShaky(ok), false);
  assert.equal(A.isShaky({ ...ok, se: 1.0 }), false);   // boundaries are inclusive of "fine"
  assert.equal(A.isShaky({ ...ok, se: 1.01 }), true);
  assert.equal(A.isShaky({ ...ok, std: 5 }), false);
  assert.equal(A.isShaky({ ...ok, std: 5.01 }), true);
  assert.equal(A.isShaky({ ...ok, n: 20 }), false);
  assert.equal(A.isShaky({ ...ok, n: 19 }), true);
  assert.equal(A.isShaky({ ...ok, rightMedian: 10, leftMedian: 6 }), false);
  assert.equal(A.isShaky({ ...ok, rightMedian: 10.1, leftMedian: 6 }), true);
  assert.equal(A.isShaky({ ...ok, rightMedian: 5, leftMedian: 10 }), true);
  assert.equal(A.isShaky({ ...ok, rightMedian: null, leftMedian: null }), false);   // one-sided: nothing to compare
  assert.equal(A.isShaky({ ...ok, se: NaN }), true);
  assert.equal(A.isShaky(null), false);
  assert.equal(A.isShaky({ median: null, n: 0, se: 0, std: 0 }), false);            // nothing measured: no note
});

test('capture export: CSV header t,dx,dy,device,run; seconds relative to the first sample; integer dx/dy; run defaults to 1', () => {
  const s = [{ t: 1000.5, dx: 3, dy: -1 }, { t: 1008.5, dx: -2.4, dy: 0, run: 2 }, { t: 2500.5, dx: 1, dy: 7, run: 3 }];
  const lines = A.capturesToCsv(s, true).trimEnd().split('\n');
  assert.equal(lines[0], 't,dx,dy,device,run');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], '0.000000,3,-1,browser-unadjusted,1');
  assert.equal(lines[2], '0.008000,-2,0,browser-unadjusted,2');
  assert.equal(lines[3], '1.500000,1,7,browser-unadjusted,3');
  assert.ok(A.capturesToCsv(s, false).includes(',browser-adjusted,1'));
  assert.ok(A.capturesToCsv(s, null).includes(',browser-adjusted,1'));
  assert.equal(A.capturesToCsv([], true), 't,dx,dy,device,run\n');
  assert.equal(A.captureSeconds(s), 1.5);
  assert.equal(A.captureSeconds([]), 0);
  assert.equal(A.captureFilename(new Date(2026, 9, 5, 7, 8, 9)), 'mousecal-capture-20261005-070809.csv');
});

// ------------------------------------------------ honest SE & multi-round
function strokeAt(i, angle, len = 1000) {
  const t0 = i * 1000 / 7, t1 = t0 + 100;
  const dir = i % 2 === 0 ? 'right' : 'left';
  const sgn = dir === 'right' ? 1 : -1;
  const rad = angle * Math.PI / 180;
  return { t0, t1, dx: sgn * len * Math.cos(rad), dy: -sgn * len * Math.sin(rad), len, angle, dir };
}

function ar1Strokes(r, { trueTheta = 5, n = 70, phi = 0.77, sd = 4.4 } = {}) {
  const innov = sd * Math.sqrt(1 - phi * phi);
  const out = new Array(n);
  let x = sd * gauss(r);
  out[0] = strokeAt(0, A.fold(trueTheta + x));
  for (let i = 1; i < n; i++) {
    x = phi * x + innov * gauss(r);
    out[i] = strokeAt(i, A.fold(trueTheta + x));
  }
  return out;
}

test('blockSe: null with fewer than 3 kept blocks, matches hand-computed value otherwise', () => {
  assert.equal(A.blockSe([]), null);
  // 2 full blocks (t0 in [0, 2000) and [2000, 4000)) + 1 undersized block (only 2 strokes at [4000, 6000)) -> < 3 kept blocks
  const tooFew = [
    strokeAt(0, 1), { ...strokeAt(1, 2), t0: 500 }, { ...strokeAt(2, 3), t0: 1000 },
    { ...strokeAt(3, 4), t0: 2000 }, { ...strokeAt(4, 5), t0: 2500 }, { ...strokeAt(5, 6), t0: 3000 },
    { ...strokeAt(6, 7), t0: 4000 }, { ...strokeAt(7, 8), t0: 4500 }
  ];
  assert.equal(A.blockSe(tooFew), null);

  // Hand calculation (blockMs = 2000, blockMinStrokes = 3, blockMinBlocks = 3):
  //   block 0 (t0 = 0, 500, 1000):        angles [2, 4, 6]   -> median = 4
  //   block 1 (t0 = 2000, 2500, 3000):    angles [5, 7, 9]   -> median = 7
  //   block 2 (t0 = 4000, 4500):          angles [50, 60]    -> 2 strokes < 3, skipped
  //   block 3 (t0 = 6000, 6500, 7000):    angles [8, 10, 12] -> median = 10
  // kept block medians = [4, 7, 10], mean = 7
  // stdev = sqrt(((4-7)^2 + (7-7)^2 + (10-7)^2) / (3 - 1)) = sqrt((9 + 0 + 9) / 2) = 3
  // blockSe = 3 / sqrt(3) = sqrt(3)
  const fixed = [
    { ...strokeAt(0, 2), t0: 0 }, { ...strokeAt(1, 4), t0: 500 }, { ...strokeAt(2, 6), t0: 1000 },
    { ...strokeAt(3, 5), t0: 2000 }, { ...strokeAt(4, 7), t0: 2500 }, { ...strokeAt(5, 9), t0: 3000 },
    { ...strokeAt(6, 50), t0: 4000 }, { ...strokeAt(7, 60), t0: 4500 },
    { ...strokeAt(8, 8), t0: 6000 }, { ...strokeAt(9, 10), t0: 6500 }, { ...strokeAt(10, 12), t0: 7000 }
  ];
  assert.ok(Math.abs(A.blockSe(fixed) - Math.sqrt(3)) < 1e-12);
  // options override + summarize integration (seBlock drives se & confidence when > seNaive)
  assert.equal(A.blockSe(fixed, { blockMinBlocks: 4 }), null);
  const sum = A.summarize(fixed);
  assert.ok(Math.abs(sum.seBlock - Math.sqrt(3)) < 1e-12);
  assert.equal(sum.se, Math.max(sum.seNaive, sum.seBlock));
  assert.equal(sum.confidence, A.confidenceLabel(sum.se, sum.n));
  const empty = A.summarize([]);
  assert.equal(empty.seNaive, 0);
  assert.equal(empty.seBlock, null);
  assert.equal(empty.se, 0);
  // short capture (< 3 blocks): seBlock is null and se falls back to seNaive
  const shortRes = A.summarize(tooFew);
  assert.equal(shortRes.seBlock, null);
  assert.equal(shortRes.se, shortRes.seNaive);
  // named exports also appear on default api export
  for (const k of ['blockSe', 'combineRuns', 'sessionResult', 'RUNS']) {
    assert.equal(A.default[k], A[k]);
  }
});

test('AR(1) Monte Carlo (phi=0.77, sd=4.4, 70 strokes, 500 runs): se matches empirical sd within +-35%, seNaive is < 60%', () => {
  const r = rng(101);
  const medians = [], ses = [], seNaives = [];
  for (let run = 0; run < 500; run++) {
    const res = A.summarize(ar1Strokes(r, { trueTheta: 5, n: 70, phi: 0.77, sd: 4.4 }));
    medians.push(res.median);
    ses.push(res.se);
    seNaives.push(res.seNaive);
  }
  const empSd = A.stdev(medians);
  const meanSe = A.mean(ses);
  const meanNaive = A.mean(seNaives);
  assert.ok(Math.abs(meanSe - empSd) / empSd <= 0.35, `meanSe=${meanSe}, empSd=${empSd}, ratio=${meanSe / empSd}`);
  assert.ok(meanNaive < 0.6 * empSd, `meanNaive=${meanNaive}, empSd=${empSd}, ratio=${meanNaive / empSd}`);
});

test('independent Monte Carlo (phi=0, sd=4.4, 70 strokes, 500 runs): se matches empirical sd within +-35%', () => {
  const r = rng(202);
  const medians = [], ses = [];
  for (let run = 0; run < 500; run++) {
    const res = A.summarize(ar1Strokes(r, { trueTheta: 5, n: 70, phi: 0, sd: 4.4 }));
    medians.push(res.median);
    ses.push(res.se);
  }
  const empSd = A.stdev(medians);
  const meanSe = A.mean(ses);
  assert.ok(Math.abs(meanSe - empSd) / empSd <= 0.35, `meanSe=${meanSe}, empSd=${empSd}, ratio=${meanSe / empSd}`);
});

test('real capture: seBlock is between 0.8 and 1.6 and seNaive < 0.6', { skip: !existsSync(csv) && 'no sample CSV' }, () => {
  const res = A.analyze(loadCsv());
  assert.ok(res.seBlock >= 0.8 && res.seBlock <= 1.6, `seBlock=${res.seBlock}`);
  assert.ok(res.seNaive < 0.6, `seNaive=${res.seNaive}`);
});

test('combineRuns: k=0..3, identical rounds at k=2 not done, exact formula check, between > within, atMax', () => {
  assert.deepEqual(A.combineRuns([]), {
    k: 0, theta: null, between: 0, within: null, se: null, spread: 0, canStop: false, done: false, atMax: false
  });

  const c1 = A.combineRuns([{ median: 5, se: 0.2, n: 50 }]);
  assert.deepEqual(c1, {
    k: 1, theta: 5, between: 0, within: 0.2, se: 0.2, spread: 0, canStop: false, done: false, atMax: false
  });

  // k=2 identical rounds with tiny se still cannot stop (done=false)
  const c2 = A.combineRuns([{ median: 8, se: 0.1, n: 50 }, { median: 8, se: 0.1, n: 50 }]);
  assert.equal(c2.k, 2);
  assert.equal(c2.theta, 8);
  assert.equal(c2.between, 0);
  assert.ok(Math.abs(c2.within - 0.1) < 1e-12);
  assert.ok(Math.abs(c2.se - Math.sqrt(0.01 / 2)) < 1e-12);
  assert.equal(c2.spread, 0);
  assert.equal(c2.canStop, false);
  assert.equal(c2.done, false);
  assert.equal(c2.atMax, false);

  // k=3 with medians {8.0, 8.2, 7.9} and se 0.3 each
  const c3 = A.combineRuns([
    { median: 8.0, se: 0.3, n: 50 },
    { median: 8.2, se: 0.3, n: 50 },
    { median: 7.9, se: 0.3, n: 50 }
  ]);
  const expBetween = A.stdev([8.0, 8.2, 7.9]);
  const expSe = Math.sqrt(Math.max(expBetween * expBetween, 0.09) / 3);
  assert.equal(c3.k, 3);
  assert.ok(Math.abs(c3.theta - (8.0 + 8.2 + 7.9) / 3) < 1e-12);
  assert.ok(Math.abs(c3.between - expBetween) < 1e-12);
  assert.ok(Math.abs(c3.within - 0.3) < 1e-12);
  assert.ok(Math.abs(c3.se - expSe) < 1e-12);
  assert.ok(Math.abs(c3.spread - 0.3) < 1e-12);
  assert.equal(c3.canStop, true);
  assert.equal(c3.done, true);
  assert.equal(c3.atMax, false);

  // between > within: se follows between
  const cBet = A.combineRuns([
    { median: 6, se: 0.2, n: 50 },
    { median: 8, se: 0.2, n: 50 },
    { median: 10, se: 0.2, n: 50 }
  ]);
  assert.equal(cBet.between, 2);
  assert.ok(Math.abs(cBet.within - 0.2) < 1e-12);
  assert.ok(Math.abs(cBet.se - 2 / Math.sqrt(3)) < 1e-12);
  assert.equal(cBet.spread, 4);
  assert.equal(cBet.done, false);

  // atMax: false at 7, true at 8
  const mk = (k) => Array.from({ length: k }, () => ({ median: 5, se: 0.8, n: 50 }));
  assert.equal(A.combineRuns(mk(7)).atMax, false);
  assert.equal(A.combineRuns(mk(8)).atMax, true);

  // accepts analyzeTimed() results directly
  const t1 = A.analyzeTimed(synth({ theta: 5, seed: 1 }), 20000);
  const t2 = A.analyzeTimed(synth({ theta: 5, seed: 2 }), 20000);
  const t3 = A.analyzeTimed(synth({ theta: 5, seed: 3 }), 20000);
  const ct = A.combineRuns([t1, t2, t3]);
  assert.equal(ct.k, 3);
  assert.equal(ct.canStop, true);
});

test('session Monte Carlo (500 sessions, AR(1) + grip sd 1.0): >= 90% coverage within 2*se, mean rounds in [3, 8]', () => {
  const r = rng(303);
  const trueTheta = 5;
  let covered = 0, totalRounds = 0;
  for (let s = 0; s < 500; s++) {
    const rounds = [];
    let comb;
    do {
      const grip = gauss(r) * 1.0;
      rounds.push(A.summarize(ar1Strokes(r, { trueTheta: trueTheta + grip, n: 70, phi: 0.77, sd: 4.4 })));
      comb = A.combineRuns(rounds);
    } while (!comb.done && !comb.atMax);
    if (Math.abs(comb.theta - trueTheta) <= 2 * comb.se) covered++;
    totalRounds += comb.k;
  }
  const coverage = covered / 500;
  const meanRounds = totalRounds / 500;
  assert.ok(coverage >= 0.9, `coverage=${coverage}`);
  assert.ok(meanRounds >= 3 && meanRounds <= 8, `meanRounds=${meanRounds}`);
});

test('sessionResult: matches summarize() keys, combines median/se/n/runs/combined, centres hist', () => {
  const r = rng(404);
  const r1 = A.summarize(ar1Strokes(r, { trueTheta: 4, n: 30, phi: 0, sd: 2 }));
  const r2 = A.summarize(ar1Strokes(r, { trueTheta: 6, n: 25, phi: 0, sd: 2 }));
  const r3 = A.summarize(ar1Strokes(r, { trueTheta: 14, n: 35, phi: 0, sd: 2 }));
  const sr = A.sessionResult([r1, r2, r3]);
  const baseKeys = Object.keys(A.summarize([])).sort();
  for (const k of baseKeys) assert.ok(k in sr, `missing key ${k}`);
  assert.equal(sr.n, r1.n + r2.n + r3.n);
  assert.equal(sr.strokes.length, sr.n);
  assert.deepEqual(sr.strokes, r1.strokes.concat(r2.strokes, r3.strokes));
  const exp = A.combineRuns([r1, r2, r3]);
  assert.deepEqual(sr.combined, exp);
  assert.equal(sr.median, exp.theta);
  assert.equal(sr.se, exp.se);
  assert.equal(sr.confidence, A.confidenceLabel(sr.se, sr.n));
  assert.equal(sr.runs.length, 3);
  assert.deepEqual(sr.runs, [r1, r2, r3].map((x) => ({ median: x.median, se: x.se, n: x.n })));
  assert.equal(sr.hist.counts.reduce((a, b) => a + b, 0), sr.n);
  assert.ok(sr.hist.lo <= sr.median && sr.hist.lo + sr.hist.counts.length * sr.hist.binDeg >= sr.median);

  const empty = A.sessionResult([]);
  for (const k of baseKeys) assert.ok(k in empty, `empty missing key ${k}`);
  assert.equal(empty.n, 0);
  assert.equal(empty.median, null);
  assert.deepEqual(empty.runs, []);
  assert.deepEqual(empty.combined, A.combineRuns([]));

  // histogram must centre on combined median (5.33), not pooled median (10)
  const b1 = A.summarize(Array.from({ length: 20 }, (_, i) => strokeAt(i, 2)));
  const b2 = A.summarize(Array.from({ length: 20 }, (_, i) => strokeAt(i, 4)));
  const b3 = A.summarize(Array.from({ length: 80 }, (_, i) => strokeAt(i, 10)));
  const srCentred = A.sessionResult([b1, b2, b3]);
  assert.ok(srCentred.hist.lo <= Math.floor(srCentred.median - 6));
  // options pass through
  assert.equal(A.sessionResult([b1, b2, b3], { minStrokes: 1000 }).confidence, 'insufficient');
});

test('isShaky (session): checks !combined.done, spread > 4, and right/left gap > 4', () => {
  const ok = {
    median: 8, n: 150, se: 0.3, std: 6,
    rightMedian: 8.5, leftMedian: 7.5,
    combined: { k: 3, theta: 8, between: 0.2, within: 0.3, se: 0.3, spread: 2, canStop: true, done: true, atMax: false }
  };
  assert.equal(A.isShaky(ok), false); // std > 5 alone does not flag a finished session
  assert.equal(A.isShaky({ ...ok, combined: { ...ok.combined, done: false } }), true);
  assert.equal(A.isShaky({ ...ok, combined: { ...ok.combined, spread: 4 } }), false);
  assert.equal(A.isShaky({ ...ok, combined: { ...ok.combined, spread: 4.01 } }), true);
  assert.equal(A.isShaky({ ...ok, rightMedian: 10, leftMedian: 6 }), false);
  assert.equal(A.isShaky({ ...ok, rightMedian: 10.1, leftMedian: 6 }), true);
  assert.equal(A.isShaky({ ...ok, rightMedian: null, leftMedian: null }), false);
  assert.equal(A.isShaky({ ...ok, median: null }), false);
  assert.equal(A.isShaky(A.sessionResult([])), false);
  // single-round summarize() feeds isShaky using the new res.se (even when seNaive <= 1)
  const blockShaky = A.summarize([
    ...Array.from({ length: 10 }, (_, i) => ({ ...strokeAt(i, 2), t0: i * 100 })),
    ...Array.from({ length: 10 }, (_, i) => ({ ...strokeAt(10 + i, 5), t0: 2000 + i * 100 })),
    ...Array.from({ length: 10 }, (_, i) => ({ ...strokeAt(20 + i, 8), t0: 4000 + i * 100 }))
  ]);
  assert.ok(blockShaky.seNaive < 1 && blockShaky.se > 1);
  assert.equal(A.isShaky(blockShaky), true);
});
