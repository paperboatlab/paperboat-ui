// Thinning for the screen (Results format, "Large data"): a signal of any length is drawn as at most two points a
// pixel, its smallest and its largest value in that pixel's span of time, in the order they came, so every peak and
// every step shows and a line between pixels stays where the data went. The data is never thinned, only what is
// drawn. `MinMax` keeps, beside a signal's samples, a pyramid of where each block's least and greatest value are
// (blocks of 16, 256, 4096… samples), so a pixel's span is answered from a few blocks instead of every sample: a
// 10-million-sample signal thins in the time a 10-thousand-sample one does. A NaN (and a missing cell, read as NaN)
// is a gap: never a value, and the line breaks there.

/** Each level's blocks are this many of the level below (the first level's, this many samples). */
const FAN = 16;
const NONE = 0xffffffff;

type Level = {
  /** Samples a block of this level covers. */
  size: number;
  /** Each block's index of its least and its greatest value, NONE when it has only NaN. */
  lo: Uint32Array;
  hi: Uint32Array;
  /** 1 where the block holds a NaN: a gap. */
  gap: Uint8Array;
};

/** Points to draw: times and values, NaN where the line breaks. */
export type Thinned = { t: Float64Array; v: Float64Array };

/** The first index whose time is at least `x` (`t.length` when none is). */
export function lowerBound(t: ArrayLike<number>, x: number, from = 0, to = t.length): number {
  let lo = from,
    hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (t[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The first index whose time is past `x` (`t.length` when none is). */
export function upperBound(t: ArrayLike<number>, x: number, from = 0, to = t.length): number {
  let lo = from,
    hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (t[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** A signal's samples on its own time base (times in order, equal times allowed: an event's two rows), with the
 * pyramid that thins it. Made once per signal; `thin` and `extent` are then cheap at any zoom. */
export class MinMax {
  t: ArrayLike<number>;
  v: ArrayLike<number>;
  n: number;
  readonly #levels: Level[] = [];

  constructor(t: ArrayLike<number>, v: ArrayLike<number>, n = Math.min(t.length, v.length)) {
    this.t = t;
    this.v = v;
    this.n = n;
    this.#build(0);
  }

  /** The samples grew (a live run), or were cut back (a replay's playhead): `t` and `v` hold the old ones first, as
   * they were, then the new (they may be new arrays, a live table's grown storage). Only the blocks from the first
   * changed sample are made again; `from` 0 makes them all again (samples rewritten, as a host's thinning does). */
  update(t: ArrayLike<number>, v: ArrayLike<number>, n = Math.min(t.length, v.length), from = Math.min(this.n, n)) {
    this.t = t;
    this.v = v;
    this.n = n;
    this.#build(from);
  }

  /** Each level's blocks from the one holding sample `from` on (the first level from the samples, each next one from
   * the level below), growing the levels' arrays as the samples grow. */
  #build(from: number) {
    const v = this.v;
    let size = FAN;
    let below: Level | null = null;
    for (let k = 0; size < this.n; k++, size *= FAN) {
      const count = Math.ceil(this.n / size);
      let level = this.#levels[k];
      if (!level) {
        level = { size, lo: new Uint32Array(count), hi: new Uint32Array(count), gap: new Uint8Array(count) };
        this.#levels.push(level);
      } else if (level.lo.length < count) {
        // Room for this many again, so a live run's appends seldom copy.
        const room = Math.max(count, level.lo.length * 2);
        const grown = { size, lo: new Uint32Array(room), hi: new Uint32Array(room), gap: new Uint8Array(room) };
        grown.lo.set(level.lo);
        grown.hi.set(level.hi);
        grown.gap.set(level.gap);
        this.#levels[k] = level = grown;
      }
      for (let b = Math.floor(from / size); b < count; b++) {
        let lo = NONE,
          hi = NONE,
          gap = 0;
        if (!below) {
          const end = Math.min(this.n, (b + 1) * size);
          for (let i = b * size; i < end; i++) {
            const x = v[i];
            if (Number.isNaN(x)) {
              gap = 1;
              continue;
            }
            if (lo === NONE || x < v[lo]) lo = i;
            if (hi === NONE || x > v[hi]) hi = i;
          }
        } else {
          const end = Math.min(Math.ceil(this.n / below.size), (b + 1) * FAN);
          for (let c = b * FAN; c < end; c++) {
            gap |= below.gap[c];
            const l = below.lo[c],
              h = below.hi[c];
            if (l === NONE) continue;
            if (lo === NONE || v[l] < v[lo]) lo = l;
            if (hi === NONE || v[h] > v[hi]) hi = h;
          }
        }
        level.lo[b] = lo;
        level.hi[b] = hi;
        level.gap[b] = gap;
      }
      below = level;
    }
  }

  /** The indices of the least and greatest value in samples [a, b), and whether a NaN is among them. */
  range(a: number, b: number): { lo: number; hi: number; gap: boolean } {
    const v = this.v;
    let lo = -1,
      hi = -1,
      gap = false;
    const take = (l: number, h: number) => {
      if (lo < 0 || v[l] < v[lo]) lo = l;
      if (hi < 0 || v[h] > v[hi]) hi = h;
    };
    const raw = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        const x = v[i];
        if (Number.isNaN(x)) gap = true;
        else take(i, i);
      }
    };
    // The largest blocks wholly inside [a, b), the samples at either end that no block covers.
    let i = a;
    while (i < b) {
      let k = -1;
      for (let j = this.#levels.length - 1; j >= 0; j--) {
        const s = this.#levels[j].size;
        if (i % s === 0 && i + s <= b) {
          k = j;
          break;
        }
      }
      if (k < 0) {
        const next = Math.min(b, (Math.floor(i / FAN) + 1) * FAN);
        raw(i, next);
        i = next;
        continue;
      }
      const level = this.#levels[k];
      const blk = i / level.size;
      if (level.gap[blk]) gap = true;
      if (level.lo[blk] !== NONE) take(level.lo[blk], level.hi[blk]);
      i += level.size;
    }
    return { lo, hi, gap };
  }

  /** The least and greatest value of the samples in [x0, x1]; when none falls inside, of the two either side (the
   * line crossing the span). Null when there are none. */
  extent(x0: number, x1: number): [number, number] | null {
    if (!this.n) return null;
    let a = lowerBound(this.t, x0, 0, this.n),
      b = upperBound(this.t, x1, a, this.n);
    if (a === b) {
      a = Math.max(0, a - 1);
      b = Math.min(this.n, b + 1);
    }
    const r = this.range(a, b);
    return r.lo < 0 ? null : [this.v[r.lo], this.v[r.hi]];
  }

  /** What to draw of [x0, x1] at `px` pixels: every sample when there are few, else each pixel's least and greatest
   * value in order (and a NaN after a pixel that holds a gap); with the sample either side of the span, so the line
   * runs on to the edges. */
  thin(x0: number, x1: number, px: number): Thinned {
    const t = this.t,
      v = this.v,
      n = this.n;
    const a = Math.max(0, lowerBound(t, x0, 0, n) - 1);
    const b = Math.min(n, upperBound(t, x1, 0, n) + 1);
    const cols = Math.max(1, Math.ceil(px));
    if (b - a <= 4 * cols) {
      const ot = new Float64Array(b - a),
        ov = new Float64Array(b - a);
      for (let i = a; i < b; i++) {
        ot[i - a] = t[i];
        ov[i - a] = v[i];
      }
      return { t: ot, v: ov };
    }
    const ot = new Float64Array(3 * cols + 4),
      ov = new Float64Array(3 * cols + 4);
    let m = 0;
    const put = (i: number) => {
      ot[m] = t[i];
      ov[m++] = v[i];
    };
    const span = (x1 - x0) / cols;
    let i = a;
    // The sample before the span, drawn as it is.
    if (t[i] < x0) put(i++);
    const end = t[b - 1] > x1 ? b - 1 : b;
    for (let c = 0; c < cols && i < end; c++) {
      const j = c === cols - 1 ? end : Math.min(end, upperBound(t, x0 + (c + 1) * span, i, end));
      if (j <= i) continue;
      const r = this.range(i, j);
      if (r.lo >= 0) {
        if (r.lo === r.hi) put(r.lo);
        else if (r.lo < r.hi) {
          put(r.lo);
          put(r.hi);
        } else {
          put(r.hi);
          put(r.lo);
        }
      }
      if (r.gap) {
        ot[m] = t[j - 1];
        ov[m++] = Number.NaN;
      }
      i = j;
    }
    // The sample after the span.
    if (end < b) put(end);
    return { t: ot.subarray(0, m), v: ov.subarray(0, m) };
  }
}
