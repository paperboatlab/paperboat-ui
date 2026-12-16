// The annotate editor's pure half (AnnotateEditor.tsx draws it), moved from Shots' editor (web/editor.js): the tools
// and their keys, the part under the pointer, where a click or a drag puts a mark, undo, and what Retake does with a
// mark whose part is gone. Marks are a scene's (scene.ts): on a part of the app when there is one under the pointer,
// in pixels when the pointer drags or is on nothing. Every function returns new marks, so undo keeps the old ones.
import { describe, type Anchor, type Place, type Point, type Rect, type Suggestion } from "./anchor.ts";
import { markMetrics, MARK_SCALE, penWidth } from "./marksModel.ts";
import { distToSegment, simplify, strokePoints } from "./pen.ts";
import type { Drawn } from "./resolve.ts";
import type { Mark, PenSize, Target } from "./scene.ts";
import { moveMark } from "./turn.ts";

export type Tool = "select" | "focus" | "number" | "letter" | "arrow" | "box" | "text" | "redact" | "crop" | "pen";

/** What the editor opens: a screenshot of an app (its parts are looked up, a click marks one) or a picture (every mark is
 *  placed by hand). The editor's one difference: how a press, a drag and a release become a mark (`place`), and the
 *  words that go with it. */
export type Mode = "parts" | "freehand";

/** The tool strip, in order, with Shots' keys; `hint` is what a click does over a screenshot's parts. */
export const TOOLS: readonly { id: Tool; label: string; key: string; hint: string }[] = [
  { id: "select", label: "Select", key: "V", hint: "Pick a mark to edit it; a pen stroke can be dragged to move it" },
  {
    id: "focus",
    label: "Focus",
    key: "F",
    hint: "Click a part to keep it lit (more clicks add parts); drag for an area",
  },
  { id: "number", label: "Number", key: "N", hint: "Click a part to number it; the number goes on the nearest corner" },
  { id: "letter", label: "Letter", key: "L", hint: "Click a part to letter it" },
  { id: "arrow", label: "Arrow", key: "A", hint: "Click where the arrow starts, then where it points" },
  { id: "box", label: "Box", key: "B", hint: "Click a part to box it; drag for an area" },
  { id: "text", label: "Text", key: "T", hint: "Click a part to put a callout beside it" },
  { id: "redact", label: "Redact", key: "R", hint: "Click a part to hide it; drag for an area" },
  { id: "crop", label: "Crop", key: "C", hint: "Click a part to cut the image to it; drag for an area" },
  { id: "pen", label: "Pen", key: "P", hint: "Draw freehand" },
];

const CLICK = "Click to put it there",
  AREA = "Drag to draw an area";
/** What the tools do over a picture, where nothing is a part. */
const FREE: Record<Tool, string> = {
  select: "Pick a mark; drag it to move it",
  focus: AREA,
  number: CLICK,
  letter: CLICK,
  arrow: "Drag to draw an arrow: it follows your path",
  box: AREA,
  text: CLICK,
  redact: AREA,
  crop: "Drag to draw the crop; the handles and arrow keys fine-tune it",
  pen: "Draw freehand",
};

/** A tool's hint in the words of the mode. */
export const toolHint = (mode: Mode, tool: Tool) =>
  mode === "parts" ? (TOOLS.find((t) => t.id === tool)?.hint ?? "") : FREE[tool];

/** The marks list's words while it is empty. */
export const emptyNote = (mode: Mode) =>
  mode === "parts"
    ? "No marks yet. Pick a tool, then click a part of the screenshot: its name shows under the pointer."
    : "No marks yet. Pick a tool, then draw on the picture.";

/** Whether the part under the pointer shows (its ring and name) and a click is put on it: over a screenshot, for the tools
 *  that mark a part; never on a picture, and never for the pen, which is by hand. */
export const hoversParts = (mode: Mode, tool: Tool) => mode === "parts" && tool !== "select" && tool !== "pen";

/** A picture's marks are drawn at the Large scale, and larger when the picture is, so they keep their size against it. */
export const markScaleFor = (mode: Mode, size: readonly [number, number]) =>
  mode === "parts" ? MARK_SCALE : MARK_SCALE * Math.max(1, Math.max(size[0], size[1]) / 1000);

/** The tool a key picks (V, F, N…), or none. */
export const toolForKey = (key: string): Tool | undefined => TOOLS.find((t) => t.key === key.toUpperCase())?.id;

const inside = (p: Point, r: Rect) => p[0] >= r[0] && p[1] >= r[1] && p[0] <= r[0] + r[2] && p[1] <= r[1] + r[3];

/** The part under the pointer: the smallest one holding the point (a button before the panel round it), or none. */
export function partAt(parts: readonly Suggestion[], p: Point): Suggestion | null {
  return (
    parts.filter((s) => inside(p, s.rect)).sort((a, b) => a.rect[2] * a.rect[3] - b.rect[2] * b.rect[3])[0] ?? null
  );
}

/** The corner or side of `r` nearest the point (the middle quarter of each way is its centre or a side). */
export function nearestPlace(p: Point, r: Rect): Place {
  const fx = (p[0] - r[0]) / (r[2] || 1),
    fy = (p[1] - r[1]) / (r[3] || 1);
  const h = fx < 0.25 ? "left" : fx > 0.75 ? "right" : "",
    v = fy < 0.25 ? "top" : fy > 0.75 ? "bottom" : "";
  return (v && h ? `${v}-${h}` : v || h || "center") as Place;
}

/** The next number (one more than the highest) or the next letter not taken. */
export function nextLabel(marks: readonly Mark[], kind: "number" | "letter"): string | number {
  const used = marks.filter((m) => m.kind === kind).map((m) => m.n);
  if (kind === "number") return Math.max(0, ...used.map(Number).filter(Number.isFinite)) + 1;
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") if (!used.includes(c)) return c;
  return "Z";
}

/** What a click or a drag did: the marks after it, the mark to select (-1 none), an arrow waiting for its end, a note. */
export type Placing = { marks: Mark[]; select: number; arrowFrom: Target | null; note?: string };

/** A drag of more than this many pixels marks an area in pixels; less is a click. */
export const DRAG_PX = 4;

/**
 * What the tool does with a press at `p0` let go at `p1` (image pixels), over the parts the capture found. A click on a
 * part anchors the mark on it; a drag, or a click on nothing, marks pixels. An arrow takes two clicks: the first gives
 * `arrowFrom`, the second the mark.
 */
export function placeMark(
  marks: readonly Mark[],
  tool: Tool,
  p0: Point,
  p1: Point,
  parts: readonly Suggestion[],
  arrowFrom: Target | null = null,
): Placing {
  const drag = Math.abs(p1[0] - p0[0]) > DRAG_PX || Math.abs(p1[1] - p0[1]) > DRAG_PX;
  const rect: Rect = [Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1])];
  const hit = drag ? null : partAt(parts, p0);
  const add = (m: Mark): Placing => ({ marks: [...marks, m], select: marks.length, arrowFrom: null });
  const none = (note: string): Placing => ({ marks: [...marks], select: -1, arrowFrom: null, note });
  switch (tool) {
    case "select":
    case "pen":
      return { marks: [...marks], select: -1, arrowFrom: null };
    case "number":
    case "letter": {
      const m: Mark = { kind: tool, n: nextLabel(marks, tool) };
      return add(hit ? { ...m, on: hit.anchor, place: nearestPlace(p0, hit.rect) } : { ...m, at: p0 });
    }
    case "text":
      return add(
        hit
          ? { kind: "text", on: hit.anchor, side: "right", text: "Callout" }
          : { kind: "text", at: p0, text: "Callout" },
      );
    case "box":
    case "redact":
    case "crop":
      if (!hit && !drag) return none("Nothing to anchor on here: drag to mark an area");
      return add(hit ? { kind: tool, on: hit.anchor } : { kind: tool, rect });
    case "focus": {
      if (!hit && !drag) return none("Nothing to anchor on here: drag to mark an area");
      const i = marks.findIndex((m) => m.kind === "focus" && (hit ? "on" in m : "regions" in m));
      if (i < 0) return add(hit ? { kind: "focus", on: [hit.anchor] } : { kind: "focus", regions: [rect] });
      const f = marks[i];
      const grown: Mark = hit
        ? { ...f, on: [...(Array.isArray(f.on) ? f.on : f.on ? [f.on] : []), hit.anchor] }
        : { ...f, regions: [...(f.regions ?? []), rect] };
      return { marks: marks.map((m, j) => (j === i ? grown : m)), select: i, arrowFrom: null };
    }
    case "arrow": {
      const end: Target = hit ? { ...hit.anchor, place: nearestPlace(p0, hit.rect) } : p0;
      if (!arrowFrom)
        return { marks: [...marks], select: -1, arrowFrom: end, note: "Now click where the arrow points" };
      return add({ kind: "arrow", from: arrowFrom, to: hit ? { ...hit.anchor } : p0 });
    }
  }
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

/** What a gesture needs besides the marks: `path` is every point the pointer went through, press to release. */
export type Gesture = {
  parts: readonly Suggestion[];
  arrowFrom: Target | null;
  pen: Pen;
  /** Image pixels in one screen pixel: how coarse a hand's wobble is. */
  px: number;
  /** The picture's size, which a hand-drawn crop stays inside. */
  size: [number, number];
};

/** The marks with the crop set to `rect` (null: none): the last crop mark replaced where it is, so the list keeps its
 *  order; a crop of the whole image is no crop. */
export function setCrop(marks: readonly Mark[], rect: Rect | null, size: readonly [number, number]): Mark[] {
  const whole = !rect || (rect[0] <= 0 && rect[1] <= 0 && rect[2] >= size[0] && rect[3] >= size[1]);
  const last = marks.map((m) => m.kind).lastIndexOf("crop");
  if (whole) return marks.filter((m) => m.kind !== "crop");
  const crop: Mark = { kind: "crop", rect: rect.map(Math.round) as Rect };
  return last < 0
    ? [...marks, crop]
    : marks.map((m, i) => (i === last ? crop : m)).filter((m, i) => m.kind !== "crop" || i === last);
}

/** Freehand: a picture has no parts, so each mark is where the hand puts it, and placeMark with none to look up does the
 *  rest (a click puts a number, a letter or a text there, a drag draws a box, focus or redact area). Here the crop stays
 *  inside the picture and replaces the last, and an arrow follows the path drawn, smoothed: a straight drag is a straight
 *  arrow, a bent one keeps its turns for the pen's curve to round. */
function placeFree(marks: readonly Mark[], tool: Tool, path: readonly Point[], g: Gesture): Placing {
  const [p0, p1] = [path[0], path[path.length - 1]];
  const dragged = path.some((q) => Math.abs(q[0] - p0[0]) > DRAG_PX || Math.abs(q[1] - p0[1]) > DRAG_PX);
  if (tool === "arrow") {
    if (!dragged) return { marks: [...marks], select: -1, arrowFrom: null, note: "Drag to draw an arrow" };
    const line = simplify(path, 8 * g.px);
    const arrow: Mark = {
      kind: "arrow",
      points: line.length < 3 ? line : strokePoints(path, 2.5 * g.px),
      smooth: true,
    };
    return { marks: [...marks, arrow], select: marks.length, arrowFrom: null };
  }
  if (tool === "crop" && dragged) {
    const edge = (a: number, b: number, max: number) =>
      [a, b].map((v) => Math.max(0, Math.min(max, v))).sort((x, y) => x - y);
    const [x0, x1] = edge(p0[0], p1[0], g.size[0]),
      [y0, y1] = edge(p0[1], p1[1], g.size[1]);
    const next = setCrop(marks, [x0, y0, x1 - x0, y1 - y0], g.size);
    return { marks: next, select: next.findIndex((m) => m.kind === "crop"), arrowFrom: null };
  }
  const r = placeMark(marks, tool, p0, p1, [], null);
  return r.note ? { ...r, note: AREA } : r;
}

/**
 * What a press, a drag and a release do, in the mode: the one place a screenshot and a picture differ. `path` is the
 * pointer's points from the press to the release. The pen is by hand in both.
 */
export function place(mode: Mode, marks: readonly Mark[], tool: Tool, path: readonly Point[], g: Gesture): Placing {
  if (tool === "pen") {
    // a new stroke is not selected: the pen's colour and size are for the next one, not this one
    const m: Mark = { kind: "pen", points: strokePoints(path, 0.8 * g.px), ...penStyle(g.pen) };
    return { marks: [...marks, m], select: -1, arrowFrom: null };
  }
  if (mode === "parts") return placeMark(marks, tool, path[0], path[path.length - 1], g.parts, g.arrowFrom);
  return placeFree(marks, tool, path, g);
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
                  ? near(d.points, tol + markMetrics(scale).line)
                  : d.kind === "pen"
                    ? near(d.points, tol + penWidth(d.size, scale) / 2)
                    : false;
    if (hit) return i;
  }
  return -1;
}

export { moveMark };

/** Whether a mark can be dragged to another place with Select: all of a picture's marks (they are pixels), and a pen
 *  stroke on a screenshot too; its other marks are on parts of the app, and keep their place on them. */
export const canMove = (mode: Mode, kind?: Mark["kind"]) => mode === "freehand" || kind === "pen";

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
  if (m.points) return `${m.points.length} points`;
  return "";
}

/** A waiting mark kept where it was: the same mark in the pixels it had (`last`, as it was drawn), off its part. */
export function keepWhereItWas(m: Mark, last: Drawn): Mark {
  const { on: _on, from: _from, to: _to, place: _place, dx: _dx, dy: _dy, ...rest } = m;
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

/** A mark put on another part (Retake's "Put it on a part…", or the list's): its anchor replaced, its place kept. */
export function putOnPart(m: Mark, part: Suggestion): Mark {
  const { at: _at, rect: _rect, regions: _regions, points: _points, ...rest } = m;
  if (m.kind === "arrow") return { ...rest, to: { ...part.anchor } };
  if (m.kind === "focus") return { ...rest, on: [part.anchor] };
  return { ...rest, on: part.anchor };
}

/** Why a mark waits, in words: `Its part is gone: label "Files" is not on the window now.` */
export const waitingWhy = (missing: readonly Anchor[]) =>
  `Its part is gone: ${missing.map((a) => describe(a)).join(" and ")} ${missing.length > 1 ? "are" : "is"} not in the window now.`;
