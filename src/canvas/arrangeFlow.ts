// Arrange for a flow with a direction: where every block goes, whether it faces left and which side each port is on.
// The app says what it has on the canvas and only draws and saves the answer. Judged in this order: nothing on
// anything; no crossing where there is a way without one; the main path on one line; few bends. What stands as well
// already is left alone. It runs in a page, a worker or Node: no DOM, no React. arrangeOff.ts runs it off the page.
import {
  layoutFlow,
  moveUpright,
  plateHeight,
  type LayoutBlock,
  type LayoutGaps,
  type Upright,
} from "./arrangeLayout.ts";
import { placeApart } from "./graphLayout.ts";
import { PLATE_BORDER, portOffset } from "./ports.ts";
import { routeWires, scoreWireRoutes, type Obstacle, type Point, type RouteInput, type Side } from "./wireRouting.ts";

/** A port as drawn: its side, and where its wire ends, from the block's top left. */
export type ArrangePort = { id: string; dir: "in" | "out"; side: Side; x: number; y: number };

export type ArrangeBlock = {
  id: string;
  /** Where the block stands and how large it is, its name included. */
  x: number;
  y: number;
  width: number;
  height: number;
  ports: readonly ArrangePort[];
  /**
   * The plate at the top of the box, its side ports spaced on it as CompactBlock spaces them: its size now, and the
   * least height it has with few ports. Only a block with a plate can have a port moved.
   */
  plate?: { width: number; height: number; least: number };
  /** Whether it faces left now: its ports the other way round. */
  turned?: boolean;
  /** Arrange may face it either way: left on a way back, right everywhere else. */
  turns?: boolean;
  /**
   * Inputs that may leave the left side for the top or bottom (a sum's, an integrator's reset). Leave out a port
   * that a person has put where it is.
   */
  movable?: readonly string[];
  /** A sum: the path's own wire is its input with the most behind it. */
  sum?: boolean;
  /** What comes back into a movable input enters from the left all the same: an integrator's reset. */
  backStays?: boolean;
  /** A step of a program: a loop through it is the loop's body and reads forward. */
  step?: boolean;
  /** A subsystem's own In (the first column) or Out (the last). */
  pin?: "first" | "last";
};

export type ArrangeWire = {
  source: string;
  sourceHandle: string;
  target: string;
  targetHandle: string;
  step?: boolean;
  /** Corners a person dragged: the drawing as it is, is judged with them. */
  bends?: readonly Point[];
};

/** A frame and what stands in it, blocks and other frames by id. It is arranged inside first, then as one block. */
export type ArrangeFrame = {
  id: string;
  nodes: readonly string[];
  x: number;
  y: number;
  width: number;
  height: number;
  /** The room its name needs, and the least height. */
  minWidth?: number;
  minHeight?: number;
};

/** One level of a flow: the blocks on the canvas, the wires between their ports, the frames. */
export type ArrangeDrawing = {
  blocks: readonly ArrangeBlock[];
  wires: readonly ArrangeWire[];
  frames?: readonly ArrangeFrame[];
};

/** An app's own room: between blocks, inside a frame and under its head. */
export type ArrangeMetrics = Partial<LayoutGaps & { framePad: number; frameHead: number }>;

export type ArrangedBlock = {
  x: number;
  y: number;
  turned: boolean;
  /** Every port by side, in the order drawn: given where the block was turned or a port moved. */
  sides?: Partial<Record<Side, string[]>>;
};

export type Arranged = {
  blocks: Map<string, ArrangedBlock>;
  frames: Map<string, { x: number; y: number; width: number; height: number }>;
};

const METRICS = { columnGap: 64, rowGap: 32, track: 16, framePad: 24, frameHead: 34 };
type Metrics = typeof METRICS;

/**
 * How much is tried before a flow counts as very large: each block with a port that may move is one more layout and
 * routing of the whole flow, so this is the number of those blocks times all the blocks and wires. A very large flow
 * moves no port. The work is off the page; at 4,000 the whole of it stays near a second.
 */
const TRIED = 4000;
/** A drawing with more blocks and wires than this is not routed to be compared where its wires are plainly a tangle. */
const LARGE = 300;

type Placing = { x: number; y: number; turned: boolean; moved?: Record<string, Upright> };
type Rect = { x: number; y: number; width: number; height: number };
type Placement = { blocks: Map<string, Placing>; frames: Map<string, Rect> };
type Link = { from: string; fromPort: string; to: string; toPort: string };

const MIRROR: Record<Side, Side> = { left: "right", right: "left", top: "top", bottom: "bottom" };
const snap = (v: number) => Math.round(v / 8) * 8;

/** The block as the app would draw it facing `turned`, with the ports of `moved` on top or bottom. */
function drawn(b: ArrangeBlock, turned: boolean, moved?: Record<string, Upright>) {
  const plateWidth = b.plate?.width ?? b.width;
  const left = b.ports.find((p) => p.side === "left");
  const right = b.ports.find((p) => p.side === "right");
  // where the plate starts in the box: under a name wider than it, it stands in the middle
  const plateX = left
    ? left.x - PLATE_BORDER
    : right
      ? right.x + PLATE_BORDER - plateWidth
      : (b.width - plateWidth) / 2;
  let ports = b.ports.map((p) => ({ ...p }));
  if (turned !== !!b.turned)
    ports = ports.map((p) => ({ ...p, x: 2 * plateX + plateWidth - p.x, side: MIRROR[p.side] }));
  const going = ports.filter((p) => p.dir === "in" && moved?.[p.id] && moved[p.id] !== p.side);
  if (!going.length || !b.plate) return { height: b.height, ports };
  // the ones that go join their new side after what is there, the lowest of them first
  const order = new Map(ports.map((p) => [p, p.side === "left" || p.side === "right" ? p.y : p.x]));
  [...going]
    .sort((a, c) => c.y - a.y || c.x - a.x)
    .forEach((p, i) => {
      order.set(p, 1e6 + i);
      p.side = moved![p.id];
    });
  const on = (side: Side) => ports.filter((p) => p.side === side).sort((a, c) => order.get(a)! - order.get(c)!);
  const height = plateHeight(Math.max(on("left").length, on("right").length), b.plate.least);
  for (const side of ["left", "right", "top", "bottom"] as const) {
    const list = on(side);
    const sideways = side === "left" || side === "right";
    list.forEach((p, i) => {
      const at = PLATE_BORDER + portOffset(list.length, i, (sideways ? height : plateWidth) - 2 * PLATE_BORDER);
      p.x = sideways ? plateX + (side === "left" ? PLATE_BORDER : plateWidth - PLATE_BORDER) : plateX + at;
      p.y = sideways ? at : side === "top" ? PLATE_BORDER : height - PLATE_BORDER;
    });
  }
  return { height: b.height + height - b.plate.height, ports };
}

/** A block as the layout reads it, with `allowed` to move a port and `fixed` already moved. */
function layoutBlock(b: ArrangeBlock, allowed: boolean, fixed: Record<string, Upright> | undefined): LayoutBlock {
  const block: LayoutBlock = {
    id: b.id,
    x: b.x,
    y: b.y,
    w: b.width,
    h: b.height,
    ports: b.ports.map((p) => ({
      id: p.id,
      dir: p.dir,
      y: p.y,
      upright: p.side === "top" || p.side === "bottom" ? p.side : undefined,
    })),
    plate: b.plate && { height: b.plate.height, least: b.plate.least },
    turns: b.turns,
    step: b.step,
    backStays: b.backStays,
    pin: b.pin,
    sum: allowed && b.sum,
  };
  if (fixed) for (const [port, to] of Object.entries(fixed)) moveUpright(block, port, to);
  else if (allowed) {
    block.aside = b.movable?.filter((id) => block.ports.some((p) => p.id === id && p.dir === "in" && !p.upright));
    block.moves = b.sum;
  }
  return block;
}

/** One level: each graph laid out by itself and kept among the others as they stood. */
function layoutLevel(members: LayoutBlock[], links: Link[], gaps: LayoutGaps): Map<string, Placing> {
  const own = links.filter((l) => l.from !== l.to);
  const one = (blocks: LayoutBlock[]) => {
    const ids = new Set(blocks.map((b) => b.id));
    return layoutFlow(
      blocks,
      own.filter((l) => ids.has(l.from) && ids.has(l.to)),
      gaps,
    );
  };
  if (members.some((b) => b.pin)) return one(members);
  const byId = new Map(members.map((b) => [b.id, b]));
  const placed = new Map<string, Placing>();
  const apart = placeApart(
    members.map((b) => ({ id: b.id, x: b.x, y: b.y, width: b.w, height: b.h })),
    own.map((l) => ({ source: l.from, target: l.to })),
    (graph) => {
      const at = one(graph.map((b) => byId.get(b.id)!));
      for (const [id, q] of at) placed.set(id, q);
      return at;
    },
    gaps.columnGap,
    gaps.rowGap,
  );
  if (!apart) return one(members);
  return new Map([...apart].map(([id, at]) => [id, { turned: false, ...placed.get(id), ...at }]));
}

/** The drawing arranged, the ports of the blocks in `allowed` free to move. */
function place(drawing: ArrangeDrawing, allowed: ReadonlySet<string>, metrics: Metrics): Placement {
  const { blocks, wires } = drawing;
  const frames = drawing.frames ?? [];
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const frameById = new Map(frames.map((f) => [f.id, f]));
  const holder = new Map<string, string>();
  for (const f of frames) for (const n of f.nodes) holder.set(n, f.id);
  const links: Link[] = wires.map((w) => ({
    from: w.source,
    fromPort: w.sourceHandle,
    to: w.target,
    toPort: w.targetHandle,
  }));
  // what runs back and which ports move, seen on the flow as a whole, frames aside
  const whole = layoutLevel(
    blocks.map((b) => layoutBlock(b, allowed.has(b.id), undefined)),
    links,
    metrics,
  );
  const facing = (b: ArrangeBlock, turned: boolean) => (b.turns ? turned : !!b.turned);

  /** The child of `level` (undefined: the top) that `id` is or stands in. */
  const childAt = (id: string, level: string | undefined): string | undefined => {
    let at: string | undefined = id;
    for (let guard = 0; at !== undefined && guard <= frames.length; guard++) {
      if (holder.get(at) === level) return at;
      at = holder.get(at);
    }
    return undefined;
  };
  const wiresAt = (level: string | undefined): Link[] =>
    links.flatMap((l) => {
      const [from, to] = [childAt(l.from, level), childAt(l.to, level)];
      if (from === undefined || to === undefined || from === to) return [];
      return [
        {
          from,
          to,
          // a frame has a port of its own for each end inside it
          fromPort: from === l.from ? l.fromPort : `${l.from} ${l.fromPort}`,
          toPort: to === l.to ? l.toPort : `${l.to} ${l.toPort}`,
        },
      ];
    });
  const inside = new Map<string, { block: LayoutBlock; at: Map<string, Placing> }>();
  const depth = (id: string): number => {
    let n = 0;
    for (let at = holder.get(id); at !== undefined && n <= frames.length; at = holder.get(at)) n++;
    return n;
  };
  const member = (id: string): LayoutBlock | undefined => {
    const b = byId.get(id);
    if (b) return layoutBlock(b, allowed.has(id), whole.get(id)?.moved ?? {});
    return inside.get(id)?.block;
  };
  /** Every block in a frame, the ones in its frames too. */
  const within = (id: string, seen = new Set<string>()): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    return (frameById.get(id)?.nodes ?? []).flatMap((n) => (byId.has(n) ? [n] : within(n, seen)));
  };

  for (const f of [...frames].sort((a, b) => depth(b.id) - depth(a.id))) {
    const members = f.nodes.map(member).filter((m): m is LayoutBlock => !!m);
    if (!members.length) continue;
    const all = new Set(within(f.id));
    for (const m of members) {
      const held = byId.has(m.id) ? [m.id] : within(m.id);
      m.leaves = links.some((l) => held.includes(l.from) && !all.has(l.to));
    }
    const laid = layoutLevel(members, wiresAt(f.id), metrics);
    const size = new Map(members.map((m) => [m.id, m]));
    let [left, top, span] = [Infinity, Infinity, -Infinity];
    for (const [id, q] of laid) {
      left = Math.min(left, q.x);
      top = Math.min(top, q.y);
      span = Math.max(span, q.x + size.get(id)!.w);
    }
    span -= left;
    // a frame all of whose blocks run back reads from right to left
    const back = [...all].every((id) => whole.get(id)?.turned);
    let [width, height] = [f.minWidth ?? 0, f.minHeight ?? 0];
    for (const [id, q] of laid) {
      const m = size.get(id)!;
      const x = back ? span - (q.x - left) - m.w : q.x - left;
      const at = { ...q, x: x + metrics.framePad, y: q.y - top + metrics.framePad + metrics.frameHead };
      if (byId.has(id)) at.turned = facing(byId.get(id)!, back || q.turned);
      laid.set(id, at);
      width = Math.max(width, at.x + m.w + metrics.framePad);
      height = Math.max(height, at.y + m.h + metrics.framePad);
    }
    const ports: LayoutBlock["ports"] = [];
    for (const l of links) {
      const [from, to] = [all.has(l.from), all.has(l.to)];
      if (from === to) continue;
      const [id, port, dir] = from ? [l.from, l.fromPort, "out" as const] : [l.to, l.toPort, "in" as const];
      const child = childAt(id, f.id)!;
      const at = laid.get(child);
      if (!at) continue;
      const inner = byId.has(child) ? port : `${id} ${port}`;
      const own = size.get(child)!.ports.find((p) => p.id === inner && p.dir === dir);
      // a wire into a port on top comes over the frame, one into a port underneath comes under it
      const up = own?.upright;
      const y = up === "top" ? 0 : up === "bottom" ? height : at.y + (own?.y ?? size.get(child)!.h / 2);
      ports.push({ id: `${id} ${port}`, dir, y, upright: up });
    }
    inside.set(f.id, { at: laid, block: { id: f.id, x: f.x, y: f.y, w: width, h: height, ports } });
  }

  const top: LayoutBlock[] = [
    ...blocks.filter((b) => !holder.has(b.id)).map((b) => b.id),
    ...frames.filter((f) => !holder.has(f.id) && inside.has(f.id)).map((f) => f.id),
  ].map((id) => member(id)!);
  const at = inside.size ? layoutLevel(top, wiresAt(undefined), metrics) : whole;

  // the middle of the drawing stays where it was
  const middle = (rects: Rect[]) => {
    let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const q of rects) {
      l = Math.min(l, q.x);
      t = Math.min(t, q.y);
      r = Math.max(r, q.x + q.width);
      b = Math.max(b, q.y + q.height);
    }
    return { x: (l + r) / 2, y: (t + b) / 2 };
  };
  const was = middle(
    top.map((m) => ({
      x: m.x,
      y: m.y,
      width: byId.get(m.id)?.width ?? frameById.get(m.id)!.width,
      height: byId.get(m.id)?.height ?? frameById.get(m.id)!.height,
    })),
  );
  const is = middle(top.map((m) => ({ ...at.get(m.id)!, width: m.w, height: m.h })));
  const [dx, dy] = top.length ? [snap(was.x - is.x), snap(was.y - is.y)] : [0, 0];

  const out: Placement = { blocks: new Map(), frames: new Map() };
  const settle = (id: string, q: Placing, ox: number, oy: number) => {
    const b = byId.get(id);
    if (b) {
      const turned = holder.has(id) ? q.turned : facing(b, q.turned);
      const moved = whole.get(id)?.moved;
      out.blocks.set(id, { x: q.x + ox, y: q.y + oy, turned, ...(moved && { moved }) });
      return;
    }
    const frame = inside.get(id)!;
    out.frames.set(id, { x: q.x + ox, y: q.y + oy, width: frame.block.w, height: frame.block.h });
    for (const [child, c] of frame.at) settle(child, c, q.x + ox, q.y + oy);
  };
  for (const m of top) settle(m.id, at.get(m.id)!, dx, dy);
  return out;
}

/** The drawing as it stands once `answer` is saved and drawn: what a second Arrange would be asked about. */
export function arrangeApplied(drawing: ArrangeDrawing, answer: Arranged): ArrangeDrawing {
  const blocks = drawing.blocks.map((b): ArrangeBlock => {
    const q = answer.blocks.get(b.id);
    if (!q) return b;
    const moved: Record<string, Upright> = {};
    for (const side of ["top", "bottom"] as const) for (const id of q.sides?.[side] ?? []) moved[id] = side;
    const { height, ports } = drawn(b, q.turned, moved);
    const plate = b.plate && { ...b.plate, height: b.plate.height + height - b.height };
    return { ...b, x: q.x, y: q.y, height, ports, turned: q.turned, ...(plate && { plate }) };
  });
  const frames = drawing.frames?.map((f) => ({ ...f, ...answer.frames.get(f.id) }));
  return { wires: drawing.wires.map(({ bends: _, ...w }) => w), blocks, ...(frames && { frames }) };
}

export type ArrangeScore = {
  overlaps: number;
  insideBlocks: number;
  collinearOverlaps: number;
  crossings: number;
  /** Wires that are straight between two blocks whose middles stand level: without it a path may go down like stairs. */
  level: number;
  bends: number;
};

/** What is wrong with a drawing, counted on its wires as the canvas routes them. */
export const arrangeScore = (drawing: ArrangeDrawing): ArrangeScore => judge(drawing);

/** The blocks as boxes and the ports where they are, in the drawing or in an arrangement of it. */
function stand(drawing: ArrangeDrawing, placement?: Placement) {
  const ports = new Map<string, { x: number; y: number; side: Side }>();
  const obstacles: Obstacle[] = [];
  const middle = new Map<string, number>();
  for (const b of drawing.blocks) {
    const q = placement?.blocks.get(b.id);
    const as = q ? drawn(b, q.turned, q.moved) : { height: b.height, ports: b.ports };
    const [x, y] = [q?.x ?? b.x, q?.y ?? b.y];
    obstacles.push({ id: b.id, x, y, width: b.width, height: as.height });
    middle.set(b.id, y + (b.plate ? b.plate.height + as.height - b.height : as.height) / 2);
    for (const p of as.ports) ports.set(`${b.id} ${p.dir} ${p.id}`, { x: x + p.x, y: y + p.y, side: p.side });
  }
  return { ports, obstacles, middle };
}

/** How many wires would cross if each ran straight from port to port: what routing them would take, roughly. */
function chords(drawing: ArrangeDrawing, placement?: Placement): number {
  const { ports } = stand(drawing, placement);
  const lines = drawing.wires.flatMap((w) => {
    const a = ports.get(`${w.source} out ${w.sourceHandle}`);
    const b = ports.get(`${w.target} in ${w.targetHandle}`);
    return a && b ? [{ a, b, left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), net: a }] : [];
  });
  lines.sort((p, q) => p.left - q.left);
  const turn = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) =>
    Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    const p = lines[i];
    for (let j = i + 1; j < lines.length && lines[j].left < p.right; j++) {
      const q = lines[j];
      // wires of one port meet at it and cross nowhere
      if (
        p.net !== q.net &&
        turn(p.a, p.b, q.a) * turn(p.a, p.b, q.b) < 0 &&
        turn(q.a, q.b, p.a) * turn(q.a, q.b, p.b) < 0
      )
        n++;
    }
  }
  return n;
}

/** The drawing, or an arrangement of it, routed as the canvas routes it and counted. */
function judge(drawing: ArrangeDrawing, placement?: Placement): ArrangeScore {
  const { ports, obstacles, middle } = stand(drawing, placement);
  const inputs: RouteInput[] = drawing.wires.flatMap((w, i) => {
    const a = ports.get(`${w.source} out ${w.sourceHandle}`);
    const b = ports.get(`${w.target} in ${w.targetHandle}`);
    if (!a || !b) return [];
    return [
      {
        id: String(i),
        source: w.source,
        sourceHandle: w.sourceHandle,
        target: w.target,
        targetHandle: w.targetHandle,
        sx: a.x,
        sy: a.y,
        tx: b.x,
        ty: b.y,
        sourcePosition: a.side,
        targetPosition: b.side,
        ...(w.step !== undefined && { step: w.step }),
        ...(!placement && w.bends && { bends: w.bends }),
      },
    ];
  });
  const routes = routeWires(inputs, obstacles);
  let overlaps = 0;
  for (let i = 0; i < obstacles.length; i++)
    for (let j = i + 1; j < obstacles.length; j++) {
      const [a, b] = [obstacles[i], obstacles[j]];
      if (a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1)
        overlaps++;
    }
  let bends = 0;
  let level = 0;
  for (const w of inputs) {
    const { points } = routes.get(w.id)!;
    // the turns a person sees: the router's points along a straight run are none
    const p = points.filter(
      (q, i) => i === 0 || Math.abs(q[0] - points[i - 1][0]) > 0.5 || Math.abs(q[1] - points[i - 1][1]) > 0.5,
    );
    for (let i = 1; i + 1 < p.length; i++)
      if (Math.abs(p[i - 1][0] - p[i][0]) < 0.5 !== Math.abs(p[i][0] - p[i + 1][0]) < 0.5) bends++;
    if (p.every((q) => Math.abs(q[1] - w.sy) < 0.5) && Math.abs(middle.get(w.source)! - middle.get(w.target)!) < 1.5)
      level++;
  }
  const { insideBlocks, collinearOverlaps, crossings } = scoreWireRoutes(routes.values(), inputs, obstacles);
  return { overlaps, insideBlocks, collinearOverlaps, crossings, level, bends };
}

const NO_MORE = ["overlaps", "insideBlocks", "collinearOverlaps", "crossings"] as const;
const WORSE = [...NO_MORE, "bends"] as const;
const better = (a: ArrangeScore, b: ArrangeScore, keys: readonly (keyof ArrangeScore)[]) => {
  for (const k of keys) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
};
/** With no crossing more, and as many, only where it puts a wire and its blocks on one line, or saves a turn. */
const gains = (a: ArrangeScore, b: ArrangeScore) =>
  better(a, b, NO_MORE) ||
  (!better(b, a, NO_MORE) && (a.level > b.level || (a.level === b.level && a.bends < b.bends)));

/** Whether two arrangements draw the same. */
const same = (a: Placement, b: Placement) =>
  [...a.blocks].every(([id, p]) => {
    const q = b.blocks.get(id)!;
    return (
      p.x === q.x &&
      p.y === q.y &&
      p.turned === q.turned &&
      `${Object.entries(p.moved ?? {})}` === `${Object.entries(q.moved ?? {})}`
    );
  });

/**
 * The flow arranged, or null where the drawing already stands as well: then nothing is to change. A port that may move
 * does so only where the routed flow gets no crossing more by it, so each block's is tried on its own; a very large
 * flow moves none.
 */
export function arrangeFlow(drawing: ArrangeDrawing, metrics: ArrangeMetrics = {}): Arranged | null {
  const m: Metrics = { ...METRICS, ...metrics };
  const size = drawing.blocks.length + drawing.wires.length;
  let movers = drawing.blocks.filter((b) => b.plate && b.movable?.length).map((b) => b.id);
  if (movers.length * size > TRIED) movers = [];
  const allowed = new Set<string>();
  const first = place(drawing, allowed, m);
  let best = { placement: first, score: judge(drawing, first) };
  // again until none more is taken, so that a second press finds nothing left to move
  for (let more = true; more; ) {
    more = false;
    for (const id of movers) {
      if (allowed.has(id)) continue;
      const placement = place(drawing, new Set([...allowed, id]), m);
      if (same(placement, best.placement)) continue;
      const score = judge(drawing, placement);
      if (!gains(score, best.score)) continue;
      allowed.add(id);
      best = { placement, score };
      more = true;
    }
  }
  // routing a tangle only says that it is one, and takes many times as long as routing what is arranged
  const tangle = size > LARGE && chords(drawing) > 4 * chords(drawing, best.placement) + drawing.wires.length;
  if (!tangle && !better(best.score, judge(drawing), WORSE)) return null;

  const blocks = new Map<string, ArrangedBlock>();
  for (const b of drawing.blocks) {
    const q = best.placement.blocks.get(b.id);
    if (!q) continue;
    const at: ArrangedBlock = { x: q.x, y: q.y, turned: q.turned };
    const { ports } = drawn(b, q.turned, q.moved);
    if (
      q.turned !== !!b.turned ||
      ports.some((p) => b.ports.find((o) => o.id === p.id && o.dir === p.dir)!.side !== p.side)
    ) {
      at.sides = {};
      for (const side of ["left", "right", "top", "bottom"] as const) {
        const list = ports
          .filter((p) => p.side === side)
          .sort((a, c) => (side === "left" || side === "right" ? a.y - c.y : a.x - c.x));
        if (list.length) at.sides[side] = list.map((p) => p.id);
      }
    }
    blocks.set(b.id, at);
  }
  return { blocks, frames: best.placement.frames };
}
