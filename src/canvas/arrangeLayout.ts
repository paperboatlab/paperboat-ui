// The layout of one connected flow with a direction: columns from left to right, the main path on one line, what comes
// back underneath from right to left with its blocks turned, and every wire meeting its port where the block draws it.
// arrangeFlow.ts hands it one graph at a time. It runs in a page, a worker or Node: no DOM, no React.
import { PLATE_BORDER, portOffset, sideLength } from "./ports.ts";

export type Upright = "top" | "bottom";
export type LayoutPort = { id: string; dir: "in" | "out"; y: number; upright?: Upright };
export type LayoutBlock = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  ports: LayoutPort[];
  /** The plate its side ports are spaced on; as tall as they need, at least `least`. */
  plate?: { height: number; least: number };
  turns?: boolean;
  /** What it makes is taken outside the picture that is being laid out. */
  leaves?: boolean;
  /** A sum whose inputs may move: the path's own wire is its input with the most behind it, not the middle one. */
  sum?: boolean;
  /** A sum off the main path: what comes back may enter it from below. */
  moves?: boolean;
  /** Inputs that leave the left side when the block is on the main path, so the path stays on one line. */
  aside?: readonly string[];
  /** What comes back stays on the left all the same: an integrator's reset, which the loop beside it feeds. */
  backStays?: boolean;
  /** A step of a program: a loop through it is the loop's body and reads forward. */
  step?: boolean;
  pin?: "first" | "last";
};
export type LayoutLink = { from: string; fromPort: string; to: string; toPort: string };
export type LayoutPlace = { x: number; y: number; turned: boolean; moved?: Record<string, Upright> };
/** The room between blocks: between columns, between two blocks of one column, and for each wire that turns in a gap. */
export type LayoutGaps = { columnGap: number; rowGap: number; track: number };

const DUMMY_GAP = 16;
/** Orderings of the columns tried; a very large flow gets half as many. */
const ROUNDS = 8;
const LARGE = 500;
const snap = (v: number) => Math.round(v / 4) * 4;
const byNumber =
  <T>(of: (t: T) => number[]) =>
  (a: T, b: T) => {
    const [p, q] = [of(a), of(b)];
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] - q[i];
    return 0;
  };
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type Item = {
  block?: LayoutBlock;
  layer: number;
  /** -1 above the main path, 0 on it, 1 below it. */
  side: -1 | 0 | 1;
  /** Below the path, a way back stands next to it, before the branches. */
  band: number;
  h: number;
  w: number;
  y: number;
  order: number;
};
type Segment = { a: Item; ay: number; b: Item; by: number; net: string; rank: number; side?: boolean };

function portOf(b: LayoutBlock, id: string, dir: "in" | "out"): LayoutPort {
  return b.ports.find((p) => p.id === id && p.dir === dir) ?? { id, dir, y: b.h / 2 };
}

/** The height of a plain plate with `n` ports on a side (CompactBlock's). */
export const plateHeight = (n: number, least: number) => sideLength(n, least - 2) + 2;

/**
 * Takes `port` off the left side to the top or bottom, as the plate then draws the block: the ports that stay are
 * spaced anew, and the plate shrinks with them.
 */
export function moveUpright(b: LayoutBlock, port: string, to: Upright) {
  const p = b.ports.find((x) => x.id === port && x.dir === "in");
  // what stands on a top or bottom already stays there
  if (!p || p.upright) return;
  p.upright = to;
  const plate = b.plate!;
  const sideways = (dir: "in" | "out") => b.ports.filter((x) => !x.upright && x.dir === dir).sort((a, c) => a.y - c.y);
  const [ins, outs] = [sideways("in"), sideways("out")];
  const height = plateHeight(Math.max(ins.length, outs.length), plate.least);
  b.h += height - plate.height;
  b.plate = { ...plate, height };
  for (const list of [ins, outs])
    list.forEach((x, i) => (x.y = PLATE_BORDER + portOffset(list.length, i, height - 2 * PLATE_BORDER)));
  for (const x of b.ports) if (x.upright) x.y = x.upright === "top" ? 0 : height;
}

/** The wires that close a loop, found going along the flow from its sources; the others run forward. */
function backLinks(blocks: LayoutBlock[], links: LayoutLink[]): Set<LayoutLink> {
  const byBlock = new Map(blocks.map((b) => [b.id, b]));
  const out = new Map<string, LayoutLink[]>(blocks.map((b) => [b.id, []]));
  const fed = new Set<string>();
  for (const l of links) {
    out.get(l.from)!.push(l);
    fed.add(l.to);
  }
  // the wires of one port in an order that does not depend on where their ends are drawn
  for (const [id, own] of out)
    own.sort(
      (a, b) =>
        portOf(byBlock.get(id)!, a.fromPort, "out").y - portOf(byBlock.get(id)!, b.fromPort, "out").y ||
        byId(a.to, b.to) ||
        portOf(byBlock.get(a.to)!, a.toPort, "in").y - portOf(byBlock.get(b.to)!, b.toPort, "in").y,
    );
  // sources first, the one that leads to the most before the others: the same ones after an Arrange as before it
  const reach = (from: string) => {
    const seen = new Set([from]);
    const q = [from];
    for (let i = 0; i < q.length; i++)
      for (const l of out.get(q[i])!)
        if (!seen.has(l.to)) {
          seen.add(l.to);
          q.push(l.to);
        }
    return seen.size;
  };
  const far = new Map(blocks.map((b) => [b.id, fed.has(b.id) ? 0 : reach(b.id)]));
  const roots = [...blocks].sort(byNumber((b: LayoutBlock) => [fed.has(b.id) ? 1 : 0, -far.get(b.id)!, b.x, b.y]));
  const state = new Map<string, 1 | 2>();
  const back = new Set<LayoutLink>();
  // without recursion: a flow may be a thousand blocks in a row
  for (const root of roots) {
    if (state.has(root.id)) continue;
    state.set(root.id, 1);
    const stack = [{ id: root.id, at: 0 }];
    while (stack.length) {
      const top = stack[stack.length - 1];
      const l = out.get(top.id)![top.at++];
      if (!l) {
        state.set(top.id, 2);
        stack.pop();
      } else if (state.get(l.to) === 1) back.add(l);
      else if (!state.has(l.to)) {
        state.set(l.to, 1);
        stack.push({ id: l.to, at: 0 });
      }
    }
  }
  return back;
}

/** How many pairs of `values` stand the wrong way round. */
function inversions(values: number[]): number {
  let count = 0;
  let from = values.slice();
  let to = values.slice();
  for (let width = 1; width < from.length; width *= 2) {
    for (let lo = 0; lo < from.length; lo += 2 * width) {
      const mid = Math.min(lo + width, from.length);
      const hi = Math.min(lo + 2 * width, from.length);
      let i = lo;
      let j = mid;
      for (let k = lo; k < hi; k++) {
        if (i < mid && (j >= hi || from[i] <= from[j])) to[k] = from[i++];
        else {
          count += mid - i;
          to[k] = from[j++];
        }
      }
    }
    [from, to] = [to, from];
  }
  return count;
}

/** The order in which the classes of items have to stand, kept up as classes are joined (Pearce and Kelly). */
function classes(items: Item[], columns: Item[][]) {
  type Class = { items: Item[]; at: number };
  const of = new Map<Item, Class>();
  const order: (Class | undefined)[] = [];
  const below = new Map<Item, Item>();
  for (const c of columns)
    c.forEach((item, i) => {
      // column by column, each from the top: an order every "stands above" already agrees with
      const own = { items: [item], at: order.length };
      of.set(item, own);
      order.push(own);
      if (i + 1 < c.length) below.set(item, c[i + 1]);
    });
  const off = new Map<Item, number>(items.map((i) => [i, 0]));
  /** Joins two classes so that `b` stands `delta` under `a`, unless one of them has to stand above the other. */
  const join = (a: Item, b: Item, delta: number) => {
    const [ca, cb] = [of.get(a)!, of.get(b)!];
    if (ca === cb) return;
    const [first, last] = ca.at < cb.at ? [ca, cb] : [cb, ca];
    // what `first` stands above, up to where `last` is: if that reaches `last`, they cannot share a line
    const under = new Set<Class>([first]);
    const q = [first];
    for (let k = 0; k < q.length; k++)
      for (const item of q[k].items) {
        const next = below.get(item);
        if (!next) continue;
        const c = of.get(next)!;
        if (c === last) return;
        if (c.at < last.at && !under.has(c)) {
          under.add(c);
          q.push(c);
        }
      }
    // the two become one between what it stands under and what stands under it
    const [lo, hi] = [first.at, last.at];
    const window = order.slice(lo, hi + 1).filter((c): c is Class => !!c && c !== first && c !== last);
    const next = [...window.filter((c) => !under.has(c)), ca, ...window.filter((c) => under.has(c))];
    for (let i = lo; i <= hi; i++) {
      const c = next[i - lo];
      order[i] = c;
      if (c) c.at = i;
    }
    for (const item of cb.items) {
      of.set(item, ca);
      off.set(item, off.get(item)! + delta);
      ca.items.push(item);
    }
  };
  return { of, off, below, join, order: () => order.filter((c): c is Class => !!c) };
}

function component(given: LayoutBlock[], links: LayoutLink[], gaps: LayoutGaps): Map<string, LayoutPlace> {
  const blocks = given.map((b) => ({ ...b, ports: b.ports.map((p) => ({ ...p })) }));
  const moved = new Map<string, Record<string, Upright>>();
  const note = (id: string, port: string, to: Upright) => moved.set(id, { ...moved.get(id), [port]: to });
  const moveOff = (b: LayoutBlock, port: string, to: Upright) => {
    moveUpright(b, port, to);
    note(b.id, port, to);
  };
  // what stands on a top or bottom already
  for (const b of blocks) for (const p of b.ports) if (p.upright && p.dir === "in") note(b.id, p.id, p.upright);
  const byBlock = new Map(blocks.map((b) => [b.id, b]));
  const back = backLinks(blocks, links);
  const forward = links.filter((l) => !back.has(l));
  const preds = new Map<string, LayoutLink[]>(blocks.map((b) => [b.id, []]));
  const succs = new Map<string, LayoutLink[]>(blocks.map((b) => [b.id, []]));
  for (const l of forward) {
    preds.get(l.to)!.push(l);
    succs.get(l.from)!.push(l);
  }

  // topological order of the forward wires
  const topo: string[] = [];
  const waiting = new Map(blocks.map((b) => [b.id, preds.get(b.id)!.length]));
  const ready = blocks.filter((b) => waiting.get(b.id) === 0).map((b) => b.id);
  for (let k = 0; k < ready.length; k++) {
    const id = ready[k];
    topo.push(id);
    for (const l of succs.get(id)!) {
      waiting.set(l.to, waiting.get(l.to)! - 1);
      if (waiting.get(l.to) === 0) ready.push(l.to);
    }
  }

  // Ways back: what only leads into a loop's closing wire, not to anything that shows or takes the result.
  const feeds = new Set(links.map((l) => l.from));
  const sinks = blocks.filter((b) => b.leaves || !feeds.has(b.id));
  const core = new Set<string>(sinks.length ? sinks.map((b) => b.id) : blocks.map((b) => b.id));
  for (let i = topo.length - 1; i >= 0; i--) if (succs.get(topo[i])!.some((l) => core.has(l.to))) core.add(topo[i]);
  const ways = new Set<string>();
  const climb = [...back].filter((l) => core.has(l.to)).map((l) => l.from);
  while (climb.length) {
    const id = climb.pop()!;
    if (core.has(id) || ways.has(id) || byBlock.get(id)!.step) continue;
    ways.add(id);
    for (const l of preds.get(id)!) climb.push(l.from);
  }
  // what is left over (a loop that leads nowhere) reads forward
  for (const b of blocks) if (!core.has(b.id) && !ways.has(b.id)) core.add(b.id);

  // the main path: back from the end with the most behind it, along the middle input of each block
  const index = new Map(blocks.map((b, i) => [b.id, i]));
  const words = Math.ceil(blocks.length / 32);
  const behindBits = new Uint32Array(blocks.length * words);
  const behind = new Map<string, number>();
  for (const id of topo) {
    const row = index.get(id)! * words;
    for (const l of preds.get(id)!) {
      const from = index.get(l.from)!;
      behindBits[row + (from >>> 5)] |= 1 << (from & 31);
      for (let w = 0; w < words; w++) behindBits[row + w] |= behindBits[from * words + w];
    }
    let n = 0;
    for (let w = 0; w < words; w++) {
      let v = behindBits[row + w];
      v -= (v >>> 1) & 0x55555555;
      v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
      n += (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
    }
    behind.set(id, n);
  }
  const ends = blocks.filter((b) => core.has(b.id) && !succs.get(b.id)!.some((l) => core.has(l.to)));
  // a loop's body is no end; of two ends as far along, the same one every time
  const closes = new Set([...back].map((l) => l.from));
  const goesBack = (id: string) => (closes.has(id) ? 1 : 0);
  ends.sort((a, b) => goesBack(a.id) - goesBack(b.id) || behind.get(b.id)! - behind.get(a.id)! || byId(a.id, b.id));
  const straightIn = new Map<string, LayoutLink>();
  const straightOut = new Map<string, LayoutLink>();
  const main = new Set<string>();
  for (let v: string | undefined = ends[0]?.id; v; ) {
    main.add(v);
    const block: LayoutBlock = byBlock.get(v)!;
    const into = preds
      .get(v)!
      .filter((l) => core.has(l.from))
      .sort(byNumber((l: LayoutLink) => [portOf(block, l.toPort, "in").y]));
    if (!into.length) break;
    const mid: LayoutLink[] = block.sum
      ? [...into]
      : into.length % 2
        ? [into[(into.length - 1) / 2]]
        : [into[into.length / 2 - 1], into[into.length / 2]];
    mid.sort(byNumber((l: LayoutLink) => [-behind.get(l.from)!, portOf(block, l.toPort, "in").y]));
    straightIn.set(v, mid[0]);
    straightOut.set(mid[0].from, mid[0]);
    v = mid[0].from;
  }

  // on the main path only the path's own wire stays on the left, in its middle, as control diagrams are drawn: what
  // comes back or is not wired goes underneath, a source (a disturbance, a set value) comes from above
  const fed = new Set(links.map((l) => l.to));
  const into = new Map<string, LayoutLink>();
  for (const l of links) if (!into.has(`${l.to} ${l.toPort}`)) into.set(`${l.to} ${l.toPort}`, l);
  for (const b of blocks) {
    const straight = straightIn.get(b.id);
    if (!b.aside || !b.plate || !straight) continue;
    const line = portOf(b, straight.toPort, "in").y;
    // each port is judged where it stood before any of them moved
    const drawn = new Map(b.ports.map((p) => [p.id, p.y]));
    for (const port of b.aside.filter((id) => id !== straight.toPort)) {
      const l = into.get(`${b.id} ${port}`);
      const returns = !!l && (back.has(l) || ways.has(l.from));
      if (returns && b.backStays) continue;
      const under = !l || returns || (fed.has(l.from) && (drawn.get(port) ?? 0) > line);
      moveOff(b, port, under ? "bottom" : "top");
    }
  }
  // off the path, what comes back into a sum may enter it from below
  for (const b of blocks) {
    if (!b.moves || !b.plate || main.has(b.id)) continue;
    const own = links.filter((l) => l.to === b.id);
    if (!own.some((l) => !back.has(l) && !ways.has(l.from))) continue;
    for (const l of own) if (back.has(l) || ways.has(l.from)) moveOff(b, l.toPort, "bottom");
  }

  // columns: the longest path, a source just left of what it feeds
  const layer = new Map<string, number>();
  for (const id of topo)
    if (core.has(id))
      layer.set(id, Math.max(0, ...preds.get(id)!.flatMap((l) => (core.has(l.from) ? [layer.get(l.from)! + 1] : []))));
  for (let i = topo.length - 1; i >= 0; i--) {
    const id = topo[i];
    if (!core.has(id) || preds.get(id)!.length) continue;
    const next = succs.get(id)!.filter((l) => core.has(l.to));
    if (next.length) layer.set(id, Math.max(layer.get(id)!, Math.min(...next.map((l) => layer.get(l.to)! - 1))));
  }
  // a way back stands under what it feeds, and runs from right to left
  const closing = new Map<string, LayoutLink[]>();
  for (const l of links) if (back.has(l)) closing.set(l.from, [...(closing.get(l.from) ?? []), l]);
  for (let i = topo.length - 1; i >= 0; i--) {
    const id = topo[i];
    if (!ways.has(id)) continue;
    const at = [
      // one column further on for a sum's bottom: the wire goes left, then up into it
      ...(closing.get(id) ?? []).map(
        (l) => (layer.get(l.to) ?? 0) + (moved.get(l.to)?.[l.toPort] === "bottom" ? 1 : 0),
      ),
      ...succs.get(id)!.flatMap((l) => (ways.has(l.to) ? [(layer.get(l.to) ?? 0) + 1] : [])),
    ];
    layer.set(id, at.length ? Math.max(...at) : 0);
  }
  let low = Infinity;
  let high = -Infinity;
  for (const l of layer.values()) {
    low = Math.min(low, l);
    high = Math.max(high, l);
  }
  for (const [id, l] of layer) layer.set(id, l - low);
  for (const b of blocks) if (b.pin) layer.set(b.id, b.pin === "first" ? 0 : high - low);

  // which side of the main path each other block stands on: by the port its wire goes into or comes from
  const side = new Map<string, -1 | 0 | 1>();
  for (const id of main) side.set(id, 0);
  for (const id of ways) side.set(id, 1);
  const sideFrom = (l: LayoutLink, known: string): -1 | 1 => {
    const b = byBlock.get(known)!;
    if (l.to === known) {
      const s = straightIn.get(known);
      const line = s ? portOf(b, s.toPort, "in").y : b.h / 2;
      return portOf(b, l.toPort, "in").y < line - 1 ? -1 : 1;
    }
    const s = straightOut.get(known);
    const line = s ? portOf(b, s.fromPort, "out").y : b.h / 2;
    return portOf(b, l.fromPort, "out").y < line - 1 ? -1 : 1;
  };
  for (let changed = true; changed; ) {
    changed = false;
    for (const onMain of [true, false])
      for (const l of forward) {
        const [a, b] = [side.get(l.from), side.get(l.to)];
        if (a !== undefined && b !== undefined) continue;
        const known = a !== undefined ? l.from : b !== undefined ? l.to : null;
        if (!known || main.has(known) !== onMain) continue;
        const other = known === l.from ? l.to : l.from;
        side.set(other, onMain ? sideFrom(l, known) : side.get(known)!);
        changed = true;
        if (!onMain) break;
      }
  }
  for (const b of blocks) if (!side.has(b.id)) side.set(b.id, 1);

  // items: the blocks, and a place in every column a wire passes through
  const items: Item[] = blocks.map((b) => ({
    block: b,
    layer: layer.get(b.id)!,
    side: side.get(b.id)!,
    band: ways.has(b.id) ? 0 : 1,
    h: b.h,
    w: b.w,
    y: b.y,
    order: 0,
  }));
  const itemOf = new Map(items.map((i) => [i.block!.id, i]));
  const turned = (id: string) => ways.has(id) && !!byBlock.get(id)!.turns;
  const segments: Segment[] = [];
  const passing = new Map<string, Map<number, Item>>();
  for (const l of forward) {
    const [a, b] = [itemOf.get(l.from)!, itemOf.get(l.to)!];
    const ay = portOf(a.block!, l.fromPort, "out").y;
    const by = portOf(b.block!, l.toPort, "in").y;
    const net = `${l.from}.${l.fromPort}`;
    const rank = main.has(l.from) && main.has(l.to) && straightIn.get(l.to) === l ? 0 : 3;
    const upright = !!moved.get(l.to)?.[l.toPort];
    if (ways.has(l.from) || ways.has(l.to)) {
      segments.push({ a, ay, b, by, net, rank: ways.has(l.from) && ways.has(l.to) ? 1 : 4, side: upright });
      continue;
    }
    const span = b.layer - a.layer;
    if (span <= 1) {
      segments.push({ a, ay, b, by, net, rank, side: upright });
      continue;
    }
    const s: -1 | 0 | 1 = a.side !== 0 ? a.side : b.side !== 0 ? b.side : rank === 0 ? 0 : sideFrom(l, l.to);
    // one lane for every wire of a port that goes this far on this side
    let lane = passing.get(`${net}:${s}`);
    if (!lane) passing.set(`${net}:${s}`, (lane = new Map()));
    let prev = a;
    let prevY = ay;
    for (let at = a.layer + 1; at < b.layer; at++) {
      let d = lane.get(at);
      if (!d) {
        const along = (at - a.layer) / span;
        d = { layer: at, side: s, band: 1, h: 0, w: 0, y: a.y + (b.y - a.y) * along, order: 0 };
        lane.set(at, d);
        items.push(d);
        segments.push({ a: prev, ay: prevY, b: d, by: 0, net, rank: prev.block ? 2.5 : 2 });
      }
      prev = d;
      prevY = 0;
    }
    segments.push({ a: prev, ay: prevY, b, by, net, rank: 2.5, side: upright });
  }

  let count = 0;
  for (const i of items) count = Math.max(count, i.layer + 1);
  const columns: Item[][] = Array.from({ length: count }, () => []);
  for (const i of items) columns[i.layer].push(i);
  const lineOf = (a: Item, b: Item) => a.side - b.side || (a.side === 1 ? a.band - b.band : 0);
  for (const c of columns) c.sort((a, b) => lineOf(a, b) || a.y - b.y);
  const number = () => {
    for (const c of columns)
      c.forEach((i, at) => {
        i.order = at;
      });
  };
  number();

  // ---- order in each column: fewest crossings ----
  const between: Segment[][] = Array.from({ length: count }, () => []);
  const before = new Map<Item, Segment[]>(items.map((i) => [i, []]));
  const after = new Map<Item, Segment[]>(items.map((i) => [i, []]));
  for (const g of segments) {
    if (g.a.layer === g.b.layer) continue;
    const [l, r] = g.a.layer < g.b.layer ? [g.a, g.b] : [g.b, g.a];
    between[l.layer].push(g);
    after.get(l)!.push(g);
    before.get(r)!.push(g);
  }
  const keyFar = (g: Segment, i: Item) => (g.a === i ? g.b.order * 1000 + g.by : g.a.order * 1000 + g.ay);
  const crossings = () => {
    let n = 0;
    for (const list of between) {
      const ends = list.map((g) => {
        const leftward = g.a.layer < g.b.layer;
        const a = g.a.order * 1000 + g.ay;
        const b = g.b.order * 1000 + g.by;
        return { left: leftward ? a : b, right: leftward ? b : a, net: g.net };
      });
      ends.sort((a, b) => a.left - b.left || a.right - b.right);
      n += inversions(ends.map((e) => e.right));
      // wires of one port cross no wire of their own
      const nets = new Map<string, number[]>();
      for (const e of ends) {
        const own = nets.get(e.net);
        if (own) own.push(e.right);
        else nets.set(e.net, [e.right]);
      }
      for (const own of nets.values()) if (own.length > 1) n -= inversions(own);
    }
    return n;
  };
  /** How many fewer crossings there would be with the two neighbours of a column the other way round. */
  const gain = (u: Item, v: Item) => {
    let d = 0;
    for (const side of [before, after])
      for (const g of side.get(u)!)
        for (const h of side.get(v)!) {
          if (g.net === h.net) continue;
          const far = keyFar(g, u) - keyFar(h, v);
          d += far > 0 ? 1 : far < 0 ? -1 : 0;
        }
    return d;
  };
  let best = columns.map((c) => [...c]);
  let fewest = crossings();
  const keep = () => {
    const n = crossings();
    if (n < fewest) {
      fewest = n;
      best = columns.map((c) => [...c]);
    }
  };
  const rounds = blocks.length > LARGE ? ROUNDS / 2 : ROUNDS;
  for (let round = 0; round < rounds && fewest > 0; round++) {
    const forwards = round % 2 === 0;
    for (let k = 0; k < count; k++) {
      const c = forwards ? k : count - 1 - k;
      const weight = new Map<Item, number>();
      for (const i of columns[c]) {
        const near = (forwards ? before : after).get(i)!;
        let sum = 0;
        for (const g of near) sum += keyFar(g, i) - (g.a === i ? g.ay : g.by);
        weight.set(i, near.length ? sum / near.length : i.order * 1000);
      }
      columns[c].sort((a, b) => lineOf(a, b) || weight.get(a)! - weight.get(b)!);
      columns[c].forEach((i, at) => {
        i.order = at;
      });
    }
    keep();
    for (const c of columns)
      for (let i = 0; i + 1 < c.length; i++) {
        if (lineOf(c[i], c[i + 1]) !== 0 || gain(c[i], c[i + 1]) <= 0) continue;
        [c[i], c[i + 1]] = [c[i + 1], c[i]];
        c[i].order = i;
        c[i + 1].order = i + 1;
      }
    keep();
  }
  for (let c = 0; c < count; c++) columns[c] = [...best[c]];
  number();

  // ---- heights: blocks that should share a line form one class; the main path's class is the fixed one ----
  const stack = classes(items, columns);
  // the main path first, then ways back, long wires, the middle input of each block, the rest
  const arriving = new Map<Item, Segment[]>();
  for (const g of segments) {
    const list = arriving.get(g.b);
    if (list) list.push(g);
    else arriving.set(g.b, [g]);
  }
  for (const list of arriving.values()) list.sort(byNumber((g: Segment) => [g.by]));
  const mid = new Map<Segment, number>();
  for (const list of arriving.values())
    list.forEach((g, i) => mid.set(g, g.b.block ? Math.abs(i - (list.length - 1) / 2) : 1));
  for (const s of [...segments].sort(byNumber((g: Segment) => [g.rank, mid.get(g)!, g.a.layer])))
    if (!s.side) stack.join(s.a, s.b, stack.off.get(s.a)! + s.ay - (stack.off.get(s.b)! + s.by));

  type Class = ReturnType<typeof stack.order>[number];
  const order = stack.order();
  const need = (u: Item, v: Item) => u.h + (u.block && v.block ? gaps.rowGap : DUMMY_GAP);
  const unders = new Map<Class, Map<Class, number>>();
  const overs = new Map<Class, Map<Class, number>>();
  for (const [u, v] of stack.below) {
    const [cu, cv] = [stack.of.get(u)!, stack.of.get(v)!];
    const w = stack.off.get(u)! + need(u, v) - stack.off.get(v)!;
    let m = unders.get(cu);
    if (!m) unders.set(cu, (m = new Map()));
    const most = Math.max(m.get(cv) ?? -Infinity, w);
    m.set(cv, most);
    let n = overs.get(cv);
    if (!n) overs.set(cv, (n = new Map()));
    n.set(cu, most);
  }
  const first = main.values().next().value;
  const root = first !== undefined ? stack.of.get(itemOf.get(first)!)! : order[0];
  const y = new Map<Class, number>([[root, 0]]);
  // under the main path: as high as the order allows; over it: as low as it allows
  for (const c of order)
    if (y.has(c))
      for (const [t, w] of unders.get(c) ?? [])
        if (t !== root) y.set(t, Math.max(y.get(t) ?? -Infinity, y.get(c)! + w));
  for (let i = order.length - 1; i >= 0; i--) {
    const c = order[i];
    if (y.has(c)) continue;
    let top = Infinity;
    for (const [t, w] of unders.get(c) ?? []) if (y.has(t)) top = Math.min(top, y.get(t)! - w);
    if (top < Infinity) y.set(c, top);
  }
  for (const c of order) {
    if (y.has(c)) continue;
    let bottom = -Infinity;
    for (const [p, w] of overs.get(c) ?? []) if (y.has(p)) bottom = Math.max(bottom, y.get(p)! + w);
    y.set(c, bottom > -Infinity ? bottom : 0);
  }
  for (const i of items) i.y = y.get(stack.of.get(i)!)! + stack.off.get(i)!;

  // ---- columns from left to right, each gap as wide as the wires that turn in it ----
  const width = columns.map((c) => c.reduce((w, i) => Math.max(w, i.w), 0));
  const turning = columns.map(() => new Set<string>());
  for (const g of segments)
    if (Math.abs(g.a.y + g.ay - g.b.y - g.by) > 1) turning[Math.min(g.a.layer, g.b.layer)].add(g.net);
  for (const l of back) {
    turning[layer.get(l.to)! - 1]?.add(`<${l.from}.${l.fromPort}`);
    turning[layer.get(l.from)!].add(`>${l.from}.${l.fromPort}`);
  }
  const xs: number[] = [];
  let x = 0;
  for (let c = 0; c < count; c++) {
    xs.push(x);
    x += width[c] + Math.max(gaps.columnGap, 32 + gaps.track * turning[c].size);
  }
  return new Map(
    blocks.map((b) => {
      const i = itemOf.get(b.id)!;
      const at = { x: snap(xs[i.layer] + (width[i.layer] - b.w) / 2), y: Math.round(i.y), turned: turned(b.id) };
      return [b.id, moved.has(b.id) ? { ...at, moved: moved.get(b.id) } : at];
    }),
  );
}

/** The graph laid out again from its own result until that changes nothing, so that a second press finds nothing to do. */
export function layoutFlow(blocks: LayoutBlock[], links: LayoutLink[], gaps: LayoutGaps): Map<string, LayoutPlace> {
  if (!blocks.length) return new Map();
  let at = component(blocks, links, gaps);
  for (let i = 0; i < 12; i++) {
    const next = component(
      blocks.map((b) => {
        const q = at.get(b.id)!;
        if (!q.moved) return { ...b, x: q.x, y: q.y };
        const own = { ...b, x: q.x, y: q.y, ports: b.ports.map((p) => ({ ...p })) };
        for (const [port, to] of Object.entries(q.moved)) moveUpright(own, port, to);
        return own;
      }),
      links,
      gaps,
    );
    const same = blocks.every((b) => {
      const [p, q] = [at.get(b.id)!, next.get(b.id)!];
      return p.x === q.x && p.y === q.y && p.turned === q.turned;
    });
    at = next;
    if (same) break;
  }
  return at;
}
