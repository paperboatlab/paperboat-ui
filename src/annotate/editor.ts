// The annotate editor's pure half (AnnotateEditor.tsx draws it), moved from Shots' editor (web/editor.js), the same for
// a screenshot and for a picture: the tools and their keys, what a press, a drag and a release make of the marks, what
// Select moves and resizes, undo, and what Retake does with a mark whose part is gone. A mark is placed by hand, in the
// image's pixels (scene.ts). Over a screenshot the tools that take an area can also take a part of the app (Ctrl, ⌘ on a
// Mac, and a click), and the mark is then on that part. Every function returns new marks, so undo keeps the old ones.
import { kitToast } from "../feedback/catalogue.ts";
import { describe, type Anchor, type Point, type Rect, type Suggestion } from "./anchor.ts";
import { arrowLine, markMetrics, MARK_SCALE, penWidth, type CalloutSide } from "./marksModel.ts";
import { distToSegment, strokePoints } from "./pen.ts";
import { markAnchors, type Drawn } from "./resolve.ts";
import type { Mark, PenSize, Target } from "./scene.ts";
import { mapMark, moveMark } from "./turn.ts";

export type Tool = "select" | "focus" | "number" | "letter" | "arrow" | "box" | "text" | "redact" | "crop" | "pen";

const AREA = "Drag to draw an area",
  CLICK = "Click to put it there";
/** The arrow's words, from the kit's messages: in the strip, and after a click that dragged nowhere. */
const ARROW = (({ title, detail }) => `${title} · ${detail}`)(kitToast("kit.msg.arrow-drag"));

/** The tool strip, in order, with Shots' keys; `hint` is what the tool does. */
export const TOOLS: readonly { id: Tool; label: string; key: string; hint: string }[] = [
  { id: "select", label: "Select", key: "V", hint: "Pick a mark; drag it to move it" },
  { id: "focus", label: "Focus", key: "F", hint: AREA },
  { id: "number", label: "Number", key: "N", hint: CLICK },
  { id: "letter", label: "Letter", key: "L", hint: CLICK },
  { id: "arrow", label: "Arrow", key: "A", hint: ARROW },
  { id: "box", label: "Box", key: "B", hint: AREA },
  { id: "text", label: "Text", key: "T", hint: CLICK },
  { id: "redact", label: "Redact", key: "R", hint: AREA },
  { id: "crop", label: "Crop", key: "C", hint: "Drag to draw the crop; the handles and arrow keys fine-tune it" },
  { id: "pen", label: "Pen", key: "P", hint: "Draw freehand" },
];

export const toolHint = (tool: Tool) => TOOLS.find((t) => t.id === tool)?.hint ?? "";

/** The tools that take an area: over a screenshot, Ctrl (⌘) and a click takes the part under the pointer with them. */
export const takesParts = (tool: string) => tool === "box" || tool === "focus" || tool === "redact" || tool === "crop";

/** A screenshot's marks are drawn at the Large scale (MARK_SCALE); a picture's too, and larger when the picture is, so
 *  they keep their size against it. */
export const pictureScale = (size: readonly [number, number]) =>
  MARK_SCALE * Math.max(1, Math.max(size[0], size[1]) / 1000);

/** The tool a key picks (V, F, N…), or none. */
export const toolForKey = (key: string): Tool | undefined => TOOLS.find((t) => t.key === key.toUpperCase())?.id;

const inside = (p: Point, r: Rect) => p[0] >= r[0] && p[1] >= r[1] && p[0] <= r[0] + r[2] && p[1] <= r[1] + r[3];

/** The part under the pointer: the smallest one holding the point (a button before the panel round it), or none. */
export function partAt(parts: readonly Suggestion[], p: Point): Suggestion | null {
  return (
    parts.filter((s) => inside(p, s.rect)).sort((a, b) => a.rect[2] * a.rect[3] - b.rect[2] * b.rect[3])[0] ?? null
  );
}

/** The next number (one more than the highest) or the next letter not taken. */
export function nextLabel(marks: readonly Mark[], kind: "number" | "letter"): string | number {
  const used = marks.filter((m) => m.kind === kind).map((m) => m.n);
  if (kind === "number") return Math.max(0, ...used.map(Number).filter(Number.isFinite)) + 1;
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") if (!used.includes(c)) return c;
  return "Z";
}

/** The pen's colour (`#rrggbb`) and size, kept by the editor for the next stroke and written on it: the colour always, as
 *  picked; the size unless it is the medium, which is the default. */
export type Pen = { color: string; size: PenSize };
export const PEN_SIZE: PenSize = "medium";
const penStyle = (pen: Pen): Pick<Mark, "color" | "size"> => ({
  color: pen.color,
  ...(pen.size !== PEN_SIZE && { size: pen.size }),
});

/** The marks with the stroke `i` drawn in another colour or size (the marks as they were when nothing differs, so a
 *  change that changes nothing is no step of undo). */
export function restyle(marks: readonly Mark[], i: number, patch: Partial<Pen>): Mark[] {
  const m = marks[i];
  if (m?.kind !== "pen") return marks as Mark[];
  const color = patch.color ?? m.color,
    size = patch.size ?? m.size ?? PEN_SIZE;
  if (color === m.color && size === (m.size ?? PEN_SIZE)) return marks as Mark[];
  const { color: _c, size: _s, ...rest } = m;
  const next: Mark = { ...rest, ...(color !== undefined && { color }), ...(size !== PEN_SIZE && { size }) };
  return marks.map((x, j) => (j === i ? next : x));
}

/** A drag of more than this many pixels draws; less is a click. */
export const DRAG_PX = 4;
export const isDrag = (path: readonly Point[]) =>
  path.some((q) => Math.abs(q[0] - path[0][0]) > DRAG_PX || Math.abs(q[1] - path[0][1]) > DRAG_PX);

/** `b` turned round `a` to the nearest of the eight 45° ways, as far from `a` as it was. */
export function snap45(a: Point, b: Point): Point {
  const step = Math.PI / 4,
    t = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / step) * step,
    d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [Math.round(a[0] + d * Math.cos(t)), Math.round(a[1] + d * Math.sin(t))];
}

const boundsOf = (points: readonly Point[]): Rect => {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
};

/** The marks with the crop set to `crop` (null: none): the last crop mark replaced where it is, so the list keeps its
 *  order; an image has one. */
function withCrop(marks: readonly Mark[], crop: Mark | null): Mark[] {
  if (!crop) return marks.filter((m) => m.kind !== "crop");
  const last = marks.map((m) => m.kind).lastIndexOf("crop");
  if (last < 0) return [...marks, crop];
  return marks.flatMap((m, i) => (i === last ? [crop] : m.kind === "crop" ? [] : [m]));
}

/** The marks with the crop by hand set to `rect` (null: none); a crop of the whole image is no crop. */
export function setCrop(marks: readonly Mark[], rect: Rect | null, size: readonly [number, number]): Mark[] {
  const whole = !rect || (rect[0] <= 0 && rect[1] <= 0 && rect[2] >= size[0] && rect[3] >= size[1]);
  return withCrop(marks, whole ? null : { kind: "crop", rect: rect.map(Math.round) as Rect });
}

/** What a gesture needs besides the marks and the pointer's path. */
export type Gesture = {
  /** The part a click takes: the one under the pointer with Ctrl (⌘) held, for a tool that takes an area; else none. */
  part?: Suggestion | null;
  pen: Pen;
  /** Image pixels in one screen pixel: how coarse a hand's wobble is. */
  px: number;
  /** The image's size, which a crop by hand stays inside. */
  size: [number, number];
  /** Shift: an arrow keeps to 45° steps. */
  snap?: boolean;
};

/** What a press, a drag and a release did: the marks after it (the same array when nothing changed), the mark to select
 *  (-1 none) and, where nothing was made, what the tool wants instead. */
export type Placing = { marks: Mark[]; select: number; note?: string };

/**
 * The one way a mark is placed, on a screenshot and on a picture: by hand, where the pointer went (`path`: every point
 * from the press to the release). A click puts a number, a letter or a text there; a drag draws an arrow from its tail
 * to its head, an area or a stroke. With a `part`, a click with a tool that takes an area takes that part instead.
 */
export function placeMark(marks: readonly Mark[], tool: Tool, path: readonly Point[], g: Gesture): Placing {
  const p0 = path[0],
    p1 = path[path.length - 1],
    dragged = isDrag(path);
  const add = (m: Mark): Placing => ({ marks: [...marks, m], select: marks.length });
  const none = (note?: string): Placing => ({ marks: marks as Mark[], select: -1, note });
  switch (tool) {
    case "select":
      return none();
    case "pen": {
      // a new stroke is not selected: the pen's colour and size are for the next one, not this one
      const m: Mark = { kind: "pen", points: strokePoints(path, 0.8 * g.px), ...penStyle(g.pen) };
      return { marks: [...marks, m], select: -1 };
    }
    case "number":
    case "letter":
      return add({ kind: tool, n: nextLabel(marks, tool), at: p0 });
    case "text":
      return add({ kind: "text", at: p0, text: "Callout" });
    case "arrow":
      return dragged ? add({ kind: "arrow", points: [p0, g.snap ? snap45(p0, p1) : p1] }) : none(toolHint(tool));
  }
  const part = dragged ? null : g.part;
  if (!part && !dragged) return none(toolHint(tool));
  const rect = boundsOf([p0, p1]);
  if (tool === "crop") {
    const hand = boundsOf([p0, p1].map((p) => [0, 1].map((k) => Math.max(0, Math.min(g.size[k], p[k]))) as Point));
    const next = part ? withCrop(marks, { kind: "crop", on: part.anchor }) : setCrop(marks, hand, g.size);
    return { marks: next, select: next.findIndex((m) => m.kind === "crop") };
  }
  if (tool === "focus") {
    // one mark for the parts taken, one for the areas drawn: a scene's focus has `on` or `regions`
    const i = marks.findIndex((m) => m.kind === "focus" && (part ? "on" in m : "regions" in m));
    const was = marks[i];
    const grown: Mark = part
      ? { ...was, kind: tool, on: [...[was?.on ?? []].flat(), part.anchor] }
      : { ...was, kind: tool, regions: [...(was?.regions ?? []), rect] };
    return i < 0 ? add(grown) : { marks: marks.map((m, j) => (j === i ? grown : m)), select: i };
  }
  return add(part ? { kind: tool, on: part.anchor } : { kind: tool, rect });
}

/** The mark as one by hand: off its part (or parts), in the pixels it was drawn at; one by hand is as it is. */
export const byHand = (m: Mark, drawn: Drawn): Mark => (markAnchors(m).length ? keepWhereItWas(m, drawn) : m);

/** The boxes a selected mark is resized by: a box's or a redaction's, each cutout of a focus, a stroke's bounds. A
 *  number and a letter have one size; a text is as wide as it is made, an arrow is dragged by its ends. */
export function handleBoxes(d: Drawn | undefined): Rect[] {
  if (d?.kind === "box" || d?.kind === "redact") return [d.rect];
  if (d?.kind === "focus") return d.regions;
  if (d?.kind !== "pen" || d.points.length < 2) return [];
  const [x, y, w, h] = boundsOf(d.points);
  return [[x - 4, y - 4, w + 8, h + 8]]; // never flat, so a straight stroke has a box to drag
}

/** The mark with its `k`th box (`handleBoxes`) set to `rect`: it is by hand from then on. */
export function resizeMark(m: Mark, drawn: Drawn, k: number, rect: Rect): Mark {
  const held = byHand(m, drawn);
  if (held.kind === "focus") return { ...held, regions: held.regions!.map((r, i) => (i === k ? rect : r)) };
  if (held.kind !== "pen") return { ...held, rect };
  const [x, y, w, h] = handleBoxes(drawn)[0];
  const to = (p: Point): Point => [
    Math.round((rect[0] + ((p[0] - x) * rect[2]) / w) * 10) / 10,
    Math.round((rect[1] + ((p[1] - y) * rect[3]) / h) * 10) / 10,
  ];
  return mapMark(held, to, (r) => r);
}

/** Where an arrow is dragged by: its tail, its middle (to bend it; none on an arrow of many points) and its head. */
export function arrowHandles(points: readonly Point[]): (Point | null)[] {
  const a = points[0],
    b = points[points.length - 1];
  const mid: Point = points.length === 3 ? points[1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return [a, points.length > 3 ? null : mid, b];
}

/** The arrow with one of those (`k`) dragged to `p`: an end moved (`snap`: at a 45° step from the other), or the middle
 *  bent, and straight again within `tol` of the straight line. It is by hand from then on. */
export function reshapeArrow(m: Mark, drawn: Drawn, k: number, p: Point, tol: number, snap = false): Mark {
  if (drawn.kind !== "arrow") return m;
  const { from: _from, to: _to, smooth, ...rest } = byHand(m, drawn);
  let points = drawn.points;
  const a = points[0],
    b = points[points.length - 1];
  if (k === 1) points = distToSegment(p, a, b) <= tol ? [a, b] : [a, p, b];
  else if (k === 0) points = [snap ? snap45(b, p) : p, ...points.slice(1)];
  else points = [...points.slice(0, -1), snap ? snap45(a, p) : p];
  const bent = k === 1 ? points.length === 3 : smooth && points.length > 2;
  return { ...rest, points, ...(bent && { smooth: true }) };
}

/** Where a text's callout is dragged wider or narrower: the middle of the edge away from the point it is on. */
export const calloutGrip = ([x, y, w, h]: Rect, side?: CalloutSide): Point => [side === "left" ? x : x + w, y + h / 2];

/** The callout's width with that handle at `p`, from the box it had: one above or below grows both ways. */
export function calloutWidth([x, , w]: Rect, side: CalloutSide | undefined, p: Point, min: number): number {
  const wide = side === "left" ? x + w - p[0] : side === "above" || side === "below" ? 2 * (p[0] - x) - w : p[0] - x;
  return Math.round(Math.max(min, wide));
}

/** The mark under a point, the one drawn last first (-1 none): a marker or a text where it is, an outline or a stroke
 *  within `tol`, a redaction inside. `textBox` is where the browser laid a text's callout. */
export function hitMark(
  drawn: readonly (Drawn | undefined)[],
  p: Point,
  tol: number,
  scale = MARK_SCALE,
  textBox: (i: number) => Rect | null = () => null,
): number {
  const half = markMetrics(scale).size / 2;
  const inRect = (r: Rect, o = 0) =>
    p[0] >= r[0] - o && p[1] >= r[1] - o && p[0] <= r[0] + r[2] + o && p[1] <= r[1] + r[3] + o;
  const nearEdge = (r: Rect) => inRect(r, tol) && !inRect([r[0] + tol, r[1] + tol, r[2] - 2 * tol, r[3] - 2 * tol]);
  const near = (pts: readonly Point[], o: number) => pts.some((q, j) => distToSegment(p, j ? pts[j - 1] : q, q) <= o);
  for (let i = drawn.length - 1; i >= 0; i--) {
    const d = drawn[i];
    if (!d) continue;
    const hit =
      d.kind === "number" || d.kind === "letter"
        ? Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) <= half + tol
        : d.kind === "text"
          ? inRect(textBox(i) ?? [d.at[0] - half, d.at[1] - half, 2 * half, 2 * half], tol)
          : d.kind === "box"
            ? nearEdge(d.rect)
            : d.kind === "redact"
              ? inRect(d.rect)
              : d.kind === "focus"
                ? d.regions.some(nearEdge)
                : d.kind === "arrow"
                  ? near(arrowLine(d.points, d.smooth), tol + markMetrics(scale).line)
                  : d.kind === "pen"
                    ? near(d.points, tol + penWidth(d.size, scale) / 2)
                    : false;
    if (hit) return i;
  }
  return -1;
}

export { moveMark };

/** The marks list's rows: each mark, but three or more pen strokes in a row folded into one line (`from` to `to`, the
 *  indexes of the first and one past the last). */
export type Row = { at: number } | { from: number; to: number };
export function foldRuns(marks: readonly Mark[], min = 3): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < marks.length; ) {
    let j = i;
    while (marks[i].kind === "pen" && j < marks.length && marks[j].kind === "pen") j++;
    if (j - i >= min) {
      rows.push({ from: i, to: j });
      i = j;
    } else rows.push({ at: i++ });
  }
  return rows;
}

/** The marks in another order: those at `which` together, in the order they had, before the one now at `before`
 *  (`marks.length`: last). Each entry is the index a mark had. */
export function orderWith(count: number, which: readonly number[], before: number): number[] {
  const all = Array.from({ length: count }, (_, i) => i);
  const moved = all.filter((i) => which.includes(i));
  const rest = all.filter((i) => !which.includes(i));
  const at = rest.filter((i) => i < before).length;
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

/** What places a mark, apart from its words and look: two marks with the same are drawn in the same place. */
const placing = (m: Mark) =>
  JSON.stringify([m.kind, m.on, m.from, m.to, m.place, m.side, m.dx, m.dy, m.at, m.rect, m.regions, m.points]);

/** Where each of `marks` was last drawn, from `drawn` as it was taken of the marks `then`: a mark is known by what
 *  places it, so one deleted or put elsewhere in the list doesn't hand its place to another. */
export function lastOf(marks: readonly Mark[], then: readonly Mark[], drawn: readonly (Drawn | undefined)[]) {
  const by = new Map(then.map((m, i) => [placing(m), drawn[i]]));
  return marks.map((m) => by.get(placing(m)));
}

/** Undo: every change pushes the state it replaced (the marks, or for a picture the marks and its turn). */
export type History<T = Mark[]> = { past: T[]; now: T };
export const history = <T = Mark[]>(now: T): History<T> => ({ past: [], now });
export const commit = <T = Mark[]>(h: History<T>, next: T): History<T> =>
  next === h.now ? h : { past: [...h.past, h.now].slice(-100), now: next };
export const undo = <T = Mark[]>(h: History<T>): History<T> =>
  h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1] } : h;

const NAMES: Record<Mark["kind"], string> = {
  pen: "Pen",
  focus: "Focus",
  number: "Number",
  letter: "Letter",
  arrow: "Arrow",
  box: "Box",
  text: "Text",
  redact: "Redact",
  crop: "Crop",
};

/** A mark's name in the list ("Number", "Text"). */
export const markName = (m: Mark) => NAMES[m.kind];

const where1 = (t: Target | Anchor | Anchor[] | undefined): string =>
  !t
    ? ""
    : Array.isArray(t) && typeof t[0] === "number"
      ? `at ${Math.round(t[0] as number)}, ${Math.round(t[1] as number)}`
      : Array.isArray(t)
        ? (t as Anchor[]).map((a) => describe(a)).join(" + ")
        : describe(t as Anchor);

/** What a mark is on, in the list's words: its anchor (`label "Files"`), or its pixels. */
export function markWhere(m: Mark): string {
  if (m.on) return where1(m.on as Anchor | Anchor[]) + (m.kind === "text" && m.side ? `, ${m.side}` : "");
  if (m.from && m.to) return `${where1(m.from)} → ${where1(m.to)}`;
  if (m.at) return where1(m.at);
  if (m.rect) return `area ${m.rect.map(Math.round).join(", ")}`;
  if (m.regions) return `${m.regions.length} ${m.regions.length === 1 ? "area" : "areas"}`;
  if (m.kind === "pen") return `${m.color ?? "accent"}, ${m.size ?? PEN_SIZE}`;
  if (m.points) return `${where1(m.points[0])} → ${where1(m.points[m.points.length - 1])}`;
  return "";
}

/** A waiting mark kept where it was: the same mark in the pixels it had (`last`, as it was drawn), off its part. */
export function keepWhereItWas(m: Mark, last: Drawn): Mark {
  const { on: _on, from: _from, to: _to, via: _via, elbow: _elbow, place: _place, dx: _dx, dy: _dy, ...rest } = m;
  switch (last.kind) {
    case "number":
    case "letter":
      return { ...rest, at: last.at };
    case "text":
      return { ...rest, at: last.at, ...(last.side && { side: last.side }) };
    case "box":
    case "redact":
    case "crop":
      return { ...rest, rect: last.rect };
    case "focus":
      return { ...rest, regions: last.regions };
    case "arrow":
    case "pen":
      return { ...rest, points: last.points };
  }
}

/** A box, a focus, a redaction or a crop put on another part (Retake's "Put it on a part…"): its anchor replaced. */
export function putOnPart(m: Mark, part: Suggestion): Mark {
  const { at: _at, rect: _rect, regions: _regions, points: _points, ...rest } = m;
  return { ...rest, on: m.kind === "focus" ? [part.anchor] : part.anchor };
}

/** Why a mark waits, in words: `Its part is gone: label "Files" is not on the window now.` */
export const waitingWhy = (missing: readonly Anchor[]) =>
  `Its part is gone: ${missing.map((a) => describe(a)).join(" and ")} ${missing.length > 1 ? "are" : "is"} not in the window now.`;
