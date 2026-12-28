// How the wire router picks among the routes a wire could take (wireRouting.ts says which): what each run of a route
// meets, looked up by where the blocks are and by the line the placed wires are on, and a search of the detour lanes
// that skips what cannot win. Each answers what a look at every block, run and candidate would; it only looks at fewer.

import type { Obstacle, Point, RouteInput, Side } from "./wireRouting.ts";

/** A port as wires share it: a part's handle and, where that stands for several elements or members, which of them. */
export const portKey = (node: string, handle: string | null | undefined, name?: string) =>
  `${node}:${handle ?? ""}:${name ?? ""}`;

export function manhattanLength(points: readonly Point[]): number {
  let len = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    len += Math.abs(points[i + 1][0] - points[i][0]) + Math.abs(points[i + 1][1] - points[i][1]);
  }
  return len;
}

/** Drop repeated corners and corners on a straight run (but keep a turn back). */
export function simplify(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    if (out.length && out[out.length - 1][0] === p[0] && out[out.length - 1][1] === p[1]) continue;
    if (out.length >= 2) {
      const [a, b] = [out[out.length - 2], out[out.length - 1]];
      const straight =
        (a[0] === b[0] && b[0] === p[0] && (b[1] - a[1]) * (p[1] - b[1]) >= 0) ||
        (a[1] === b[1] && b[1] === p[1] && (b[0] - a[0]) * (p[0] - b[0]) >= 0);
      if (straight) out.pop();
    }
    out.push([p[0], p[1]]);
  }
  return out;
}

/** Does the route leave the port at `from` (its first point) into the block, once a run doubled back on itself is one? */
function inward(path: readonly Point[], side: Side): boolean {
  const k = side === "left" || side === "right" ? 1 : 0; // the line the port stands on is its x or its y
  const [port] = path;
  let end = port;
  for (const p of path) {
    if (p[k] !== port[k]) break;
    end = p;
  }
  return (end[1 - k] - port[1 - k]) * (side === "right" || side === "bottom" ? 1 : -1) < 0;
}

type Rect = { left: number; top: number; right: number; bottom: number };

export const rectOf = (o: Obstacle, pad = 0): Rect => ({
  left: o.x - pad,
  top: o.y - pad,
  right: o.x + o.width + pad,
  bottom: o.y + o.height + pad,
});

export function segmentHitsRect(a: Point, b: Point, r: Rect): boolean {
  if (a[1] === b[1]) {
    const y = a[1];
    const minX = Math.min(a[0], b[0]);
    const maxX = Math.max(a[0], b[0]);
    return y > r.top && y < r.bottom && maxX > r.left && minX < r.right;
  }
  if (a[0] === b[0]) {
    const x = a[0];
    const minY = Math.min(a[1], b[1]);
    const maxY = Math.max(a[1], b[1]);
    return x > r.left && x < r.right && maxY > r.top && minY < r.bottom;
  }
  return false;
}

/** The blocks one run goes through (`raw`) and passes closer to than the clearance (`pad`), by their place in the list. */
export type Hits = { raw: number[]; pad: number[] };

/** How wide a band of the canvas is: about one block. */
const BAND = 64;

/**
 * The blocks by the horizontal and vertical bands of the canvas they reach (with `clearance` round them): a run looks
 * only at the blocks in the band of its own line. A wire's first run may touch the block it leaves, its last the one it
 * reaches (never the other: it would run through it), but for a wire of a block to itself: it goes round the block.
 */
export function blockIndex(blocks: readonly Obstacle[], clearance: number) {
  const rows = new Map<number, Obstacle[]>();
  const cols = new Map<number, Obstacle[]>();
  const at = new Map<Obstacle, number>();
  const add = (bands: Map<number, Obstacle[]>, from: number, to: number, o: Obstacle) => {
    for (let k = Math.floor(from / BAND); k <= Math.floor(to / BAND); k++) {
      const band = bands.get(k);
      if (band) band.push(o);
      else bands.set(k, [o]);
    }
  };
  blocks.forEach((o, i) => {
    at.set(o, i);
    add(rows, o.y - clearance, o.y + o.height + clearance, o);
    add(cols, o.x - clearance, o.x + o.width + clearance, o);
  });
  // most runs hit nothing: they share one empty list
  const none: number[] = [];
  return (a: Point, b: Point, source: string, target: string, first: boolean, last: boolean): Hits => {
    let raw = none;
    let pad = none;
    const band = a[1] === b[1] ? rows.get(Math.floor(a[1] / BAND)) : cols.get(Math.floor(a[0] / BAND));
    if (band)
      for (const o of band) {
        const own = o.id === source || o.id === target;
        if (source !== target && ((first && o.id === source) || (last && o.id === target))) continue;
        // its own blocks: only through them counts, whatever the clearance
        if (!segmentHitsRect(a, b, rectOf(o, own ? -1 : clearance))) continue;
        const i = at.get(o)!;
        if (pad === none) pad = [];
        pad.push(i);
        if (!own && !segmentHitsRect(a, b, rectOf(o))) continue;
        if (raw === none) raw = [];
        raw.push(i);
      }
    return { raw, pad };
  };
}

export type PlacedSegment = {
  wireId: string;
  sourceKey: string;
  targetKey: string;
  isFirst: boolean;
  isLast: boolean;
  /** Of a wire without a direction that shares a port: it is one line with any other that shares one with it. */
  undirected: boolean;
  axis: "h" | "v";
  pos: number;
  min: number;
  max: number;
};

/** The run from `a` to `b` of a wire, as a line and the stretch of it that is drawn. */
export function segmentOf(
  a: Point,
  b: Point,
  wireId: string,
  sourceKey: string,
  targetKey: string,
  isFirst: boolean,
  isLast: boolean,
  undirected = false,
): PlacedSegment {
  const axis: "h" | "v" = a[1] === b[1] ? "h" : "v";
  const k = axis === "h" ? 0 : 1;
  const [min, max] = [Math.min(a[k], b[k]), Math.max(a[k], b[k])];
  return { wireId, sourceKey, targetKey, isFirst, isLast, undirected, axis, pos: a[1 - k], min, max };
}

export function segmentsOf(
  points: readonly Point[],
  wireId: string,
  sourceKey: string,
  targetKey: string,
  undirected = false,
): PlacedSegment[] {
  const out: PlacedSegment[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    out.push(segmentOf(a, b, wireId, sourceKey, targetKey, i === 0, i === points.length - 2, undirected));
  }
  return out;
}

/** Runs closer than this to each other's line read as one. */
const OVERLAP_TOL = 8;

export function segmentsCollinearOverlap(a: PlacedSegment, b: PlacedSegment): boolean {
  if (a.axis !== b.axis) return false;
  if (Math.abs(a.pos - b.pos) >= OVERLAP_TOL) return false;
  if (Math.min(a.max, b.max) - Math.max(a.min, b.min) <= 2) return false;
  // Wires from one port carry one signal: where they run together they are one line (a trunk that branches).
  if (a.sourceKey === b.sourceKey) return false;
  if (a.targetKey === b.targetKey && a.isLast && b.isLast) return false;
  // Wires without a direction that share a port are one line, whichever end of each stands at it.
  if (a.undirected && b.undirected) {
    if (a.sourceKey === b.targetKey || a.targetKey === b.sourceKey || a.targetKey === b.targetKey) return false;
  }
  return true;
}

/** The runs placed so far, by their line: `overlaps` counts those a new run would draw over. */
export function placedIndex() {
  const lines = { h: new Map<number, PlacedSegment[]>(), v: new Map<number, PlacedSegment[]>() };
  return {
    add(segments: readonly PlacedSegment[]) {
      for (const s of segments) {
        const k = Math.floor(s.pos / OVERLAP_TOL);
        const line = lines[s.axis].get(k);
        if (line) line.push(s);
        else lines[s.axis].set(k, [s]);
      }
    },
    overlaps(s: PlacedSegment): number {
      let n = 0;
      const k = Math.floor(s.pos / OVERLAP_TOL);
      for (let near = k - 1; near <= k + 1; near++)
        for (const p of lines[s.axis].get(near) ?? []) if (segmentsCollinearOverlap(s, p)) n++;
      return n;
    },
  };
}

/** The detours of a side-port wire: out to one of `exits`, along a lane at one of `ys`, in from one of `entries` (each
 *  exit and entry a step further from its port, the first one the stub). */
export type Lanes = { exits: number[]; entries: number[]; ys: number[] };

/** One run of a wire: the blocks it hits (Hits) and how many placed runs of other wires it draws over (-1: not yet
 *  counted). */
type Run = Hits & { over: number; wire: RouteInput; a: Point; b: Point; isLast: boolean };

/**
 * One pass's choices: `meets` says what a route runs into, `pick` gives the best of a wire's candidates and detours,
 * `place` keeps the chosen route so that later wires keep off it. `wires` are all the wires the pass asks about.
 */
export function routeSearch(wires: readonly RouteInput[], obstacles: readonly Obstacle[], clearance: number) {
  const blocks = blockIndex(obstacles, clearance);
  const placed = placedIndex();
  const keys = new Map(
    wires.map((w) => [
      w,
      [portKey(w.source, w.sourceHandle, w.sourceName), portKey(w.target, w.targetHandle, w.targetName)],
    ]),
  );
  const seen = new Int32Array(obstacles.length);
  let stamp = 0;

  /** The blocks these runs hit, each once however many runs hit it. */
  const blocked = (runs: readonly Run[], which: keyof Hits) => {
    stamp++;
    let n = 0;
    for (const r of runs)
      for (const i of r[which])
        if (seen[i] !== stamp) {
          seen[i] = stamp;
          n++;
        }
    return n;
  };
  /** The placed runs of other wires this one draws over, counted when first asked: the blocks rule most runs out. */
  const over = (r: Run) => {
    if (r.over < 0) {
      const [sKey, tKey] = keys.get(r.wire)!;
      const still = r.a[0] === r.b[0] && r.a[1] === r.b[1];
      r.over = still
        ? 0
        : placed.overlaps(segmentOf(r.a, r.b, r.wire.id, sKey, tKey, false, r.isLast, r.wire.undirected));
    }
    return r.over;
  };
  const overlapping = (runs: readonly Run[]) => {
    let n = 0;
    for (const r of runs) n += over(r);
    return n;
  };
  /** One run of `wire`, from `a` to `b`. */
  const run = (wire: RouteInput, a: Point, b: Point, isFirst: boolean, isLast: boolean): Run => {
    const { raw, pad } = blocks(a, b, wire.source, wire.target, isFirst, isLast);
    return { raw, pad, over: -1, wire, a, b, isLast };
  };
  const runsOf = (w: RouteInput, points: readonly Point[]) =>
    points.slice(1).map((b, i) => run(w, points[i], b, i === 0, i === points.length - 2));

  return {
    /** The blocks a route runs through and passes too close to, and the placed runs it draws over. */
    meets(w: RouteInput, points: readonly Point[]) {
      const runs = runsOf(w, points);
      return { through: blocked(runs, "raw"), close: blocked(runs, "pad"), over: overlapping(runs) };
    },

    place(w: RouteInput, points: readonly Point[]) {
      const [sKey, tKey] = keys.get(w)!;
      placed.add(segmentsOf(points, w.id, sKey, tKey, w.undirected));
    },

    /**
     * The least route: by the blocks it runs through, then those it passes too close to, then the runs of other wires
     * it draws over, then its length and turns (whole pixels: float noise picks no route), then its place: the
     * candidates in their order, then the detours by exit, entry and lane.
     */
    pick(w: RouteInput, candidates: readonly Point[][], lanes: Lanes | null): Point[] {
      let bestPoints = candidates[0];
      let best = [Infinity, Infinity, Infinity, Infinity, Infinity];
      const before = (through: number, close: number, drawnOver: number, cost: number, order: number) =>
        through !== best[0]
          ? through < best[0]
          : close !== best[1]
            ? close < best[1]
            : drawnOver !== best[2]
              ? drawnOver < best[2]
              : cost !== best[3]
                ? cost < best[3]
                : order < best[4];
      /** What these runs would score at this cost and place, when that comes before the best so far; else null. Part
       *  of a route's runs never scores more than all of them, so a part that does not come before rules it out. */
      const better = (runs: readonly Run[], cost: number, order: number, more = 0): number[] | null => {
        const through = blocked(runs, "raw") + more;
        if (through > best[0]) return null;
        const close = blocked(runs, "pad");
        if (through === best[0] && close > best[1]) return null;
        const drawnOver = overlapping(runs);
        return before(through, close, drawnOver, cost, order) ? [through, close, drawnOver, cost, order] : null;
      };
      const consider = (points: Point[], order: number) => {
        const cost = Math.round(manhattanLength(points)) + 18 * Math.max(0, points.length - 2);
        // into a port from inside its block counts as a block more: it reads as a wire to another port
        const wrong =
          Number(inward(points, w.sourcePosition ?? "right")) +
          Number(inward([...points].reverse(), w.targetPosition ?? "left"));
        const score = better(runsOf(w, points), cost, order, wrong);
        if (score) [best, bestPoints] = [score, points];
      };
      candidates.forEach(consider);
      if (!lanes) return bestPoints;

      // Tens of thousands of detours on a large canvas: the shortest lanes are taken first, and whatever cannot come
      // before the best found is skipped.
      const { exits, entries, ys } = lanes;
      const s: Point = [w.sx, w.sy];
      const t: Point = [w.tx, w.ty];
      const out = exits.map((ex) => run(w, s, [ex, w.sy], true, false));
      const into = entries.map((nx) => run(w, [nx, w.ty], t, false, true));
      // every detour has at least the two stubs (one line, counted once, where the ports are level)
      const stubs = [out[0], into[0]];
      const floor = [
        blocked(stubs, "raw"),
        blocked(stubs, "pad"),
        w.sy === w.ty ? Math.max(over(out[0]), over(into[0])) : overlapping(stubs),
      ];
      // the stretch of a lane that every exit and entry cover, when all exits are on one side of all entries
      const [exitLow, exitHigh] = [Math.min(...exits), Math.max(...exits)];
      const [entryLow, entryHigh] = [Math.min(...entries), Math.max(...entries)];
      const core: [number, number] | null =
        exitHigh < entryLow ? [exitHigh, entryLow] : entryHigh < exitLow ? [entryHigh, exitLow] : null;
      const rise = (y: number) => Math.abs(y - w.sy) + Math.abs(w.ty - y);
      for (const i of ys.map((_, i) => i).sort((a, b) => rise(ys[a]) - rise(ys[b]))) {
        const y = ys[i];
        // no detour on this lane, or on a later one, is shorter than this
        const least = Math.round(rise(y) + Math.abs(w.tx - w.sx)) - 1;
        const beaten =
          best[0] !== floor[0]
            ? best[0] < floor[0]
            : best[1] !== floor[1]
              ? best[1] < floor[1]
              : best[2] !== floor[2]
                ? best[2] < floor[2]
                : best[3] < least;
        if (beaten) break;
        // the stubs, the lane and the two climbs are each a run of their own (none has no length)
        const plain = y !== w.sy && y !== w.ty;
        const mid = plain && core ? run(w, [core[0], y], [core[1], y], false, false) : null;
        if (mid && !better([out[0], mid, into[0]], least, -1)) continue;
        const ups: (Run | undefined)[] = [];
        for (let k = 0; k < exits.length; k++) {
          const ex = exits[k];
          const down = run(w, [ex, w.sy], [ex, y], false, false);
          if (plain && !better(mid ? [out[k], down, mid, into[0]] : [out[k], down], least, -1)) continue;
          for (let j = 0; j < entries.length; j++) {
            const nx = entries[j];
            const order = candidates.length + (k * entries.length + j) * ys.length + i;
            const points = (): Point[] => [s, [ex, w.sy], [ex, y], [nx, y], [nx, w.ty], t];
            if (!plain || ex === nx) {
              consider(simplify(points()), order);
              continue;
            }
            // five runs and four corners: the length is what manhattanLength adds up, without making the points
            const length =
              Math.abs(ex - w.sx) + Math.abs(y - w.sy) + Math.abs(nx - ex) + Math.abs(w.ty - y) + Math.abs(w.tx - nx);
            const cost = Math.round(length) + 18 * 4;
            if (!before(floor[0], floor[1], floor[2], cost, order)) continue;
            const up = (ups[j] ??= run(w, [nx, y], [nx, w.ty], false, false));
            if (!better(mid ? [out[k], down, mid, up, into[j]] : [out[k], down, up, into[j]], cost, order)) continue;
            const score = better([out[k], down, run(w, [ex, y], [nx, y], false, false), up, into[j]], cost, order);
            if (score) [best, bestPoints] = [score, points()];
          }
        }
      }
      return bestPoints;
    },
  };
}
