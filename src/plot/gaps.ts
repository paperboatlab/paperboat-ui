// Where a curve has no value (NaN, ±Inf) its line has a gap: the runs between the gaps, for the drawings that make a
// line of its own from each.

/** The runs of the points that are there, of `n`, in order: each `[first, end)`. */
export function runs(n: number, there: (i: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (!there(i)) continue;
    const last = out.at(-1);
    if (last && last[1] === i) last[1] = i + 1;
    else out.push([i, i + 1]);
  }
  return out;
}
