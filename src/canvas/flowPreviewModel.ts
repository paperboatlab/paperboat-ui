// What FlowPreview draws for a flow file's graph, or one part of it (paperboat-ui#163): pure, no React Flow. A flow
// file has no block catalogue, so a block shows its type and id, and its ports are the ones its wires use (inputs
// left, outputs right), 16px apart on a plate as tall as they need (ports.ts); a caller with a catalogue gives each
// block its own ports (`PreviewPorts`), drawn in their order even with no wire on them (a block alone on its docs page). A subsystem or story is one block (as
// Simplicial shows it from outside), a frame an outline round its blocks. Drawn at a part, the wires to the rest of
// the flow end in stubs that name the block. Its wires take the canvas's own routes (wireRouting.ts), round the plates
// and their names.
import type { FlowFileGraph, FlowFileGroup, FlowFileNode } from "../flowfile.ts";
import { CELL } from "./icon.ts";
import { portOffset, sideLength } from "./ports.ts";
import { type Obstacle, type Point, roundedPolyline, type RouteInput, routeWires } from "./wireRouting.ts";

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
/** A block's own ports, inputs and outputs in order, from a block catalogue the caller has; undefined: only the ports
 *  its wires use. */
export type PreviewPorts = (node: FlowFileNode) => { ins: string[]; outs: string[] } | undefined;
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

/** `g` with each subsystem or story linked from a `.pss` as one block of its own, its wires on it: the flow keeps none
 *  of its blocks, only the wires that reach them, a port each. */
function withLinked(g: FlowFileGraph): FlowFileGraph {
  const linked = (g.groups ?? []).filter((x) => x.source && x.kind !== "visual" && !x.nodes.length);
  if (!linked.length) return g;
  const end = ([id, port]: [string, string]): [string, string] => {
    const x = linked.find((y) => id.startsWith(`${y.id}/`));
    return x ? [x.id, id.slice(x.id.length + 1)] : [id, port];
  };
  return {
    ...g,
    nodes: [...g.nodes, ...linked.map((x) => ({ id: x.id, type: x.kind, pos: x.pos }))],
    edges: g.edges.map((e) => ({ ...e, from: end(e.from), to: end(e.to) })),
    groups: g.groups?.map((x) => (linked.includes(x) ? { ...x, nodes: [x.id] } : x)),
  };
}

/** What the preview draws for the flow, or for its part `scope`: plates at the flow's own places, with each block's
 *  own ports first when `ports` knows them. */
export function previewLayout(g: FlowFileGraph, scope?: FlowFileGroup, ports?: PreviewPorts): PreviewLayout {
  const flow = withLinked(g);
  const inn = scope ? within(flow, scope) : null,
    isIn = (id: string) => !inn || inn.blocks.has(id);
  const groups = (flow.groups ?? []).filter((x) => x.id !== scope?.id && (!inn || inn.groups.has(x.id)));
  // a subsystem or story is one block; nested ones fold into the outermost shown
  const folded = new Map<string, FlowFileGroup>();
  const level = (x: FlowFileGroup) => {
    let n = 0;
    for (let p = x.parent; p && n < 64; n++) p = (flow.groups ?? []).find((y) => y.id === p)?.parent;
    return n;
  };
  for (const x of groups.filter((y) => y.kind !== "visual").sort((a, b) => level(b) - level(a))) {
    for (const id of within(flow, x).blocks) folded.set(id, x);
  }
  const at = (id: string) => folded.get(id)?.id ?? id;
  const name = (id: string) => {
    const x = (flow.groups ?? []).find((y) => y.kind !== "visual" && y.id !== scope?.id && y.nodes.includes(id));
    return x?.label ?? id;
  };
  const placed = (n: { pos?: [number, number] }, i: number): [number, number] =>
    n.pos ?? [(i % 6) * 160, Math.floor(i / 6) * 120]; // a starter graph may leave pos out
  const plates: PreviewPlate[] = [],
    seen = new Set<string>();
  flow.nodes.forEach((n, i) => {
    if (!isIn(n.id)) return;
    const x = folded.get(n.id),
      [px, py] = placed(n, i);
    if (!x) {
      const own = ports?.(n);
      plates.push({
        id: n.id,
        type: n.type,
        label: n.id,
        x: px,
        y: py,
        w: CELL.w,
        h: 0,
        ins: [...(own?.ins ?? [])],
        outs: [...(own?.outs ?? [])],
      });
    } else if (!seen.has(x.id)) {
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
  for (const e of flow.edges) {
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
      plates: [...new Set([...within(flow, x).blocks].filter(isIn).map(at))].filter((id) => by.has(id)),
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

/** A plate placed on the sheet: its box (the plate, its caption under it), its type's size, and its ports' heights
 *  from the plate's top, in order. */
export type PlacedPlate = {
  plate: PreviewPlate;
  left: number;
  top: number;
  w: number;
  h: number;
  font: number;
  ins: number[];
  outs: number[];
};
/** The preview at a size: what FlowPreview places and `flowPreviewSvg` draws, so the two agree to the pixel. */
export type PreviewDrawing = {
  /** The sheet. */
  w: number;
  h: number;
  /** The flow's scale. */
  k: number;
  plates: PlacedPlate[];
  wires: { d: string; step: boolean; arrow?: string }[];
  /** A name of the rest of the flow and the dashed way to it from its ports (`d`). `x`: the ports' place across; `y`:
   *  the name's height; it is 48px right of `x` (out) or ends 40px left of it (in). */
  stubs: { d: string; x: number; y: number; out: boolean; other: string }[];
  frames: { id: string; label: string; left: number; top: number; w: number; h: number }[];
};

const CAPTION = 14;

/** What a block's name takes under its plate: a box centred on it, about 0.6 of the name's size a letter. */
function nameBox({ plate, left, top, w, h, font }: PlacedPlate) {
  const size = font * 1.05,
    width = plate.label.length * 0.6 * size;
  return { left: left + (w - width) / 2, top: top + h + 3, width, height: size * 1.3 };
}

/** Every wire's way between its two ports, by the canvas's router, so that a flow reads here as it does there: round the
 *  plates and through no name. The router works in the flow's own units, which its distances are made for: the plates and
 *  ports as drawn are taken back by the scale `k`, and its points come out at it. */
function wireRoutes(
  wires: PreviewWire[],
  plates: PlacedPlate[],
  port: (id: string, name: string, out: boolean) => [number, number],
  k: number,
): Point[][] {
  // to a hundredth: two ports level but for float noise stay level
  const units = (v: number) => Math.round((v / k) * 100) / 100;
  const box = (id: string, left: number, top: number, width: number, height: number): Obstacle => ({
    id,
    x: units(left),
    y: units(top),
    width: units(width),
    height: units(height),
  });
  const obstacles = plates.flatMap((p) => {
    const name = nameBox(p),
      id = p.plate.id;
    // the plate with what is under it, so that no wire passes between the two; and the name, which may be the wider
    return [
      box(id, p.left, p.top, p.w, name.top + name.height - p.top),
      box(`${id} name`, name.left, name.top, name.width, name.height),
    ];
  });
  const inputs = wires.map((w, i): RouteInput => {
    const [sx, sy] = port(w.from[0], w.from[1], true),
      [tx, ty] = port(w.to[0], w.to[1], false);
    return {
      id: String(i),
      source: w.from[0],
      sourceHandle: w.from[1],
      target: w.to[0],
      targetHandle: w.to[1],
      sx: units(sx),
      sy: units(sy),
      tx: units(tx),
      ty: units(ty),
      sourcePosition: "right",
      targetPosition: "left",
      step: w.step,
    };
  });
  const routes = routeWires(inputs, obstacles);
  return inputs.map((w) => routes.get(w.id)!.points.map(([x, y]): Point => [x * k, y * k]));
}

/** A stub's name on the screen, whatever the zoom: its height, and a letter's width (10px, mono). */
const NAME_LINE = 12,
  NAME_CHAR = 6.1;
type StubName = { x: number; y: number; out: boolean; other: string; ports: number[] };

/** The names of the wires that leave a part, so that each can be read: ports of one column that share a name share the
 *  one name, and names that would lie over each other stand one under the other, as near their ports as they go. */
function stubNames(ends: { x: number; y: number; out: boolean; other: string }[]): StubName[] {
  const names = new Map<string, StubName>();
  for (const e of ends) {
    const key = `${e.out} ${Math.round(e.x)} ${e.other}`,
      n = names.get(key);
    if (n) n.ports.push(e.y);
    else names.set(key, { ...e, ports: [e.y] });
  }
  for (const n of names.values()) n.y = n.ports.reduce((a, b) => a + b, 0) / n.ports.length;
  const span = (n: StubName) => {
    const w = NAME_CHAR * n.other.length;
    return n.out ? [n.x + 48, n.x + 48 + w] : [n.x - 40 - w, n.x - 40];
  };
  const meet = (a: StubName, b: StubName) => {
    const [al, ar] = span(a),
      [bl, br] = span(b);
    return al < br && bl < ar && Math.abs(a.y - b.y) < NAME_LINE - 0.01;
  };
  // names that meet become one column of names, centred on where each of them would stand
  const columns = [...names.values()].sort((a, b) => a.y - b.y).map((n) => ({ names: [n], wants: [n.y] }));
  const stack = (c: (typeof columns)[number]) => {
    const top = c.wants.reduce((sum, y, i) => sum + y - i * NAME_LINE, 0) / c.wants.length;
    c.names.forEach((n, i) => {
      n.y = top + i * NAME_LINE;
    });
  };
  for (let merged = true; merged; ) {
    merged = false;
    for (let i = 0; i < columns.length && !merged; i++)
      for (let j = i + 1; j < columns.length && !merged; j++) {
        const a = columns[i],
          b = columns[j];
        if (!a.names.some((x) => b.names.some((y) => meet(x, y)))) continue;
        const all = [...a.names, ...b.names].map((n, k) => ({ n, want: [...a.wants, ...b.wants][k] }));
        all.sort((x, y) => x.want - y.want);
        a.names = all.map((x) => x.n);
        a.wants = all.map((x) => x.want);
        columns.splice(j, 1);
        stack(a);
        merged = true;
      }
  }
  return [...names.values()];
}

/** The dashed way to each name from its ports, 36px long: straight where the name stands at its port, else up or down
 *  in a lane of its own, so that two signals are never read as one. */
function stubWays(names: StubName[]): string[] {
  const taken: { n: StubName; lane: number; lo: number; hi: number }[] = [];
  return names.map((n) => {
    const lo = Math.min(n.y, ...n.ports),
      hi = Math.max(n.y, ...n.ports),
      bends = hi - lo >= 1;
    let lane = 0;
    // one port's names share its lane: it is one signal
    const same = (m: StubName) => m.ports.join() === n.ports.join();
    const inUse = (l: number) =>
      taken.some(
        (t) => t.lane === l && t.n.out === n.out && t.n.x === n.x && !same(t.n) && t.lo < hi + 2 && lo < t.hi + 2,
      );
    while (bends && lane < 4 && inUse(lane)) lane++;
    if (bends) taken.push({ n, lane, lo, hi });
    const turn = (n.out ? 1 : -1) * (8 + 5 * lane),
      end = n.x + (n.out ? 36 : -36);
    if (!bends) return n.out ? `M${n.x} ${n.y}h36` : `M${end} ${n.y}H${n.x}`;
    if (n.ports.length === 1) return `M${n.x} ${n.ports[0]}h${turn}V${n.y}H${end}`;
    // several ports, one name: what they share is drawn once, or their dashes would fill each other in
    return `${n.ports.map((y) => `M${n.x} ${y}h${turn}`).join("")}M${n.x + turn} ${lo}V${hi}M${n.x + turn} ${n.y}H${end}`;
  });
}

/** Where everything of `l` goes on a sheet `width` wide, fitted to `maxHeight` at `zoom` 1. Blocks never shrink past
 *  what their names need (they are placed at the flow's scale, drawn at their own). Null when there is no block. */
export function previewDrawing(l: PreviewLayout, width: number, maxHeight: number, zoom = 1): PreviewDrawing | null {
  if (!l.plates.length) return null;
  // room on screen, whatever the zoom: a stub's name beside its port, a frame's title and a caption under a block
  const side = l.stubs.length ? 48 + 7.4 * Math.max(...l.stubs.map((x) => x.other.length)) : 24,
    over = 34,
    under = 30;
  const x0 = Math.min(...l.plates.map((p) => p.x)),
    y0 = Math.min(...l.plates.map((p) => p.y));
  const fw = Math.max(...l.plates.map((p) => p.x + p.w)) - x0,
    fh = Math.max(...l.plates.map((p) => p.y + p.h)) - y0;
  const fit = Math.min(1, (width - 2 * side) / fw, (maxHeight - over - under) / fh),
    k = fit * zoom,
    kp = plateScale(l.plates, k, CAPTION);
  let lift = 0; // what the stubs' names need above the sheet
  const X = (x: number) => (x - x0) * k + side,
    Y = (y: number) => (y - y0) * k + over + lift;
  const by = new Map(l.plates.map((p) => [p.id, p]));
  const mid = (p: PreviewPlate) => [X(p.x + p.w / 2), Y(p.y + p.h / 2)] as const;
  const port = (id: string, name: string, out: boolean): [number, number] => {
    const p = by.get(id)!,
      ports = out ? p.outs : p.ins,
      [cx, cy] = mid(p);
    return [cx + ((out ? 1 : -1) * (p.w * kp)) / 2, cy + portFromMiddle(ports.indexOf(name), ports.length) * kp];
  };
  const names = stubNames(
    l.stubs.map((s) => {
      const [x, y] = port(s.at[0], s.at[1], s.out);
      return { x, y, out: s.out, other: s.other };
    }),
  );
  lift = Math.ceil(Math.max(0, ...names.map((n) => NAME_LINE - n.y)));
  for (const n of names) {
    n.y += lift;
    n.ports = n.ports.map((y) => y + lift);
  }
  const w = Math.max(width - 2, Math.ceil(fw * k + 2 * side)),
    h = Math.ceil(fh * k + over + lift + under + ((kp - k) * Math.max(...l.plates.map((p) => p.h))) / 2);
  const frames = l.frames.map((f) => {
    const bs = f.plates.map((id) => {
      const p = by.get(id)!,
        [cx, cy] = mid(p);
      return [cx - (p.w * kp) / 2, cy - (p.h * kp) / 2, cx + (p.w * kp) / 2, cy + (p.h * kp) / 2 + 16];
    });
    const left = Math.min(...bs.map((b) => b[0])) - 10,
      top = Math.min(...bs.map((b) => b[1])) - 20;
    return {
      id: f.id,
      label: f.label,
      left,
      top,
      w: Math.max(...bs.map((b) => b[2])) + 10 - left,
      h: Math.max(...bs.map((b) => b[3])) + 4 - top,
    };
  });
  const plates = l.plates.map((p) => {
    const [cx, cy] = mid(p),
      pw = p.w * kp,
      ph = p.h * kp;
    const at = (ports: string[]) => ports.map((_, i) => ph / 2 + portFromMiddle(i, ports.length) * kp);
    return {
      plate: p,
      left: cx - pw / 2,
      top: cy - ph / 2,
      w: pw,
      h: ph,
      font: Math.max(5.5, 12 * kp),
      ins: at(p.ins),
      outs: at(p.outs),
    };
  });
  const routes = wireRoutes(l.wires, plates, port, k);
  // a wire may go round past the sheet: everything moves right and down by what it needs, and the sheet grows with it
  const reach = routes.flat(),
    dx = Math.max(0, Math.ceil(2 - Math.min(2, ...reach.map((q) => q[0])))),
    dy = Math.max(0, Math.ceil(2 - Math.min(2, ...reach.map((q) => q[1]))));
  for (const b of [...plates, ...frames]) {
    b.left += dx;
    b.top += dy;
  }
  for (const n of names) {
    n.x += dx;
    n.y += dy;
    n.ports = n.ports.map((y) => y + dy);
  }
  const ways = stubWays(names);
  const wires = l.wires.map((x, i) => {
    const way = routes[i].map(([px, py]): Point => [px + dx, py + dy]),
      [bx, by] = way[way.length - 1];
    return {
      d: roundedPolyline(way, 8 * k),
      step: x.step,
      ...(x.step ? { arrow: `M${bx - 6} ${by - 4}L${bx} ${by}L${bx - 6} ${by + 4}z` } : {}),
    };
  });
  return {
    w: Math.max(w, Math.ceil(Math.max(0, ...reach.map((q) => q[0])) + 2)) + dx,
    h:
      Math.max(
        h,
        Math.ceil(Math.max(0, ...reach.map((q) => q[1])) + 6),
        Math.ceil(Math.max(0, ...names.map((n) => n.y - dy + NAME_LINE))),
      ) + dy,
    k,
    plates,
    wires,
    stubs: names.map((n, i) => ({ d: ways[i], x: n.x, y: n.y, out: n.out, other: n.other })),
    frames,
  };
}
