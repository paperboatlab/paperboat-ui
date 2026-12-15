// The annotate editor's pure half (AnnotateEditor.tsx draws it), moved from Shots' editor (web/editor.js): the tools
// and their keys, the part under the pointer, where a click or a drag puts a mark, undo, and what Retake does with a
// mark whose part is gone. Marks are a scene's (scene.ts): on a part of the app when there is one under the pointer,
// in pixels when the pointer drags or is on nothing. Every function returns new marks, so undo keeps the old ones.
import { describe, type Anchor, type Place, type Point, type Rect, type Suggestion } from "./anchor.ts";
import { markMetrics, MARK_SCALE } from "./marksModel.ts";
import { distToSegment, simplify, strokePoints } from "./pen.ts";
import type { Drawn } from "./resolve.ts";
import type { Mark, PenColor, PenSize, Target } from "./scene.ts";
import { moveMark } from "./turn.ts";

export type Tool = "select" | "focus" | "number" | "letter" | "arrow" | "box" | "text" | "redact" | "crop" | "pen";

/** What the editor opens: a screenshot of an app (its parts are looked up, a click marks one) or a picture (every mark is
 *  placed by hand). The editor's one difference: how a press, a drag and a release become a mark (`place`), and the
 *  words that go with it. */
export type Mode = "parts" | "freehand";

/** The tool strip, in order, with Shots' keys. `hint` is for a screenshot's parts, `free` for a picture. */
export const TOOLS: readonly { id: Tool; label: string; key: string; hint: string; free: string }[] = [
  { id: "select", label: "Select", key: "V", hint: "Pick a mark to edit it", free: "Pick a mark; drag it to move it" },
  {
    id: "focus",
    label: "Focus",
    key: "F",
    hint: "Click a part to keep it lit (more clicks add parts); drag for an area",
    free: "Drag an area to keep it lit (more drags add areas)",
  },
  {
    id: "number",
    label: "Number",
    key: "N",
    hint: "Click a part to number it; the number goes on the nearest corner",
    free: "Click to put the next number there",
  },
  {
    id: "letter",
    label: "Letter",
    key: "L",
    hint: "Click a part to letter it",
    free: "Click to put the next letter there",
  },
  {
    id: "arrow",
    label: "Arrow",
    key: "A",
    hint: "Click where the arrow starts, then where it points",
    free: "Drag to draw an arrow: it follows your path, smoothed",
  },
  { id: "box", label: "Box", key: "B", hint: "Click a part to box it; drag for an area", free: "Drag to draw a box" },
  {
    id: "text",
    label: "Text",
    key: "T",
    hint: "Click a part to put a callout beside it",
    free: "Click to put a text there",
  },
  {
    id: "redact",
    label: "Redact",
    key: "R",
    hint: "Click a part to hide it; drag for an area",
    free: "Drag to hide an area",
  },
  {
    id: "crop",
    label: "Crop",
    key: "C",
    hint: "Click a part to cut the image to it; drag for an area",
    free: "Drag to cut the picture to an area; the handles and arrow keys fine-tune it",
  },
  { id: "pen", label: "Pen", key: "P", hint: "Draw freehand", free: "Draw freehand" },
];

/** A tool's hint in the words of the mode. */
export const toolHint = (mode: Mode, tool: Tool) => {
  const t = TOOLS.find((x) => x.id === tool);
  return (mode === "parts" ? t?.hint : t?.free) ?? "";
};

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

/** The pen's colour and size, kept by the editor and written on each stroke (the accent and medium are the default, and
 *  are not written). */
export type Pen = { color: PenColor; size: PenSize };
export const PEN: Pen = { color: "accent", size: "medium" };
const penStyle = (pen: Pen): Partial<Pen> => ({
  ...(pen.color !== PEN.color && { color: pen.color }),
  ...(pen.size !== PEN.size && { size: pen.size }),
});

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

const bounds = (path: readonly Point[]): Rect => {
  const xs = path.map((p) => p[0]),
    ys = path.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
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

/** Freehand: a picture has no parts, so each mark is where the hand puts it. A click puts a number, a letter or a text
 *  there; a drag draws a box, a focus, a redact or the crop as an area, an arrow along the path (smoothed to a few points:
 *  a straight drag is a straight arrow), a pen stroke as it goes. */
function placeFree(marks: readonly Mark[], tool: Tool, path: readonly Point[], g: Gesture): Placing {
  const p0 = path[0],
    [x, y, w, h] = bounds(path);
  const drag = w > DRAG_PX || h > DRAG_PX;
  const add = (m: Mark): Placing => ({ marks: [...marks, m], select: marks.length, arrowFrom: null });
  const none = (note: string): Placing => ({ marks: [...marks], select: -1, arrowFrom: null, note });
  switch (tool) {
    case "number":
    case "letter":
      return add({ kind: tool, n: nextLabel(marks, tool), at: p0 });
    case "text":
      return add({ kind: "text", at: p0, text: "Callout" });
    case "box":
    case "redact":
      return drag ? add({ kind: tool, rect: [x, y, w, h] }) : none("Drag to draw an area");
    case "crop": {
      if (!drag) return none("Drag to draw an area");
      const x1 = Math.max(0, x),
        y1 = Math.max(0, y);
      const r: Rect = [x1, y1, Math.min(g.size[0], x + w) - x1, Math.min(g.size[1], y + h) - y1];
      const next = setCrop(marks, r, g.size);
      return { marks: next, select: next.findIndex((m) => m.kind === "crop"), arrowFrom: null };
    }
    case "focus": {
      if (!drag) return none("Drag to draw an area");
      const i = marks.findIndex((m) => m.kind === "focus");
      if (i < 0) return add({ kind: "focus", regions: [[x, y, w, h]] });
      const grown = { ...marks[i], regions: [...(marks[i].regions ?? []), [x, y, w, h] as Rect] };
      return { marks: marks.map((m, j) => (j === i ? grown : m)), select: i, arrowFrom: null };
    }
    case "arrow": {
      if (!drag) return none("Drag to draw an arrow");
      // within a hand's wobble of the straight line: straight; else the path's turns, which the arrow's rounded bends smooth
      const line = simplify(path, 8 * g.px);
      return add({ kind: "arrow", points: line.length < 3 ? line : strokePoints(path, 2.5 * g.px) });
    }
    default:
      return { marks: [...marks], select: -1, arrowFrom: null };
  }
}

/**
 * What a press, a drag and a release do, in the mode: the one place a screenshot and a picture differ. `path` is the
 * pointer's points from the press to the release. The pen is by hand in both.
 */
export function place(mode: Mode, marks: readonly Mark[], tool: Tool, path: readonly Point[], g: Gesture): Placing {
  if (tool === "pen") {
    const m: Mark = { kind: "pen", points: strokePoints(path, 0.8 * g.px), ...penStyle(g.pen) };
    return { marks: [...marks, m], select: marks.length, arrowFrom: null };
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
                    ? near(d.points, tol + penWidth(d, scale) / 2)
                    : false;
    if (hit) return i;
  }
  return -1;
}

const penWidth = (d: { size?: PenSize }, scale: number) => {
  const m = markMetrics(scale);
  return d.size === "small" ? m.penSmall : d.size === "large" ? m.penLarge : m.penMedium;
};

export { moveMark };

/** Whether a mark can be dragged to another place with Select: a picture's marks are pixels; a screenshot's are on parts. */
export const canMove = (mode: Mode) => mode === "freehand";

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
