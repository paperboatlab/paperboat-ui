// Marks in a picture's pixels, turned with the picture a quarter at a time so each stays on the same spot of it
// (media/crop.ts's turnRect does the same for the crop's fractions). `W`, `H` are the picture's size before the turn.
import type { Point, Rect } from "./anchor.ts";
import type { Mark } from "./scene.ts";

/** A point after a quarter turn to the right (+90) or left (-90) of a W × H picture. */
export const turnPoint = ([x, y]: Point, by: 90 | -90, W: number, H: number): Point =>
  by === 90 ? [H - y, x] : [y, W - x];

/** A rectangle after the same turn (its sides swap). */
export const turnBox = ([x, y, w, h]: Rect, by: 90 | -90, W: number, H: number): Rect =>
  by === 90 ? [H - y - h, x, h, w] : [y, W - x - w, h, w];

/** The mark with its points and boxes moved by `pt` and `box` (every pixel place a mark has). A mark on a part of the
 *  app has none to move: it is left as it is. */
export function mapMark(m: Mark, pt: (p: Point) => Point, box: (r: Rect) => Rect): Mark {
  const out: Mark = { ...m };
  if (m.at) out.at = pt(m.at);
  if (m.rect) out.rect = box(m.rect);
  if (m.regions) out.regions = m.regions.map(box);
  if (m.points) out.points = m.points.map(pt);
  if (Array.isArray(m.from)) out.from = pt(m.from as Point);
  if (Array.isArray(m.to)) out.to = pt(m.to as Point);
  return out;
}

/** A mark in pixels after the turn. */
export const turnMark = (m: Mark, by: 90 | -90, W: number, H: number): Mark =>
  mapMark(
    m,
    (p) => turnPoint(p, by, W, H),
    (r) => turnBox(r, by, W, H),
  );

/** A mark moved by (dx, dy) pixels. */
export const moveMark = (m: Mark, dx: number, dy: number): Mark =>
  mapMark(
    m,
    (p) => [p[0] + dx, p[1] + dy],
    (r) => [r[0] + dx, r[1] + dy, r[2], r[3]],
  );
