// The wires that share a port, directly or through others, are one node, and are drawn as one tree: joined from each port
// outwards (joinNets), with a dot wherever three ends of it meet (branchPoints). The router leads each wire on its own
// (wireRouting.ts) and lets one run along another of its node wherever it likes; here they become one line.

import { manhattanLength, simplify } from "./routeSearch.ts";
import type { Obstacle, Point } from "./wireRouting.ts";

/** A wire as these rules read it: its two ports (two wires that name a port alike share it) and its corners. */
export type NetWire = {
  id: string;
  ports: readonly [string, string];
  /** From the first port to the second: every run level or upright. */
  points: readonly Point[];
};

/** The wires that share a port, directly or through others: one list each. */
export function netsOf<W extends NetWire>(wires: readonly W[]): W[][] {
  const up = new Map<string, string>();
  const find = (port: string): string => {
    const next = up.get(port);
    if (next === undefined) return port;
    const top = find(next);
    up.set(port, top);
    return top;
  };
  for (const w of wires) {
    const a = find(w.ports[0]);
    const b = find(w.ports[1]);
    if (a !== b) up.set(a, b);
  }
  const nets = new Map<string, W[]>();
  for (const w of wires) {
    const top = find(w.ports[0]);
    const net = nets.get(top);
    if (net) net.push(w);
    else nets.set(top, [w]);
  }
  return [...nets.values()];
}

const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
/** Is `p` on the run from `a` to `b`, its ends included? */
const on = (p: Point, a: Point, b: Point) =>
  (a[0] === b[0] && p[0] === a[0] && (p[1] - a[1]) * (p[1] - b[1]) <= 0) ||
  (a[1] === b[1] && p[1] === a[1] && (p[0] - a[0]) * (p[0] - b[0]) <= 0);

/** `points` with no run that doubles back or pauses: of three on one line the middle one goes. */
export function straightened(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    while (out.length > 1) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      if (!(a[0] === p[0] && b[0] === p[0]) && !(a[1] === p[1] && b[1] === p[1])) break;
      out.pop();
    }
    if (!out.length || !same(out[out.length - 1], p)) out.push([p[0], p[1]]);
  }
  return out;
}

/** One level or upright line: the stretches of it that are drawn, and where on it a run turns or ends (sorted). */
type Line = { drawn: [number, number][]; stops: number[] };

/** The first place in the sorted `stops` that isn't before `x`. */
function seek(stops: readonly number[], x: number) {
  let [lo, hi] = [0, stops.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stops[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The parts a route runs under, by their place in `parts`: each run looks only at those in the band of its line. */
export function underParts(parts: readonly Obstacle[]) {
  const BAND = 64;
  /** A part as the runs of one axis see it: the lines it is on (`near` to `far`) and where along them. */
  type Box = { i: number; near: number; far: number; from: number; to: number };
  const bands = [new Map<number, Box[]>(), new Map<number, Box[]>()] as const;
  const add = (k: 0 | 1, box: Box) => {
    for (let n = Math.floor(box.near / BAND); n <= Math.floor(box.far / BAND); n++) {
      const band = bands[k].get(n);
      if (band) band.push(box);
      else bands[k].set(n, [box]);
    }
  };
  for (const [i, o] of parts.entries()) {
    add(0, { i, near: o.y, far: o.y + o.height, from: o.x, to: o.x + o.width });
    add(1, { i, near: o.x, far: o.x + o.width, from: o.y, to: o.y + o.height });
  }
  const run = (points: readonly Point[]) => {
    const out: number[] = [];
    for (let j = 1; j < points.length; j++) {
      const a = points[j - 1];
      const b = points[j];
      const k = a[1] === b[1] ? 0 : 1;
      const at = a[1 - k];
      const band = bands[k].get(Math.floor(at / BAND));
      if (!band) continue;
      const lo = Math.min(a[k], b[k]);
      const hi = Math.max(a[k], b[k]);
      for (const box of band) if (at > box.near && at < box.far && hi > box.from && lo < box.to) out.push(box.i);
    }
    return out;
  };
  /** Does a part reach into the strip between the lines `a` and `b` of axis `k`, from `lo` to `hi`? */
  const between = (k: 0 | 1, a: number, b: number, lo: number, hi: number) => {
    const near = Math.min(a, b);
    const far = Math.max(a, b);
    for (let n = Math.floor(near / BAND); n <= Math.floor(far / BAND); n++)
      for (const box of bands[k].get(n) ?? [])
        if (far > box.near && near < box.far && hi > box.from && lo < box.to) return true;
    return false;
  };
  return Object.assign(run, { between });
}
type Under = ReturnType<typeof underParts>;

/**
 * The lines drawn for one node, looked up by where they are, so that a node of many wires costs no more for each.
 * In all of this `k` is the axis a run goes along: 0 a level run, on the line of its y; 1 an upright one, of its x.
 * With `partsUnder`, no wire is led under a part that its own route does not go under.
 */
function drawnLines(partsUnder?: Under) {
  const lines = [new Map<number, Line>(), new Map<number, Line>()];
  const line = (k: number, p: Point) => {
    const found = lines[k].get(p[1 - k]) ?? { drawn: [], stops: [] };
    lines[k].set(p[1 - k], found);
    return found;
  };
  /** The drawn stretch of the level or upright line through `p` that `p` lies on. */
  const under = (k: number, p: Point) => lines[k].get(p[1 - k])?.drawn.find(([lo, hi]) => lo <= p[k] && p[k] <= hi);
  const stop = (p: Point) => {
    for (const k of [0, 1]) {
      const { stops } = line(k, p);
      const i = seek(stops, p[k]);
      if (stops[i] !== p[k]) stops.splice(i, 0, p[k]);
    }
  };
  /** Does a run end or turn here, so that the level and the upright line through `p` are joined, not only crossed? */
  const joined = (p: Point) => {
    const stops = lines[0].get(p[1])?.stops;
    return !!stops && stops[seek(stops, p[0])] === p[0];
  };
  /**
   * Is every run of `points` drawn, with no turn back and no turn where two lines only cross? Then it is the way along
   * the lines already.
   */
  const drawnAll = (points: readonly Point[]) =>
    points.every((b, i) => {
      if (i === 0) return true;
      const [a, c] = [points[i - 1], points[i + 1]];
      const k = a[1] === b[1] ? 0 : 1;
      const s = under(k, a);
      if (!s || s[0] > b[k] || b[k] > s[1]) return false;
      if (!c) return true;
      const on = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      // straight on (the same line), or a turn the drawn lines make too
      return on > 0 || (on === 0 && joined(b));
    });
  /** The corners of the way along the lines from one point on them to another (in a tree there is one), or null. */
  const way = (from: Point, to: Point): Point[] | null => {
    stop(to);
    const came = new Map<string, Point | null>([[`${from}`, null]]);
    const queue = [from];
    for (let i = 0; i < queue.length && !came.has(`${to}`); i++) {
      const p = queue[i];
      for (const k of [0, 1]) {
        const s = under(k, p);
        if (!s) continue;
        const { stops } = line(k, p);
        const at = seek(stops, p[k]);
        for (const x of [stops[at - 1], stops[at + 1]]) {
          if (x === undefined || x < s[0] || x > s[1]) continue;
          const q: Point = k === 0 ? [x, p[1]] : [p[0], x];
          if (came.has(`${q}`)) continue;
          came.set(`${q}`, p);
          queue.push(q);
        }
      }
    }
    if (!came.has(`${to}`)) return null;
    const back = [to];
    for (let p = came.get(`${to}`); p; p = came.get(`${p}`)) back.push(p);
    return back.reverse();
  };
  /**
   * How far from `a` the run to `b` still meets what is drawn: with a turn or an end of either on the other (a line it
   * runs along has one or the other where they stop being side by side). Crossing square is no meeting. -1: it never does.
   */
  const meets = (a: Point, b: Point) => {
    const k = a[1] === b[1] ? 0 : 1;
    if (under(0, b) || under(1, b)) return Math.abs(b[k] - a[k]);
    const stops = lines[k].get(a[1 - k])?.stops ?? [];
    const at = seek(stops, b[k]);
    const x = b[k] > a[k] && stops[at] !== b[k] ? stops[at - 1] : stops[at];
    return x !== undefined && (x - a[k]) * (b[k] - x) >= 0 ? Math.abs(x - a[k]) : -1;
  };
  return {
    add(points: readonly Point[]) {
      for (let i = 0; i + 1 < points.length; i++) {
        const [a, b] = [points[i], points[i + 1]];
        if (same(a, b)) continue;
        const k = a[1] === b[1] ? 0 : 1;
        const on = line(k, a);
        let [lo, hi] = [Math.min(a[k], b[k]), Math.max(a[k], b[k])];
        // one with what it touches on its line
        on.drawn = on.drawn.filter(([c, d]) => {
          if (d < lo || c > hi) return true;
          [lo, hi] = [Math.min(lo, c), Math.max(hi, d)];
          return false;
        });
        on.drawn.push([lo, hi]);
        stop(a);
        stop(b);
      }
    },
    /** In how many of the four directions a line leads on from `p`. */
    ways(p: Point) {
      let n = 0;
      for (const k of [0, 1]) {
        const s = under(k, p);
        if (s) n += Number(s[0] < p[k]) + Number(s[1] > p[k]);
      }
      return n;
    },
    /**
     * `points`, led along these lines from its first port as far as the last place where it meets them, and on from
     * there as it was: so it shares their line from the port, leaves it once and never runs on it again.
     */
    follow(points: readonly Point[]): Point[] {
      let [walked, far, after] = [0, 0, 0];
      let last: Point | null = null;
      for (let i = 0; i + 1 < points.length; i++) {
        const [a, b] = [points[i], points[i + 1]];
        if (same(a, b)) continue;
        const t = meets(a, b);
        if (t >= 0 && walked + t > far) {
          [far, after] = [walked + t, i + 1];
          last = [a[0] + Math.sign(b[0] - a[0]) * t, a[1] + Math.sign(b[1] - a[1]) * t];
        }
        walked += manhattanLength([a, b]);
      }
      // most often it runs on them all that way already: then no way needs looking for
      if (!last || drawnAll([...points.slice(0, after), last])) return [...points];
      const along = way(points[0], last);
      // not where that would put it under a part its own route keeps out of
      const own = partsUnder?.(points) ?? [];
      return along && !partsUnder?.(along).some((part) => !own.includes(part))
        ? simplify([...along, ...points.slice(after)])
        : [...points];
    },
  };
}

/**
 * The wires of each node as one tree: each runs along what is already drawn from its port as far as it gets, then on its
 * own. A wire with `fixed` (its saved bends) stays as it is. Only takes ink away: what comes back runs on lines that
 * were there, and none that lies under one of the `parts`. The corners of the wires that moved, by id.
 */
export function joinNets(
  wires: readonly (NetWire & { fixed?: boolean })[],
  parts: readonly Obstacle[] = [],
): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  const under = underParts(parts);
  for (const net of netsOf(wires)) {
    if (net.length < 2) continue;
    const lines = drawnLines(under);
    const reached = new Set<string>();
    // a route may run out of its port and back up its own line: it goes straight, unless that puts it under a part
    const tidy = (points: readonly Point[]) => {
      const straight = straightened(points);
      if (straight.length === points.length) return straight;
      const had = under(points);
      return under(straight).every((part) => had.includes(part)) ? straight : [...points];
    };
    const draw = (w: NetWire, points: readonly Point[]) => {
      lines.add(points);
      for (const port of w.ports) reached.add(port);
    };
    for (const w of net) if (w.fixed) draw(w, w.points);
    // the shortest first: they make the line the others run along. One that runs under a part comes after those that
    // don't, and is led out from under it where they offer a way.
    const rest = net
      .filter((w) => !w.fixed)
      .map((w) => [Number(under(w.points).length > 0), manhattanLength(w.points), w] as const)
      .sort(([p, a, v], [q, b, w]) => p - q || a - b || (v.id < w.id ? -1 : v.id > w.id ? 1 : 0))
      .map(([, , w]) => w);
    while (rest.length) {
      const [w] = rest.splice(
        Math.max(
          0,
          rest.findIndex((r) => r.ports.some((port) => reached.has(port))),
        ),
        1,
      );
      // led from the end that is drawn to already
      const back = !reached.has(w.ports[0]) && reached.has(w.ports[1]);
      const own = tidy(w.points);
      const points = tidy(lines.follow(back ? own.reverse() : own));
      draw(w, points);
      if (back) points.reverse();
      if (`${points}` !== `${w.points}`) out.set(w.id, points);
    }
  }
  return out;
}

/** Meeting places closer than this share one dot, and a wire's corner this close to a dot stays square. */
const DOT_ROOM = 6;
/** `a` and `b` are that close. */
export const atDot = (a: Point, b: Point) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < DOT_ROOM;
/** The nearest to a port's centre that a dot is read beside the port. */
const BESIDE = 10;

/** Does `points` run through `p`? */
const through = (points: readonly Point[], p: Point) => points.some((a, i) => i > 0 && on(p, points[i - 1], a));

/**
 * The wires of `net` that run through a point, in the net's order: looked up by the level and the upright line of the
 * point, since a net of hundreds of wires is asked at each of its corners.
 */
function runsThrough<W extends NetWire>(net: readonly W[]) {
  /** A run on a line: from, to, and its wire's place in `net`. */
  type Run = [number, number, number];
  const upright = new Map<number, Run[]>(); // by their x
  const level = new Map<number, Run[]>(); // by their y
  const put = (lines: Map<number, Run[]>, line: number, a: number, b: number, i: number) => {
    const run: Run = [Math.min(a, b), Math.max(a, b), i];
    const there = lines.get(line);
    if (there) there.push(run);
    else lines.set(line, [run]);
  };
  for (const [i, { points }] of net.entries())
    for (let j = 1; j < points.length; j++) {
      const [a, b] = [points[j - 1], points[j]];
      if (a[0] === b[0]) put(upright, a[0], a[1], b[1], i);
      if (a[1] === b[1]) put(level, a[1], a[0], b[0], i);
    }
  return (p: Point): W[] => {
    const found = new Set<number>();
    for (const [from, to, i] of upright.get(p[0]) ?? []) if (from <= p[1] && p[1] <= to) found.add(i);
    for (const [from, to, i] of level.get(p[1]) ?? []) if (from <= p[0] && p[0] <= to) found.add(i);
    return [...found].sort((a, b) => a - b).map((i) => net[i]);
  };
}

/** The `points` within a dot's room of a point, in their order: looked up by squares of that size. */
function nearby(points: readonly Point[]) {
  const squares = new Map<string, number[]>();
  const square = (p: Point, dx = 0, dy = 0) =>
    `${Math.floor(p[0] / DOT_ROOM) + dx},${Math.floor(p[1] / DOT_ROOM) + dy}`;
  for (const [i, p] of points.entries()) {
    const there = squares.get(square(p));
    if (there) there.push(i);
    else squares.set(square(p), [i]);
  }
  return (p: Point): Point[] => {
    const found: number[] = [];
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1])
        for (const i of squares.get(square(p, dx, dy)) ?? []) if (atDot(points[i], p)) found.push(i);
    return found.sort((a, b) => a - b).map((i) => points[i]);
  };
}

/** A net's wires as besidePort looks them up: those through a point, and the ports near one. */
type Looked<W extends NetWire> = { runs: (p: Point) => W[]; ports: (p: Point) => Point[] };

/**
 * Where a dot stands for the meeting at `p`: there, but beside the port where `p` is in one. It goes back along the run
 * of a wire that ends at that port, as far as `BESIDE` and as every wire of the net through `p` runs with it, so it
 * stays on the piece they share; where they share none (one comes in from the side just before the port), it stays.
 */
function besidePort(p: Point, { runs, ports }: Looked<NetWire>): Point {
  const port = ports(p)[0];
  if (!port) return p;
  const here = runs(p);
  for (const w of runs(port)) {
    const end = same(w.points[0], port) ? 0 : same(w.points[w.points.length - 1], port) ? w.points.length - 1 : -1;
    const next = end < 0 ? undefined : w.points[end ? end - 1 : 1];
    if (!next) continue;
    const k = port[1] === next[1] ? 0 : 1;
    const dir = Math.sign(next[k] - port[k]);
    for (let off = BESIDE; off > Math.abs(p[k] - port[k]); off--) {
      const at: Point = [port[0], port[1]];
      at[k] += dir * off;
      if (here.every((v) => through(v.points, at)) && !ports(at).some((e) => !same(e, port))) return at;
    }
  }
  return p;
}

/**
 * Where three ends of one node's wires meet (a block diagram's junction dot): three lines, or two and a port that one
 * wire ends in while another runs on past it. Each wire gets the dots it runs through, so it can draw them and keep
 * those corners square.
 */
export function branchPoints(wires: readonly NetWire[]): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  for (const net of netsOf(wires)) {
    if (net.length < 2) continue;
    const lines = drawnLines();
    for (const w of net) lines.add(w.points);
    const corners = new Map(net.flatMap((w) => w.points.map((p) => [`${p}`, p])));
    const ends = net.flatMap((w) => [w.points[0], w.points[w.points.length - 1]]);
    const ports = new Set(ends.map((p) => `${p}`));
    const looked = { runs: runsThrough(net), ports: nearby(ends) };
    /** Is a wire led past `p`, a port where another ends, to somewhere else? */
    const passed = (p: Point) =>
      ports.has(`${p}`) && looked.runs(p).some((v) => !same(v.points[0], p) && !same(v.points[v.points.length - 1], p));
    const dots: Point[] = [];
    // in one order, whichever wire is listed first
    for (const p of [...corners.values()].sort(([a, b], [c, d]) => a - c || b - d)) {
      if (lines.ways(p) + Number(passed(p)) < 3) continue;
      const at = besidePort(p, looked);
      const near = dots.find((q) => atDot(at, q));
      const dot = near ?? at;
      if (!near) dots.push(dot);
      for (const w of looked.runs(p)) {
        const list = out.get(w.id);
        if (!list) out.set(w.id, [dot]);
        else if (!list.includes(dot)) list.push(dot);
      }
    }
  }
  return out;
}
