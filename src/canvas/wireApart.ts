// Wires of different names never run on each other (keepApart). The elements of an array port and the members of a bus
// stand at one handle, each a node of its own (wireNets.ts), and what the router leads from there may share a line: the
// trunks of two elements turning at one place, one's way into a part on the other's way out. One node keeps its lines;
// of each next one, whole lines are moved aside, a few pixels at a time, until none is on another name's.

import { manhattanLength, simplify } from "./routeSearch.ts";
import { netsOf, underParts, type NetWire } from "./wireNets.ts";
import type { Obstacle, Point } from "./wireRouting.ts";

/** Lines of two names closer than this read as one. */
const NEAR = 4;
/** Two on one line that end closer than this, two dots wide, read as one too. */
const GAP = 8;
/** A line is moved aside by a number of these, at most `MOST` of them to either side. */
const STEP = 5;
const MOST = 10;

export type NamedWire = NetWire & {
  /** Its two ports as handles, without the names: nodes that meet in one of these are told apart. */
  handles: readonly [string, string];
  /** Its saved bends: it stays as it is. */
  fixed?: boolean;
};

/** A run: along axis `k` (0 level, 1 upright) at `at`, from `lo` to `hi`. */
type Run = {
  k: 0 | 1;
  at: number;
  lo: number;
  hi: number;
  /** The ports it starts or ends at: the handle, and where along the run. */
  ports: { handle: string; along: number }[];
};

/** A place on a wire that reads as a join if another name's line passes through it: a corner, or a port. */
type Spot = { p: Point; handle?: string };

function runsOf(wires: readonly NamedWire[]): Run[] {
  const out: Run[] = [];
  for (const w of wires)
    for (let i = 0; i + 1 < w.points.length; i++) {
      const [a, b] = [w.points[i], w.points[i + 1]];
      const k = a[1] === b[1] ? 0 : 1;
      if (a[k] === b[k]) continue;
      const ports: Run["ports"] = [];
      if (i === 0) ports.push({ handle: w.handles[0], along: a[k] });
      if (i + 2 === w.points.length) ports.push({ handle: w.handles[1], along: b[k] });
      out.push({ k, at: a[1 - k], lo: Math.min(a[k], b[k]), hi: Math.max(a[k], b[k]), ports });
    }
  return out;
}

const spotsOf = (wires: readonly NamedWire[]): Spot[] => [
  ...new Map(
    wires.flatMap((w) =>
      w.points.map((p, i): [string, Spot] => [
        `${p}`,
        { p, handle: i === 0 ? w.handles[0] : i === w.points.length - 1 ? w.handles[1] : undefined },
      ]),
    ),
  ).values(),
];

/** Runs looked up by their line, and spots by their square of the canvas, so that a big node costs no more for each. */
function index() {
  const lines = [new Map<number, Run[]>(), new Map<number, Run[]>()];
  const squares = new Map<string, Spot[]>();
  const SQUARE = 32;
  const into = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  return {
    add(runs: readonly Run[], spots: readonly Spot[]) {
      for (const r of runs) into(lines[r.k], Math.floor(r.at / NEAR), r);
      for (const s of spots) into(squares, `${Math.floor(s.p[0] / SQUARE)},${Math.floor(s.p[1] / SQUARE)}`, s);
    },
    /** The runs along axis `k` on a line near `at`. */
    *near(k: 0 | 1, at: number) {
      for (let line = Math.floor(at / NEAR) - 1; line <= Math.floor(at / NEAR) + 1; line++)
        for (const r of lines[k].get(line) ?? []) if (Math.abs(r.at - at) < NEAR) yield r;
    },
    /** The spots near a run. */
    *beside(r: Run) {
      const [from, to] = [Math.floor(r.lo / SQUARE), Math.floor(r.hi / SQUARE)];
      for (let across = Math.floor((r.at - NEAR) / SQUARE); across <= Math.floor((r.at + NEAR) / SQUARE); across++)
        for (let along = from; along <= to; along++)
          for (const s of squares.get(r.k === 0 ? `${along},${across}` : `${across},${along}`) ?? [])
            if (Math.abs(s.p[1 - r.k] - r.at) < NEAR && s.p[r.k] >= r.lo - NEAR && s.p[r.k] <= r.hi + NEAR) yield s;
    },
  };
}
type Index = ReturnType<typeof index>;

/** What is wrong between one node and the others: a run of it, or a spot, and the axis of the line it is on. */
type Fault = { k: 0 | 1; p: Point };

/**
 * Where a node runs on a line of the nodes in `others`, or a spot of either lies on a line of the other. Within `reach`
 * of a port of one handle they may: there they leave it side by side.
 */
function faults(
  runs: readonly Run[],
  spots: readonly Spot[],
  others: Index,
  reach: (handle: string) => number,
): Fault[] {
  const out: Fault[] = [];
  for (const r of runs)
    for (const o of others.near(r.k, r.at)) {
      let [from, to] = [Math.max(r.lo, o.lo), Math.min(r.hi, o.hi)];
      if (to <= from && from - to < GAP) [from, to] = [to - 1, from + 1];
      let pieces: [number, number][] = [[from, to]];
      for (const a of r.ports)
        if (o.ports.some((b) => b.handle === a.handle))
          pieces = pieces.flatMap(([lo, hi]): [number, number][] => [
            [lo, Math.min(hi, a.along - reach(a.handle))],
            [Math.max(lo, a.along + reach(a.handle)), hi],
          ]);
      const piece = pieces.find(([lo, hi]) => hi - lo > 1);
      if (piece)
        out.push({ k: r.k, p: r.k === 0 ? [(piece[0] + piece[1]) / 2, r.at] : [r.at, piece[0] / 2 + piece[1] / 2] });
    }
  /** Is this spot, on a run along `k`, one the two may have: by a port they both leave? */
  const shared = (s: Spot, run: Run) =>
    run.ports.some((a) => (!s.handle || s.handle === a.handle) && Math.abs(s.p[run.k] - a.along) < reach(a.handle));
  // another's spot on a run of this node: that run moves
  for (const r of runs) for (const s of others.beside(r)) if (!shared(s, r)) out.push({ k: r.k, p: s.p });
  // a spot of this node on another's line: this node's line through it, the same way, moves
  const mine = index();
  mine.add([], spots);
  for (const k of [0, 1] as const) {
    const seen = new Set<Run>();
    for (const r of runs)
      for (const s of mine.beside(r))
        for (const o of others.near(k, s.p[1 - k]))
          if (!seen.has(o) && s.p[k] >= o.lo && s.p[k] <= o.hi && !shared(s, o)) {
            seen.add(o);
            out.push({ k, p: s.p });
          }
  }
  return out;
}

/** The stretches the node's runs make up on each of their lines: what is moved as one. */
function stretches(runs: readonly Run[]) {
  const lines = new Map<string, [number, number][]>();
  for (const r of runs) {
    let [lo, hi] = [r.lo, r.hi];
    const key = `${r.k},${r.at}`;
    const rest = (lines.get(key) ?? []).filter(([c, d]) => {
      if (d < lo || c > hi) return true;
      [lo, hi] = [Math.min(lo, c), Math.max(hi, d)];
      return false;
    });
    lines.set(key, [...rest, [lo, hi]]);
  }
  return lines;
}

/**
 * The wires of a handle with so many elements or members that they leave it closer than two lines may run turn off it
 * one after another, right behind the port, not all far along: the topmost first where they turn up, the lowest first
 * where they turn down. `reach` is how far the lines of each such handle may run side by side.
 */
function fanned(wires: readonly NamedWire[], under: (points: readonly Point[]) => number[], stub: number) {
  const out = [...wires];
  const reach = new Map<string, number>();
  type End = { i: number; end: 0 | 1; k: 0 | 1; dir: number; lane: number };
  const fans = new Map<string, End[]>();
  for (const [i, w] of wires.entries())
    for (const end of [0, 1] as const) {
      const [a, b] = end ? [w.points.at(-1)!, w.points.at(-2)] : [w.points[0], w.points[1]];
      if (!b) continue;
      const k = a[1] === b[1] ? 0 : 1;
      const key = `${w.handles[end]} ${k} ${a[k]}`;
      const fan = fans.get(key) ?? [];
      fans.set(key, fan);
      fan.push({ i, end, k, dir: Math.sign(b[k] - a[k]), lane: a[1 - k] });
    }
  for (const fan of fans.values()) {
    const lanes = [...new Set(fan.map((f) => f.lane))].sort((a, b) => a - b);
    if (!lanes.some((lane, i) => lane - lanes[i - 1] < NEAR)) continue;
    for (const { i, end, k, dir, lane } of fan) {
      const w = out[i];
      reach.set(w.handles[end], stub + NEAR * (lanes.length - 1));
      const points = end ? [...w.points].reverse() : [...w.points];
      const [port, a, b, c] = points;
      // out of the port, aside, and on the same way: only there can the turn come sooner
      if (w.fixed || !c || Math.sign(c[k] - b[k]) !== dir) continue;
      const rank = b[1 - k] < a[1 - k] ? lanes.indexOf(lane) : lanes.length - 1 - lanes.indexOf(lane);
      const column = port[k] + dir * (stub + NEAR * rank);
      if ((column - a[k]) * dir >= 0) continue;
      for (const j of [1, 2]) points[j] = k === 0 ? [column, points[j][1]] : [points[j][0], column];
      const had = under(w.points);
      if (under(points).every((o) => had.includes(o))) out[i] = { ...w, points: end ? points.reverse() : points };
    }
  }
  return { wires: out, reach };
}

/** How far the node's lines are from a tree: its rings, and the places where two of its lines only cross. */
function tangle(wires: readonly NamedWire[]) {
  const lines = [...stretches(runsOf(wires))].flatMap(([key, list]) => {
    const [k, at] = key.split(",").map(Number);
    return list.map(([lo, hi]) => ({ k, at, lo, hi }));
  });
  const points = [...new Map(wires.flatMap((w) => w.points.map((p) => [`${p}`, p] as const))).values()];
  const up = new Map<string, string>();
  const find = (p: string): string => {
    const next = up.get(p);
    if (next === undefined) return p;
    const top = find(next);
    up.set(p, top);
    return top;
  };
  let rings = 0;
  for (const l of lines) {
    const on = points
      .filter((p) => p[1 - l.k] === l.at && p[l.k] >= l.lo && p[l.k] <= l.hi)
      .sort((a, b) => a[l.k] - b[l.k]);
    for (let i = 0; i + 1 < on.length; i++) {
      const [a, b] = [find(`${on[i]}`), find(`${on[i + 1]}`)];
      if (a === b) rings++;
      else up.set(a, b);
    }
  }
  let crossings = 0;
  for (const level of lines)
    for (const upright of lines)
      if (
        level.k === 0 &&
        upright.k === 1 &&
        upright.at > level.lo &&
        upright.at < level.hi &&
        level.at > upright.lo &&
        level.at < upright.hi
      )
        crossings++;
  return rings + crossings;
}

/** How often a route turns back on itself. */
const turnsBack = (points: readonly Point[]) =>
  points.filter((p, i) => {
    const [a, c] = [points[i - 1], points[i + 1]];
    return !!a && !!c && (p[0] - a[0]) * (c[0] - p[0]) + (p[1] - a[1]) * (c[1] - p[1]) < 0;
  }).length;

/**
 * `wire` with its runs on the stretch from `lo` to `hi` of line `at` (axis `k`) moved `by` across. A run at a port stays
 * on the port for `jog(handle)` px and steps over there. null if it can't: its saved bends, or no room for the step.
 */
function moved(
  wire: NamedWire,
  k: 0 | 1,
  at: number,
  [lo, hi]: [number, number],
  by: number,
  jog: (handle: string) => number,
): Point[] | null {
  const { points } = wire;
  const last = points.length - 1;
  const goes = (i: number) => {
    const [a, b] = [points[i], points[i + 1]];
    return (
      !!a &&
      !!b &&
      a[1 - k] === at &&
      b[1 - k] === at &&
      a[k] !== b[k] &&
      Math.min(a[k], b[k]) >= lo &&
      Math.max(a[k], b[k]) <= hi
    );
  };
  if (!points.some((_, i) => i < last && goes(i))) return points as Point[];
  if (wire.fixed) return null;
  const aside = (p: Point): Point => (k === 0 ? [p[0], p[1] + by] : [p[0] + by, p[1]]);
  const out: Point[] = [];
  /** The step aside, `far` px along the run from `port` towards `next`, or null where the run is no longer than that. */
  const step = (port: Point, next: Point, handle: string, room: number): Point | null => {
    const far = jog(handle);
    if (Math.abs(next[k] - port[k]) <= far * room) return null;
    const p: Point = [port[0], port[1]];
    p[k] += Math.sign(next[k] - port[k]) * far;
    return p;
  };
  for (let i = 0; i <= last; i++) {
    const p = points[i];
    const [before, after] = [i > 0 && goes(i - 1), i < last && goes(i)];
    if (i === 0 && after) {
      const q = step(p, points[1], wire.handles[0], last === 1 ? 2 : 1);
      if (!q) return null;
      out.push(p, q, aside(q));
    } else if (i === last && before) {
      const q = step(p, points[i - 1], wire.handles[1], last === 1 ? 2 : 1);
      if (!q) return null;
      out.push(aside(q), q, p);
    } else out.push(before || after ? aside(p) : p);
  }
  return simplify(out);
}

/**
 * The corners of the wires that had to move aside, by id, so that no two nodes meeting in one handle share a line or
 * have a spot on each other's. `stub` is how far a wire runs straight out of its port, where they may. Where no place
 * aside does it (saved bends, parts all round), a line stays as it is.
 */
export function keepApart(wires: readonly NamedWire[], parts: readonly Obstacle[], stub: number): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  // the nodes that meet in a handle, directly or through others: those of each group that has two or more
  const groups = netsOf(wires.map((wire) => ({ id: wire.id, ports: wire.handles, points: wire.points, wire })))
    .map((group) => netsOf(group.map((g) => g.wire)))
    .filter((nets) => nets.length > 1);
  if (!groups.length) return out;
  const under = underParts(parts);
  const fan = fanned(wires, under, stub);
  const now = new Map(fan.wires.map((w) => [w.id, w]));
  for (const [i, w] of fan.wires.entries()) if (w !== wires[i]) out.set(w.id, w.points as Point[]);
  const reach = (handle: string) => fan.reach.get(handle) ?? stub;
  for (const nets of groups) {
    // a port of a handle more than one of them has: they step aside only past the stub there
    const meet = new Map<string, number>();
    for (const net of nets) for (const h of new Set(net.flatMap((w) => w.handles))) meet.set(h, (meet.get(h) ?? 0) + 1);
    const others = index();
    // the wires of every other name, which a moved line should not come to run on either
    const rest = index();
    const ids = new Set(nets.flatMap((net) => net.map((w) => w.id)));
    rest.add(runsOf(fan.wires.filter((w) => !ids.has(w.id))), []);
    const onRest = (net: readonly NamedWire[]) =>
      runsOf(net).filter((r) => [...rest.near(r.k, r.at)].some((o) => Math.min(r.hi, o.hi) - Math.max(r.lo, o.lo) > 1))
        .length;
    // in one order, whichever wire is listed first: by their names
    const named = nets.map((net) => [net.flatMap((w) => w.ports).sort()[0], net] as const);
    for (const [n, [, routed]] of named.sort(([a], [b]) => (a < b ? -1 : 1)).entries()) {
      const given = routed.map((w) => now.get(w.id)!);
      let net = given;
      let found = n ? faults(runsOf(net), spotsOf(net), others, reach) : [];
      // each move leaves fewer faults; one that no move helps with is passed over
      const hopeless = new Set<string>();
      for (let fault: Fault | undefined = found[0]; fault; fault = found.find((f) => !hopeless.has(`${f.k},${f.p}`))) {
        const best = better(net, fault, found.length);
        if (best) [net, found] = best;
        else hopeless.add(`${fault.k},${fault.p}`);
      }
      others.add(runsOf(net), spotsOf(net));
      for (const [i, w] of net.entries()) if (w !== given[i]) out.set(w.id, w.points as Point[]);
    }

    /** The node with one of its lines through the fault moved aside, and what is still wrong: the best that helps. */
    function better(net: readonly NamedWire[], fault: Fault, before: number): [NamedWire[], Fault[]] | null {
      const { k, p } = fault;
      const tries: { net: NamedWire[]; found: Fault[]; cost: number[] }[] = [];
      for (const [key, list] of stretches(runsOf(net))) {
        const [axis, at] = key.split(",").map(Number);
        if (axis !== k || Math.abs(at - p[1 - k]) >= NEAR) continue;
        for (const stretch of list.filter(([lo, hi]) => p[k] >= lo - NEAR && p[k] <= hi + NEAR))
          for (let j = 0; j < 4; j++)
            for (let by = STEP; by <= STEP * MOST; by += STEP)
              for (const signed of [by, -by]) {
                const jog = (handle: string) => (meet.get(handle)! > 1 ? reach(handle) + j * STEP : [6, 10, 3, 14][j]);
                const next: NamedWire[] = [];
                for (const w of net) {
                  const points = moved(w, k, at, stretch, signed, jog);
                  if (!points) break;
                  next.push(points === w.points ? w : { ...w, points });
                }
                if (next.length < net.length) continue;
                const found = faults(runsOf(next), spotsOf(next), others, reach);
                if (found.length >= before) continue;
                const length = next.reduce((sum, w) => sum + manhattanLength(w.points), 0);
                tries.push({ net: next, found, cost: [found.length, by, j, length] });
              }
      }
      tries.sort((a, b) => {
        const i = a.cost.findIndex((c, i) => c !== b.cost[i]);
        return i < 0 ? 0 : a.cost[i] - b.cost[i];
      });
      const [wasTangled, wasOn] = [tangle(net), onRest(net)];
      const good = tries.find(
        (t) =>
          t.net.every((w, i) => {
            if (w === net[i]) return true;
            const had = under(net[i].points);
            return turnsBack(w.points) <= turnsBack(net[i].points) && under(w.points).every((o) => had.includes(o));
          }) &&
          tangle(t.net) <= wasTangled &&
          onRest(t.net) <= wasOn,
      );
      return good ? [good.net, good.found] : null;
    }
  }
  return out;
}
