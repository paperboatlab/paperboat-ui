// Thinning for the screen (src/plot/core/thin.ts): every pixel's least and greatest value, answered from the pyramid
// exactly as from the samples, in order, gaps kept, and fast on tens of millions of samples.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lowerBound, MinMax, upperBound } from "../../src/plot/core/thin.ts";

/** A seeded random walk of n samples at 1 ms. */
function walk(n: number, seed = 7) {
  let s = seed;
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const t = new Float64Array(n),
    v = new Float64Array(n);
  let y = 0;
  for (let i = 0; i < n; i++) {
    t[i] = i / 1000;
    y += rnd() - 0.5;
    v[i] = y;
  }
  return { t, v, rnd };
}

function brute(v: ArrayLike<number>, a: number, b: number) {
  let lo = -1,
    hi = -1,
    gap = false;
  for (let i = a; i < b; i++) {
    if (Number.isNaN(v[i])) gap = true;
    else {
      if (lo < 0 || v[i] < v[lo]) lo = i;
      if (hi < 0 || v[i] > v[hi]) hi = i;
    }
  }
  return { lo: lo < 0 ? null : v[lo], hi: hi < 0 ? null : v[hi], gap };
}

test("bounds: the first index at or past a time, equal times (an event's two rows) together", () => {
  const t = [0, 0.5, 0.5, 1];
  assert.equal(lowerBound(t, 0.5), 1);
  assert.equal(upperBound(t, 0.5), 3);
  assert.equal(lowerBound(t, -1), 0);
  assert.equal(upperBound(t, 2), 4);
});

test("the pyramid gives every span's least and greatest value as the samples do, NaN a gap", () => {
  const { t, v, rnd } = walk(70_000);
  for (let i = 3000; i < 3100; i++) v[i] = Number.NaN;
  v[40_000] = Number.NaN;
  const mm = new MinMax(t, v);
  for (let k = 0; k < 300; k++) {
    const a = Math.floor(rnd() * 70_000);
    const b = a + Math.floor(rnd() * (70_000 - a)) + (k % 3 === 0 ? 0 : 1);
    const got = mm.range(a, b);
    const want = brute(v, a, b);
    assert.equal(got.lo < 0 ? null : v[got.lo], want.lo, `min of [${a}, ${b})`);
    assert.equal(got.hi < 0 ? null : v[got.hi], want.hi, `max of [${a}, ${b})`);
    assert.equal(got.gap, want.gap, `gap in [${a}, ${b})`);
  }
});

test("a few samples are drawn as they are; many, as each pixel's least and greatest in order", () => {
  const few = new MinMax([0, 1, 2, 3], [5, 6, 7, 8]);
  assert.deepEqual(Array.from(few.thin(0, 3, 100).v), [5, 6, 7, 8]);

  // A million flat samples with one spike down and one up: both drawn, at their times, at 200 pixels.
  const n = 1_000_000;
  const t = new Float64Array(n).map((_, i) => i);
  const v = new Float64Array(n);
  v[123_457] = -9;
  v[876_543] = 4;
  const mm = new MinMax(t, v);
  const out = mm.thin(0, n - 1, 200);
  assert.ok(out.t.length <= 3 * 200 + 4, `${out.t.length} points for 200 pixels`);
  const at = (x: number) => out.v[Array.from(out.t).indexOf(x)];
  assert.equal(at(123_457), -9);
  assert.equal(at(876_543), 4);
  for (let i = 1; i < out.t.length; i++) assert.ok(out.t[i] >= out.t[i - 1], "in time order");

  // Each pixel's span holds its least and greatest value among the points drawn.
  const { t: wt, v: wv } = walk(200_000, 3);
  const w = new MinMax(wt, wv);
  const [x0, x1, px] = [12.3, 151.7, 300];
  const drawn = w.thin(x0, x1, px);
  const span = (x1 - x0) / px;
  for (let c = 0; c < px; c += 37) {
    const a = lowerBound(wt, x0 + c * span);
    const b = upperBound(wt, x0 + (c + 1) * span);
    const want = brute(wv, a, b);
    const inPixel = Array.from(drawn.v).filter((_, i) => drawn.t[i] >= wt[a] && drawn.t[i] <= wt[b - 1]);
    assert.ok(inPixel.includes(want.lo as number), `pixel ${c} draws its least value`);
    assert.ok(inPixel.includes(want.hi as number), `pixel ${c} draws its greatest value`);
  }
  // The samples either side of the span, so the line runs on to the edges.
  assert.ok(drawn.t[0] < x0 && drawn.t[drawn.t.length - 1] > x1);
});

test("a gap breaks the thinned line; the extent leaves NaN out", () => {
  const n = 100_000;
  const t = new Float64Array(n).map((_, i) => i);
  const v = new Float64Array(n).map((_, i) => Math.sin(i / 1000));
  for (let i = 50_000; i < 51_000; i++) v[i] = Number.NaN;
  const mm = new MinMax(t, v);
  const out = mm.thin(0, n - 1, 100);
  assert.ok(Array.from(out.v).some(Number.isNaN), "a NaN where the gap is");
  const [lo, hi] = mm.extent(0, n - 1) ?? [0, 0];
  assert.ok(lo >= -1 && hi <= 1 && hi > 0.99 && lo < -0.99);
  // A span between two samples: the line crossing it.
  assert.deepEqual(new MinMax([0, 10], [1, 3]).extent(4, 6), [1, 3]);
  assert.equal(new MinMax([], []).extent(0, 1), null);
});

test("ten million samples: the pyramid is built once, then any span thins in a few milliseconds", () => {
  const n = 10_000_000;
  const t = new Float64Array(n);
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    t[i] = i * 1e-4;
    v[i] = Math.sin(i * 1e-3) + (i % 9973 === 0 ? 3 : 0);
  }
  const t0 = performance.now();
  const mm = new MinMax(t, v);
  const built = performance.now() - t0;
  assert.ok(built < 5000, `built in ${built.toFixed(0)} ms`);
  const t1 = performance.now();
  let points = 0;
  for (let k = 0; k < 100; k++) {
    const a = (k * 7.3) % 900;
    points += mm.thin(a, a + 100 + k, 1600).t.length;
  }
  const each = (performance.now() - t1) / 100;
  assert.ok(each < 40, `${each.toFixed(1)} ms a thin`);
  assert.ok(points > 0);
  // The whole run at 1600 pixels: its greatest value (a spike of +3) and every spike's pixel drawn.
  const all = mm.thin(0, t[n - 1], 1600);
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < n; i++) max = Math.max(max, v[i]);
  assert.equal(Math.max(...all.v), max);
  const spikes = new Set(
    Array.from(all.t)
      .filter((_, i) => all.v[i] > 2)
      .map((x) => Math.floor(x / (t[n - 1] / 1600))),
  );
  assert.ok(spikes.size >= 1000, `${spikes.size} pixels show a spike`);
});
