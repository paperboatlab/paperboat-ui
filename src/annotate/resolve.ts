// From a scene's marks and the boxes its anchors resolved to, the marks in pixels: what marksSvg draws, and what
// Shots keeps beside a raw capture (`<name>-<theme>.marks.json`), so a render needs no app. Moved from Shots
// (src/resolve.ts). `resolveMarks` throws on an anchor it has no box for; `placeMarks` draws the rest and says which
// marks wait for their part (the in-app Retake, when a part is gone).

import {
  anchorKey,
  describe,
  facingPoint,
  padRect,
  placePoint,
  round1,
  unionRect,
  type Anchor,
  type Place,
  type Point,
  type Rect,
} from "./anchor.ts";
import { markMetrics, type Mark as KitMark } from "./marksModel.ts";
import type { Mark, Scene, Target } from "./scene.ts";

/** A mark as drawn, in pixels: the kit's mark (what `marksSvg` draws), or the crop the export cuts to. */
export type Drawn = KitMark | { kind: "crop"; rect: Rect };

const strip = (t: Record<string, any>): Anchor =>
  Object.fromEntries(Object.entries(t).filter(([k]) => !["place", "dx", "dy"].includes(k))) as Anchor;

/** Every anchor a scene names, once each (marks, arrow ends, and the steps' are resolved separately). */
export function sceneAnchors(s: Scene): Anchor[] {
  const all: Anchor[] = [];
  for (const m of s.marks) {
    if (m.on) all.push(...(Array.isArray(m.on) ? m.on : [m.on]));
    for (const t of [m.from, m.to]) if (t && !Array.isArray(t)) all.push(strip(t));
  }
  const seen = new Set<string>();
  return all.filter((a) => {
    const k = anchorKey(a);
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

/** How far an arrow stops short of the part it points at: a box's offset and its ring, at the kit's scale. */
export function arrowGap(): number {
  const m = markMetrics();
  return m.offset + m.ring;
}

export class AnchorError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "AnchorError";
  }
}

export type Boxes = Map<string, Rect>; // anchorKey → box (before pad)

export function resolveMarks(s: Scene, boxes: Boxes, opt: { gap: number }): Drawn[] {
  const box = (a: Anchor): Rect => {
    const r = boxes.get(anchorKey(a));
    if (!r) throw new AnchorError(`${describe(a)} was not resolved`);
    return padRect(r, a.pad);
  };
  const r1 = (p: Point): Point => [round1(p[0]), round1(p[1])];
  const rr = (r: Rect): Rect => r.map(round1) as Rect;
  const at = (m: Mark, def: Place): Point => {
    if (!m.on) return m.at!;
    const p = placePoint(box(m.on as Anchor), m.place ?? def);
    return r1([p[0] + (m.dx ?? 0), p[1] + (m.dy ?? 0)]);
  };
  const oneRect = (m: Mark): Rect => rr(m.on ? (Array.isArray(m.on) ? unionRect(m.on.map(box)) : box(m.on)) : m.rect!);
  const out: Drawn[] = [];
  for (const m of s.marks) {
    switch (m.kind) {
      case "number":
      case "letter":
        out.push({ kind: m.kind, n: String(m.n), at: at(m, "top-left"), ...(m.style === "tint" && { tint: true }) });
        break;
      case "box":
        out.push({ kind: "box", rect: oneRect(m), ...(m.area !== undefined && { area: m.area }) });
        break;
      case "redact":
        out.push({ kind: "redact", rect: oneRect(m), ...(m.mode === "glass" && { glass: true }) });
        break;
      case "crop":
        out.push({ kind: "crop", rect: oneRect(m) });
        break;
      case "focus": {
        const regions = m.on ? (Array.isArray(m.on) ? m.on : [m.on]).map(box) : m.regions!;
        out.push({ kind: "focus", regions: regions.map(rr), ...(m.ring !== undefined && { ring: m.ring }) });
        break;
      }
      case "text": {
        const side = m.side ?? (m.on ? "right" : undefined);
        const def: Place = side === "left" ? "left" : side === "above" ? "top" : side === "below" ? "bottom" : "right";
        out.push({
          kind: "text",
          at: at(m, def),
          ...(side && { side }),
          text: m.text!,
          ...(m.meta && { meta: m.meta }),
          ...(m.n !== undefined && { n: String(m.n) }),
          ...(m.style === "tint" && { tint: true }),
          ...(m.width && { width: m.width }),
        });
        break;
      }
      case "pen":
        out.push({
          kind: "pen",
          points: m.points!.map(r1),
          ...(m.color && { color: m.color }),
          ...(m.size && { size: m.size }),
        });
        break;
      case "arrow":
        out.push({
          kind: "arrow",
          points: m.points ? m.points.map(r1) : arrowPoints(m, box, opt.gap).map(r1),
          ...(m.head !== undefined && { head: m.head }),
          ...(m.smooth && { smooth: true }),
        });
        break;
    }
  }
  return out;
}

/** An arrow's points from its two ends: a place on a part when given, else the side facing the other end. */
function arrowPoints(m: Mark, box: (a: Anchor) => Rect, gap: number): Point[] {
  const end = (t: Target) =>
    Array.isArray(t)
      ? { pt: t as Point, rect: null as Rect | null, t: null as any }
      : { pt: null as Point | null, rect: box(strip(t)), t };
  const a = end(m.from!),
    b = end(m.to!);
  const centre = (e: typeof a): Point => e.pt ?? placePoint(e.rect!, e.t.place ?? "center");
  const fix = (e: typeof a, toward: Point, g: number): Point => {
    if (e.pt) return e.pt;
    const p = e.t.place ? placePoint(e.rect!, e.t.place) : facingPoint(e.rect!, toward, g);
    return [p[0] + (e.t.dx ?? 0), p[1] + (e.t.dy ?? 0)];
  };
  const ca = centre(a),
    cb = centre(b);
  const corner = (p: Point, q: Point): Point[] =>
    m.elbow === "h" ? [[q[0], p[1]]] : m.elbow === "v" ? [[p[0], q[1]]] : [];
  // first guess from the centres, then fit each end to the segment that reaches it
  const mid0 = m.via ?? corner(ca, cb);
  const pb = fix(b, mid0.length ? mid0[mid0.length - 1] : ca, gap);
  const pa0 = fix(a, mid0.length ? mid0[0] : pb, 0);
  const mid = m.via ?? corner(pa0, pb);
  const pa = fix(a, mid.length ? mid[0] : pb, 0);
  return [pa, ...(m.via ?? corner(pa, pb)), pb];
}

/** The anchors one mark names: its parts, and an arrow's ends that are parts. */
export function markAnchors(m: Mark): Anchor[] {
  const out: Anchor[] = m.on ? (Array.isArray(m.on) ? m.on : [m.on]) : [];
  for (const t of [m.from, m.to]) if (t && !Array.isArray(t)) out.push(strip(t));
  return out;
}

/** A mark placed, or waiting: its part (or one of them) is not on screen, `missing` says which. */
export type Placed = { drawn: Drawn; missing?: undefined } | { drawn?: undefined; missing: Anchor[] };

/** Each mark of the scene in pixels where its parts were found; a mark with a part not in `boxes` waits (Retake). */
export function placeMarks(s: Scene, boxes: Boxes, gap = arrowGap()): Placed[] {
  return s.marks.map((m) => {
    const missing = markAnchors(m).filter((a) => !boxes.has(anchorKey(a)));
    if (missing.length) return { missing };
    return { drawn: resolveMarks({ ...s, marks: [m] }, boxes, { gap })[0] };
  });
}

/** The crop the export cuts to: the last crop mark's rect, else the whole image. */
export function cropRect(marks: readonly Drawn[], size: [number, number]): Rect {
  const c = marks.filter((m) => m.kind === "crop").pop() as { rect: Rect } | undefined;
  return c ? (c.rect.map(Math.round) as Rect) : [0, 0, size[0], size[1]];
}
