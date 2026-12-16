// A hand-drawn path, made small: the pointer's samples thinned and then reduced to the points that matter
// (Ramer–Douglas–Peucker), so a long stroke stays a few dozen points and a straight drag is two. The pen mark and the
// freehand arrow both use it; the curve through the points is marksModel.ts's (`curve`).
import type { Point } from "./anchor.ts";

/** Whether a pen's colour is a code: `#` and six hex digits, in either case. */
export const isPenColor = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The distance from `p` to the segment a–b. */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** The path with every point further than `tol` from the line the kept points make dropped; ends always kept. */
export function simplify(path: readonly Point[], tol: number): Point[] {
  if (path.length < 3) return path.map((p) => [...p] as Point);
  const keep = new Array<boolean>(path.length).fill(false);
  keep[0] = keep[path.length - 1] = true;
  const stack: [number, number][] = [[0, path.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1,
      at = 0;
    for (let i = a + 1; i < b; i++) {
      const d = distToSegment(path[i], path[a], path[b]);
      if (d > far) (far = d), (at = i);
    }
    if (far > tol) {
      keep[at] = true;
      stack.push([a, at], [at, b]);
    }
  }
  return path.filter((_, i) => keep[i]).map((p) => [...p] as Point);
}

/** A pointer's samples as a stroke's points: close repeats dropped, simplified to `tol` (image pixels), one decimal. A
 *  press with no drag is one point (a dot). */
export function strokePoints(path: readonly Point[], tol: number): Point[] {
  const thin = path.filter((p, i) => !i || Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) >= 0.5);
  return simplify(thin.length ? thin : path.slice(0, 1), tol).map((p) => [r1(p[0]), r1(p[1])] as Point);
}
