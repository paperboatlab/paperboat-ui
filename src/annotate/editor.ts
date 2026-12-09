// The annotate editor's pure half (AnnotateEditor.tsx draws it), moved from Shots' editor (web/editor.js): the tools
// and their keys, the part under the pointer, where a click or a drag puts a mark, undo, and what Retake does with a
// mark whose part is gone. Marks are a scene's (scene.ts): on a part of the app when there is one under the pointer,
// in pixels when the pointer drags or is on nothing. Every function returns new marks, so undo keeps the old ones.
import { describe, type Anchor, type Place, type Point, type Rect, type Suggestion } from "./anchor.ts";
import type { Drawn } from "./resolve.ts";
import type { Mark, Target } from "./scene.ts";

export type Tool = "select" | "focus" | "number" | "letter" | "arrow" | "box" | "text" | "redact" | "crop";

/** The tool strip, in order, with Shots' keys. */
export const TOOLS: readonly { id: Tool; label: string; key: string; hint: string }[] = [
  { id: "select", label: "Select", key: "V", hint: "Pick a mark to edit it" },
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
];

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

/** Undo for the marks: every change pushes the marks it replaced. */
export type History = { past: Mark[][]; now: Mark[] };
export const history = (now: Mark[]): History => ({ past: [], now });
export const commit = (h: History, next: Mark[]): History =>
  next === h.now ? h : { past: [...h.past, h.now].slice(-100), now: next };
export const undo = (h: History): History =>
  h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1] } : h;

const NAMES: Record<Mark["kind"], string> = {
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
