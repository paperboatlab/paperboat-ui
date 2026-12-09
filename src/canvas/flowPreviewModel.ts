// What FlowPreview draws for a flow file's graph, or one part of it (paperboat-ui#163): pure, no React Flow. A flow
// file has no block catalogue, so a block shows its type and id, and its ports are the ones its wires use (inputs
// left, outputs right), 16px apart on a plate as tall as they need (ports.ts). A subsystem or story is one block (as
// Simplicial shows it from outside), a frame an outline round its blocks. Drawn at a part, the wires to the rest of
// the flow end in stubs that name the block.
import type { FlowFileGraph, FlowFileGroup } from "../flowfile.ts";
import { CELL } from "./icon.ts";
import { portOffset, sideLength } from "./ports.ts";

/** What each kind of group is called on its plate and in a part's name. */
export const GROUP_KIND: Record<FlowFileGroup["kind"], string> = {
  visual: "frame",
  subsystem: "subsystem",
  story: "story",
};

export type PreviewPlate = {
  id: string;
  type: string;
  label: string;
  group?: "subsystem" | "story";
  x: number;
  y: number;
  w: number;
  h: number;
  ins: string[];
  outs: string[];
};
export type PreviewWire = { from: [string, string]; to: [string, string]; step: boolean };
/** A wire that leaves the part: its end inside (`at`), which way, and the block outside (`block.port`). */
export type PreviewStub = { at: [string, string]; out: boolean; other: string };
export type PreviewFrame = { id: string; label: string; plates: string[] };
export type PreviewLayout = {
  plates: PreviewPlate[];
  wires: PreviewWire[];
  stubs: PreviewStub[];
  frames: PreviewFrame[];
};

// shortcut: a step wire is told by its source port's name, as Simplicial's step blocks name them; read the port's
// type from a block catalogue if the caller ever has one
const STEP_OUT = new Set(["next", "loop", "done"]);

/** The groups under `top` (by `parent`, itself included) and every block in them. */
function within(g: FlowFileGraph, top: FlowFileGroup): { groups: Set<string>; blocks: Set<string> } {
  const groups = new Set([top.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const x of g.groups ?? [])
      if (x.parent && groups.has(x.parent) && !groups.has(x.id)) {
        groups.add(x.id);
        grew = true;
      }
  }
  return { groups, blocks: new Set((g.groups ?? []).filter((x) => groups.has(x.id)).flatMap((x) => x.nodes)) };
}

/** What the preview draws for the flow, or for its part `scope`: plates at the flow's own places. */
export function previewLayout(g: FlowFileGraph, scope?: FlowFileGroup): PreviewLayout {
  const inn = scope ? within(g, scope) : null,
    isIn = (id: string) => !inn || inn.blocks.has(id);
  const groups = (g.groups ?? []).filter((x) => x.id !== scope?.id && (!inn || inn.groups.has(x.id)));
  // a subsystem or story is one block; nested ones fold into the outermost shown
  const folded = new Map<string, FlowFileGroup>();
  const level = (x: FlowFileGroup) => {
    let n = 0;
    for (let p = x.parent; p && n < 64; n++) p = (g.groups ?? []).find((y) => y.id === p)?.parent;
    return n;
  };
  for (const x of groups.filter((y) => y.kind !== "visual").sort((a, b) => level(b) - level(a))) {
    for (const id of within(g, x).blocks) folded.set(id, x);
  }
  const at = (id: string) => folded.get(id)?.id ?? id;
  const name = (id: string) => {
    const x = (g.groups ?? []).find((y) => y.kind !== "visual" && y.id !== scope?.id && y.nodes.includes(id));
    return x?.label ?? id;
  };
  const placed = (n: { pos?: [number, number] }, i: number): [number, number] =>
    n.pos ?? [(i % 6) * 160, Math.floor(i / 6) * 120]; // a starter graph may leave pos out
  const plates: PreviewPlate[] = [],
    seen = new Set<string>();
  g.nodes.forEach((n, i) => {
    if (!isIn(n.id)) return;
    const x = folded.get(n.id),
      [px, py] = placed(n, i);
    if (!x) plates.push({ id: n.id, type: n.type, label: n.id, x: px, y: py, w: CELL.w, h: 0, ins: [], outs: [] });
    else if (!seen.has(x.id)) {
      seen.add(x.id);
      plates.push({
        id: x.id,
        type: x.kind,
        label: x.label ?? x.id,
        group: x.kind as "subsystem" | "story",
        x: px,
        y: py,
        w: CELL.w,
        h: 0,
        ins: [],
        outs: [],
      });
    }
  });
  const by = new Map(plates.map((p) => [p.id, p]));
  const add = (l: string[], p: string) => {
    if (!l.includes(p)) l.push(p);
  };
  const wires: PreviewWire[] = [],
    stubs: PreviewStub[] = [];
  for (const e of g.edges) {
    const a = isIn(e.from[0]),
      b = isIn(e.to[0]);
    const from: [string, string] = [at(e.from[0]), e.from[1]],
      to: [string, string] = [at(e.to[0]), e.to[1]];
    if (a && b) {
      if (from[0] !== to[0] && by.has(from[0]) && by.has(to[0]))
        wires.push({ from, to, step: STEP_OUT.has(e.from[1]) });
    } else if (b && by.has(to[0])) stubs.push({ at: to, out: false, other: `${name(e.from[0])}.${e.from[1]}` });
    else if (a && by.has(from[0])) stubs.push({ at: from, out: true, other: `${name(e.to[0])}.${e.to[1]}` });
  }
  for (const w of wires) {
    add(by.get(w.from[0])!.outs, w.from[1]);
    add(by.get(w.to[0])!.ins, w.to[1]);
  }
  for (const s of stubs) add(s.out ? by.get(s.at[0])!.outs : by.get(s.at[0])!.ins, s.at[1]);
  for (const p of plates) p.h = sideLength(Math.max(p.ins.length, p.outs.length), CELL.h);
  const frames = groups
    .filter((x) => x.kind === "visual")
    .map((x) => ({
      id: x.id,
      label: x.label ?? x.id,
      plates: [...new Set([...within(g, x).blocks].filter(isIn).map(at))].filter((id) => by.has(id)),
    }))
    .filter((f) => f.plates.length);
  return { plates, wires, stubs, frames };
}

/** A port's offset from its plate's middle, down, for the `i`th of `n` on a side (the kit's port pitch). */
export const portFromMiddle = (i: number, n: number) => portOffset(n, i, 0);

/** How big plates draw at zoom `k`: as big as their names need (0.85), but never into a neighbour, and never
 *  smaller than the flow's own scale. A dense flow opens with small plates: zoom in to read them. */
export function plateScale(ps: { x: number; y: number; w: number; h: number }[], k: number, caption = 14): number {
  let most = 0.85;
  for (const a of ps)
    for (const b of ps) {
      if (a === b) continue;
      const dx = Math.abs(a.x - b.x),
        dy = Math.abs(a.y - b.y);
      if (dy < (a.h + b.h) / 2 && dx > 0) most = Math.min(most, (0.75 * k * dx) / ((a.w + b.w) / 2)); // side by side
      if (dx < (a.w + b.w) / 2 && dy > 0) most = Math.min(most, (k * dy - caption) / ((a.h + b.h) / 2)); // one above the other, a caption between
    }
  return Math.max(k, most);
}

/** A wire's path from an output port (ax, ay) to an input port (bx, by): across, down and across when the input is
 *  ahead; otherwise out, round under both by `under`, and in. */
export const previewWirePath = (ax: number, ay: number, bx: number, by: number, under: number) =>
  bx > ax + 4
    ? `M${ax} ${ay}H${(ax + bx) / 2}V${by}H${bx}`
    : `M${ax} ${ay}h8V${Math.max(ay, by) + under}H${bx - 8}V${by}H${bx}`;
