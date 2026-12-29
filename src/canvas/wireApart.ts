// Wires of different names never run on each other (keepApart). The elements of an array port and the members of a bus
// stand at one handle, each a node of its own (wireNets.ts), and what the router leads from there may share a line: the
// trunks of two elements turning at one place, one's way into a part on the other's way out. As in channel routing:
// where runs of several names lie on one line, each name gets a track of its own, a few pixels from the next.

import { netsOf, straightened, underParts, type NetWire } from "./wireNets.ts";
import type { Obstacle, Point } from "./wireRouting.ts";

/** Lines of two names closer than this read as one. */
const NEAR = 4;
/** Two on one line that end closer than this, two dots wide, read as one too. */
const GAP = 8;
const TRACK = 5;
const BACK = 24;
const PASSES = 8;

export type NamedWire = NetWire & {
  /** Its two ports as handles, without the names: nodes that meet in one of these are told apart. */
  handles: readonly [string, string];
  /** Its saved bends: it stays as it is. */
  fixed?: boolean;
  /** How far it runs straight out of each port, where that is less than the others (a narrow gap). */
  stubs?: readonly [number, number];
};

type Wire = NamedWire & { net: number };
// field by field, not spread: a spread of every wire was a third of the whole separating
const wireOf = (w: NamedWire, net: number, points: readonly Point[]): Wire => ({
  id: w.id,
  ports: w.ports,
  handles: w.handles,
  fixed: w.fixed,
  stubs: w.stubs,
  points,
  net,
});
/** A port a run starts or ends at: its handle, and where along the run. */
type End = { handle: string; along: number };
/** What one name draws in one piece on one line, along axis `k` (0 level, 1 upright) at `at`, from `lo` to `hi`. */
type Stretch = {
  net: number;
  at: number;
  lo: number;
  hi: number;
  ports: End[];
  /** Where its wires leave the line, and to which side of it: what the order of the tracks goes by. */
  turns: { along: number; side: number }[];
  /** Its runs: the wire's place in the list, and the segment's in the wire. */
  runs: [number, number][];
};

/** How far the runs of two handles' wires may lie on each other from a port they share: the lines start there. */
type Reach = (handle: string) => number;

/** Each run of the wire at place `w` along axis `k`, a stretch of its own, pushed on `out`. */
function runsOf(k: 0 | 1, wire: Wire, w: number, out: Stretch[]) {
  const { points: p, net, handles } = wire;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i];
    const b = p[i + 1];
    if (a[1 - k] !== b[1 - k] || a[k] === b[k]) continue;
    const run: Stretch = {
      net,
      at: a[1 - k],
      lo: Math.min(a[k], b[k]),
      hi: Math.max(a[k], b[k]),
      ports: [],
      turns: [],
      runs: [[w, i]],
    };
    if (i === 0) run.ports.push({ handle: handles[0], along: a[k] });
    else run.turns.push({ along: a[k], side: Math.sign(p[i - 1][1 - k] - a[1 - k]) });
    if (i + 2 === p.length) run.ports.push({ handle: handles[1], along: b[k] });
    else run.turns.push({ along: b[k], side: Math.sign(p[i + 2][1 - k] - b[1 - k]) });
    out.push(run);
  }
}

/** One name's runs that touch on a line made one: `runs` in line order, and the first of those made one takes the rest. */
function merged(runs: readonly Stretch[]): Stretch[] {
  const out: Stretch[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (last && last.at === run.at && last.net === run.net && run.lo <= last.hi) {
      last.hi = Math.max(last.hi, run.hi);
      last.ports.push(...run.ports);
      last.turns.push(...run.turns);
      last.runs.push(...run.runs);
    } else out.push(run);
  }
  return out;
}

const lineOrder = (s: Stretch, t: Stretch) => s.at - t.at || s.net - t.net || s.lo - t.lo;

function stretchesOf(k: 0 | 1, wires: readonly Wire[]): Stretch[] {
  const runs: Stretch[] = [];
  for (let w = 0; w < wires.length; w++) runsOf(k, wires[w], w, runs);
  return merged(runs.sort(lineOrder));
}

/** Would the two, of different names and on one line, read as one somewhere along it? */
function meet(s: Stretch, t: Stretch, reach: Reach) {
  if (s.net === t.net) return false;
  let from = Math.max(s.lo, t.lo);
  let to = Math.min(s.hi, t.hi);
  if (to <= from) {
    if (from - to >= GAP) return false;
    [from, to] = [to - 1, from + 1];
  }
  // what is left of the stretch they share, without the reach of the ports they share
  let pieces: number[][] | undefined;
  for (const a of s.ports)
    for (const b of t.ports)
      if (a.handle === b.handle)
        pieces = (pieces ?? [[from, to]]).flatMap(([lo, hi]) => [
          [lo, Math.min(hi, a.along - reach(a.handle))],
          [Math.max(lo, a.along + reach(a.handle)), hi],
        ]);
  return pieces ? pieces.some(([lo, hi]) => hi - lo > 1) : to - from > 1;
}

/** Do they read as one line with `s` on the line at `at`? */
const clash = (s: Stretch, t: Stretch, at: number, reach: Reach) => Math.abs(at - t.at) < NEAR && meet(s, t, reach);

/** The first of `stretches`, sorted by line, that is not before `at`. */
function from(stretches: readonly Stretch[], at: number) {
  let lo = 0;
  let hi = stretches.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (stretches[mid].at < at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * stretchesOf and clashes kept up to date while wires move: only the lines a moved wire left or came to are read again,
 * and only the lines near those are looked at for clashes. Both answer what reading every wire again would.
 */
function keptLines(k: 0 | 1, wires: Wire[], reach: Reach) {
  /** A line: its runs, one for each, and what they make, until one comes or goes. */
  type Line = { runs: Stretch[]; made?: Stretch[] };
  const lines = new Map<number, Line>();
  /** The lines there are, in order. */
  const ats: number[] = [];
  const place = (at: number) => {
    let [lo, hi] = [0, ats.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ats[mid] < at) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const add = (w: number) => {
    const runs: Stretch[] = [];
    runsOf(k, wires[w], w, runs);
    for (const run of runs) {
      let line = lines.get(run.at);
      if (!line) {
        lines.set(run.at, (line = { runs: [] }));
        ats.splice(place(run.at), 0, run.at);
      }
      line.runs.push(run);
      line.made = undefined;
    }
  };
  for (let w = 0; w < wires.length; w++) add(w);
  const made = (at: number) => {
    const line = lines.get(at)!;
    // (merged takes the first of each piece for the whole: copies, so that the runs stay as they are)
    line.made ??= merged(
      line.runs
        .sort((s, t) => lineOrder(s, t) || s.runs[0][0] - t.runs[0][0] || s.runs[0][1] - t.runs[0][1])
        .map((r) => ({ ...r, ports: [...r.ports], turns: [...r.turns], runs: [...r.runs] })),
    );
    return line.made;
  };
  /** The clashes among lines near each other, by the first of them, for as long as those lines stay as they are. */
  const known = new WeakMap<Stretch[], { near: Stretch[][]; found: Stretch[][] }>();
  return {
    /** Put `wire` at place `w`. */
    set(w: number, wire: Wire) {
      const gone: Stretch[] = [];
      runsOf(k, wires[w], w, gone);
      for (const at of new Set(gone.map((r) => r.at))) {
        const line = lines.get(at)!;
        line.runs = line.runs.filter((r) => r.runs[0][0] !== w);
        line.made = undefined;
        if (line.runs.length) continue;
        lines.delete(at);
        ats.splice(place(at), 1);
      }
      wires[w] = wire;
      add(w);
    },
    /** The stretches on the lines between `from` and `to`, in line order. */
    *between(from: number, to: number) {
      for (let i = place(from); i < ats.length && ats[i] < to; i++) if (ats[i] > from) yield* made(ats[i]);
    },
    /** clashes of all the stretches, one by one. */
    *clashes() {
      for (let i = 0, j = 0; i < ats.length; i = j) {
        for (j = i + 1; j < ats.length && ats[j] - ats[j - 1] < NEAR; j++);
        const near = ats.slice(i, j).map(made);
        let had = known.get(near[0]);
        if (!had || had.near.length !== near.length || had.near.some((line, n) => line !== near[n]))
          known.set(near[0], (had = { near, found: clashes(near.flat(), reach) }));
        yield* had.found;
      }
    },
  };
}

/** The place of the first in `list` that `still` does not hold for, where it holds for all before and none after. */
function firstNot<T>(list: readonly T[], still: (item: T) => boolean) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (still(list[mid])) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The stretches that clash, those that clash through others with them: one list each. */
function clashes(stretches: readonly Stretch[], reach: Reach): Stretch[][] {
  const up: number[] = [];
  const top = (i: number): number => (up[i] === undefined || up[i] === i ? i : (up[i] = top(up[i])));
  const found: number[] = [];
  for (let i = 0; i < stretches.length; i++)
    for (let j = i + 1; j < stretches.length && stretches[j].at - stretches[i].at < NEAR; j++)
      if (clash(stretches[i], stretches[j], stretches[i].at, reach)) {
        const a = top(i);
        const b = top(j);
        found.push(i, j);
        up[a] = up[b] = Math.min(a, b);
      }
  if (!found.length) return [];
  const lists = new Map<number, Stretch[]>();
  for (const i of [...new Set(found)].sort((a, b) => a - b)) {
    const list = lists.get(top(i));
    if (list) list.push(stretches[i]);
    else lists.set(top(i), [stretches[i]]);
  }
  return [...lists.values()];
}

/** How many crossings it costs to lay the track of `s` before (above, or left of) that of `t`. */
function crossings(s: Stretch, t: Stretch) {
  let n = 0;
  for (const turn of s.turns) if (turn.side > 0 && t.lo < turn.along && turn.along < t.hi) n++;
  for (const turn of t.turns) if (turn.side < 0 && s.lo < turn.along && turn.along < s.hi) n++;
  // two that leave one port have their order there
  if (s.at > t.at && s.ports.some((a) => t.ports.some((b) => a.handle === b.handle))) n++;
  return n;
}
const order = (s: Stretch, t: Stretch) => crossings(s, t) - crossings(t, s) || s.at - t.at || s.net - t.net;

/**
 * `points` with each segment that `to` names a line for moved to that line of the other axis. A run at a port stays on the
 * port for `column` px and steps over there; null where it is too short for that.
 */
function moved(
  points: readonly Point[],
  k: 0 | 1,
  to: (segment: number) => number | undefined,
  column: (end: 0 | 1, lane: number, to: number) => number,
): Point[] | null {
  const last = points.length - 1;
  const aside = (p: Point, at: number): Point => (k === 0 ? [p[0], at] : [at, p[1]]);
  /** Where the run from `port` to `next` steps over to the line `at`. */
  const step = (end: 0 | 1, port: Point, next: Point, at: number): Point | null => {
    const far = column(end, port[1 - k], at);
    // some of the run has to be left to see on the new line, more of it where the wire turns back there: a line on the
    // other side of the port from where the wire goes on
    const goes = points[end ? last - 2 : 2]?.[1 - k] ?? at;
    const back = (at - port[1 - k]) * (goes - port[1 - k]) < 0;
    if (Math.abs(next[k] - port[k]) < far * (last === 1 ? 2 : 1) + (back ? BACK : GAP)) return null;
    const p: Point = [port[0], port[1]];
    p[k] += Math.sign(next[k] - port[k]) * far;
    return p;
  };
  const out: Point[] = [];
  for (let i = 0; i <= last; i++) {
    const p = points[i];
    const at = (i > 0 ? to(i - 1) : undefined) ?? (i < last ? to(i) : undefined);
    if (at === undefined) out.push(p);
    else if (i > 0 && i < last) out.push(aside(p, at));
    else if (p[1 - k] === at) out.push(p);
    else {
      const q = step(i ? 1 : 0, p, points[i ? i - 1 : 1], at);
      if (!q) return null;
      if (i) out.push(aside(q, at), q, p);
      else out.push(p, q, aside(q, at));
    }
  }
  return straightened(out);
}

/** Would a run beside a moved one come to run the other way, so that the wire winds back and forth? */
function turns(points: readonly Point[], k: 0 | 1, to: ReadonlyMap<number, number>) {
  for (const [i, at] of to) {
    if (i > 0 && (points[i - 1][1 - k] - points[i][1 - k]) * (points[i - 1][1 - k] - at) < 0) return true;
    if (i + 2 < points.length && (points[i + 2][1 - k] - points[i + 1][1 - k]) * (points[i + 2][1 - k] - at) < 0)
      return true;
  }
  return false;
}

/** How far the runs from `a` to `b` and from `c` to `d` lie on each other: nothing unless they are on one line. */
function together(a: Point, b: Point, c: Point, d: Point) {
  const k = a[1] === b[1] ? 0 : 1;
  if (c[1 - k] !== a[1 - k] || d[1 - k] !== a[1 - k]) return 0;
  return Math.min(Math.max(a[k], b[k]), Math.max(c[k], d[k])) - Math.max(Math.min(a[k], b[k]), Math.min(c[k], d[k]));
}

/** Does `now`, moved from `was`, come to lie on one of `others` with a run that it didn't have there? */
function onto(now: readonly Point[], was: readonly Point[], others: readonly Wire[]) {
  return now.some((b, i) => {
    if (i === 0) return false;
    const a = now[i - 1];
    const length = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);
    if (was.some((d, j) => j > 0 && together(a, b, was[j - 1], d) >= length)) return false;
    return others.some((o) => o.points.some((d, j) => j > 0 && together(a, b, o.points[j - 1], d) > 0));
  });
}

/** Does `now` leave both its ports the way `was` does, far enough to be seen? */
function leaves(was: readonly Point[], now: readonly Point[]) {
  for (const end of [0, 1]) {
    const a = was[end ? was.length - 1 : 0];
    const b = was[end ? was.length - 2 : 1];
    const c = now[end ? now.length - 1 : 0];
    const d = now[end ? now.length - 2 : 1];
    const along = (d[0] - c[0]) * Math.sign(b[0] - a[0]) + (d[1] - c[1]) * Math.sign(b[1] - a[1]);
    if (along < Math.min(8, Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]))) return false;
  }
  return true;
}

/**
 * `points`, which start at a port with a run of axis `k`, with their turn off that run brought to `column` px from the
 * port: null where the turn comes sooner already, or they don't go on the same way after it.
 */
function turnedSooner(points: readonly Point[], column: (k: 0 | 1, turn: Point) => number): Point[] | null {
  const [port, a, b, c] = points;
  if (!c) return null;
  const k = port[1] === a[1] ? 0 : 1;
  const dir = Math.sign(a[k] - port[k]);
  const far = column(k, b);
  if (Math.sign(c[k] - b[k]) !== dir || (a[k] - port[k]) * dir <= far) return null;
  const at = port[k] + dir * far;
  return points.map((p, i): Point => (i === 1 || i === 2 ? (k === 0 ? [at, p[1]] : [p[0], at]) : p));
}

/**
 * The corners of the wires that had to move aside, by id, so that no two nodes meeting in one handle share a line or
 * have a corner on each other's. `stub` is how far a wire runs straight out of its port, where they may. Where there is
 * no track (saved bends, parts all round), a line stays as it is.
 */
export function keepApart(wires: readonly NamedWire[], parts: readonly Obstacle[], stub: number): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  // the nodes that meet in a handle, directly or through others: those of each group that has two or more
  const groups = netsOf(wires.map((wire) => ({ id: wire.id, ports: wire.handles, points: wire.points, wire })))
    .filter((group) => group.length > 1)
    .map((group) => netsOf(group.map((g) => g.wire)))
    .filter((nets) => nets.length > 1);
  if (!groups.length) return out;
  const under = underParts(parts);
  // every run of the canvas, by axis and line: a track must not lie on a wire of another handle either
  const drawn = [new Map<number, { id: string; at: number; lo: number; hi: number }[]>(), new Map()] as const;
  const draw = (id: string, points: readonly Point[]) => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]];
      const k = a[1] === b[1] ? 0 : 1;
      const line = Math.floor(a[1 - k] / NEAR);
      const list = drawn[k].get(line) ?? [];
      drawn[k].set(line, list);
      list.push({ id, at: a[1 - k], lo: Math.min(a[k], b[k]), hi: Math.max(a[k], b[k]) });
    }
  };
  for (const w of wires) draw(w.id, w.points);

  for (const nets of groups) {
    // in one order, whichever wire is listed first
    const named = nets.map((net): [string, NamedWire[]] => {
      let first = net[0].ports[0];
      for (const w of net) for (const port of w.ports) if (port < first) first = port;
      return [first, net];
    });
    named.sort(([a], [b]) => (a < b ? -1 : 1));
    const given: Wire[] = [];
    for (let i = 0; i < named.length; i++) for (const w of named[i][1]) given.push(wireOf(w, i, w.points));
    const group = [...given];
    const had: number[][] = [];
    const own = new Set(group.map((w) => w.id));
    // a handle with so many names that they leave it closer than two lines may run: its lines step off one after another
    const lanes = new Map<string, number[]>();
    for (const { points, handles } of group) {
      if (points.length < 2) continue;
      for (let end = 0; end < 2; end++) {
        const a = points[end ? points.length - 1 : 0];
        const b = points[end ? points.length - 2 : 1];
        const lane = a[a[1] === b[1] ? 1 : 0];
        const list = lanes.get(handles[end]);
        if (!list) lanes.set(handles[end], [lane]);
        else if (!list.includes(lane)) list.push(lane);
      }
    }
    const fan = new Map<string, number[]>();
    for (const [handle, list] of lanes) {
      if (list.length < 2) continue;
      list.sort((a, b) => a - b);
      if (list.some((lane, i) => lane - list[i - 1] < NEAR)) fan.set(handle, list);
    }
    const reach: Reach = (handle) => stub + NEAR * ((fan.get(handle)?.length ?? 1) - 1);
    // those turn off it one after another, right behind it and not all far along: the topmost first where they turn
    // up, the lowest first where they turn down
    for (let w = 0; fan.size && w < group.length; w++)
      for (let end = 0; end < 2; end++) {
        const wire = group[w];
        const sorted = fan.get(wire.handles[end]);
        if (!sorted || wire.fixed) continue;
        const from = end ? [...wire.points].reverse() : wire.points;
        const own = Math.min(stub, wire.stubs?.[end] ?? stub);
        const points = turnedSooner(from, (k, turn) => {
          const rank = sorted.indexOf(from[0][1 - k]);
          return own + NEAR * (turn[1 - k] < from[0][1 - k] ? rank : sorted.length - 1 - rank);
        });
        if (!points) continue;
        had[w] ??= under(given[w].points);
        if (under(points).every((part) => had[w].includes(part)))
          group[w] = wireOf(wire, wire.net, end ? points.reverse() : points);
      }

    // upright runs first, which gives the trunks their places, then level ones; a direction is looked at again only after
    // the other one moved some
    const due = [true, true];
    for (let pass = 0; pass < PASSES && (due[0] || due[1]); pass++) {
      const k = pass % 2 ? 0 : 1;
      if (!due[k]) continue;
      due[k] = false;
      const hopeless = new Set<string>();
      for (let tries = 4 * group.length; tries > 0; tries--) {
        const stretches = stretchesOf(k, group);
        const key = (list: readonly Stretch[]) => list.map((s) => `${s.net},${s.at},${s.lo}`).join();
        let found = clashes(stretches, reach);
        if (hopeless.size) found = found.filter((list) => !hopeless.has(key(list)));
        if (!found.length) break;
        if (!lay(k, stretches, found[0])) hopeless.add(key(found[0]));
        else {
          due[1 - k] = true;
          // a track is free of every other line: the only one to lay is laid
          if (found.length === 1) break;
        }
      }
    }
    for (const [i, w] of group.entries())
      if (w !== given[i]) {
        out.set(w.id, w.points as Point[]);
        draw(w.id, w.points);
      }

    /**
     * A track for each piece of `cluster` that has to give way: true if one moved. The tracks follow one another in the
     * order that crosses least, and two pieces that don't meet may share one. A piece for which there is none stays
     * where it is, and the others go round it.
     */
    function lay(k: 0 | 1, stretches: readonly Stretch[], cluster: readonly Stretch[]): boolean {
      /** May a move close a ring with its node's own lines, and was one refused for that? */
      let mayRing = false;
      let refused = false;
      /** The wires of these pieces with each moved to its line: null if one of them can't go there. */
      const shift = (moves: readonly (readonly [Stretch, number])[]): [number, Wire][] | null => {
        const runs = new Map<number, Map<number, number>>();
        for (const [s, to] of moves) for (const [w, i] of s.runs) runs.set(w, (runs.get(w) ?? new Map()).set(i, to));
        const next: [number, Wire][] = [];
        for (const [w, lines] of runs) {
          const wire = group[w];
          if (wire.fixed || turns(wire.points, k, lines)) return null;
          const node = group.filter((other, i) => other.net === wire.net && !runs.has(i));
          /** The wire with its runs moved, the steps off its ports `out` px from them: null if it can't lie so. */
          const stepped = (out: number) => {
            // off a port where names leave a pixel or two apart, each steps off further along: no two steps lie together
            const column = (end: 0 | 1, lane: number, to: number) => {
              const short = wire.stubs?.[end] ?? stub;
              const sorted = fan.get(wire.handles[end]);
              if (!sorted) return Math.min(out, short);
              const rank = sorted.indexOf(lane);
              return Math.min(stub, short) + NEAR * (to < lane ? rank : sorted.length - 1 - rank);
            };
            const points = moved(wire.points, k, (i) => lines.get(i), column);
            if (!points || points.length < 2 || !leaves(wire.points, points)) return null;
            if (mayRing || !node.length || !onto(points, wire.points, node)) return points;
            refused = true;
            return null;
          };
          // sooner off the port where the usual step doesn't do
          const points = stepped(stub) ?? stepped(stub / 2);
          if (!points) return null;
          // only a part between the old line and the new one can come to be run under
          const hit = moves.some(([s, to]) => under.between(k, s.at, to, s.lo, s.hi)) ? under(points) : [];
          if (hit.length) {
            had[w] ??= under(given[w].points);
            if (hit.some((part) => !had[w].includes(part))) return null;
          }
          next.push([w, wireOf(wire, wire.net, points)]);
        }
        return next;
      };
      const members = new Set(cluster);
      const meets = (some: ReadonlySet<Stretch>, s: Stretch) => {
        for (const t of some) if (clash(s, t, s.at, reach)) return true;
        return false;
      };
      // a run at a port keeps its place for as long as no other such run has it: first one whose short piece at the
      // port another reaches into, as that piece stays in any case
      const stays = new Set<Stretch>();
      const atPort = cluster.filter((s) => s.ports.some((p) => !fan.has(p.handle)));
      const reached = atPort.filter((s) =>
        s.ports.some((p) => cluster.some((t) => t.net !== s.net && t.lo < p.along + stub && t.hi > p.along - stub)),
      );
      for (const s of [...reached, ...atPort]) if (!meets(stays, s)) stays.add(s);
      /** Does `s` lie on a wire of a handle outside this group, on the line `at`? */
      const onOthers = (s: Stretch, at: number) => {
        for (let line = Math.floor(at / NEAR) - 1; line <= Math.floor(at / NEAR) + 1; line++)
          for (const r of drawn[k].get(line) ?? [])
            if (!own.has(r.id) && Math.abs(r.at - at) < NEAR && Math.min(s.hi, r.hi) - Math.max(s.lo, r.lo) > 1)
              return true;
        return false;
      };
      /**
       * The moves that put `s` at `to`, where it may lie: on no line of another name, but for those of this cluster that
       * move too, and on no other handle's unless it is on one as it is. Where it may not, the next line worth a look.
       */
      const free = (s: Stretch, to: number) => {
        for (let i = from(stretches, to - NEAR); i < stretches.length && stretches[i].at < to + NEAR; i++) {
          const t = stretches[i];
          if ((!members.has(t) || stays.has(t)) && clash(s, t, to, reach)) return t.at + NEAR;
        }
        // on its own line it stays as it is
        if (to === s.at) return [];
        if (onOthers(s, to) && !onOthers(s, s.at)) return to + 1;
        return shift([[s, to]]) ?? to + TRACK;
      };
      for (;;) {
        const rows = cluster.filter((s) => !stays.has(s)).sort(order);
        if (!rows.length) return false;
        const still = [...stays];
        const middle = Math.floor((rows.length - 1) / 2);
        const above = still.length ? rows.filter((s) => still.every((t) => order(s, t) < 0)).length : middle;
        const base = still.length ? still[0].at : rows[middle].at;
        // how many the best try placed: the next one has no track, and stays
        let most = 0;
        // a track that closes no ring comes first; where there is none, a ring within one name is the smaller flaw: two
        // names on one line is the fault itself
        refused = false;
        for (mayRing = false; ; mayRing = true) {
          const tried = rows.map(() => new Map<number, ReturnType<typeof free>>());
          // all tracks together, moved to the side that has room for them
          for (let n = 0; n <= 2 * (rows.length + 10); n++) {
            const start = base + TRACK * ((n % 2 ? -(n + 1) / 2 : n / 2) - above);
            const end = start + TRACK * (rows.length + still.length + 4);
            const tracks: number[] = [];
            let at = start;
            let on: Stretch[] = [];
            for (const [i, s] of rows.entries()) {
              // the track of the one before it if they don't meet there; else the next line that is free
              while (at < end) {
                let next = at + TRACK;
                if (!on.some((t) => meet(s, t, reach))) {
                  let found = tried[i].get(at);
                  if (found === undefined) tried[i].set(at, (found = free(s, at)));
                  if (typeof found !== "number") break;
                  // a full step off a line that one of them has
                  if (!on.length) next = found;
                }
                at = next;
                on = [];
              }
              if (at >= end) break;
              tracks.push(at);
              on.push(s);
            }
            if (tracks.length === rows.length) {
              if (rows.every((s, i) => s.at === tracks[i])) return false;
              // the moves as tried, unless two of them are of one wire
              const moves: [number, Wire][] = [];
              for (let i = 0; i < rows.length; i++)
                for (const move of tried[i].get(tracks[i]) as [number, Wire][]) moves.push(move);
              const next =
                new Set(moves.map(([w]) => w)).size === moves.length
                  ? moves
                  : shift(rows.flatMap((s, i) => (s.at === tracks[i] ? [] : [[s, tracks[i]] as const])));
              if (!next) continue;
              for (const [w, wire] of next) group[w] = wire;
              return true;
            }
            most = Math.max(most, tracks.length);
          }
          if (mayRing || !refused) break;
        }
        stays.add(rows[most] ?? rows[0]);
      }
    }
  }
  return out;
}

/**
 * In a gap with no room for two stubs every line turns in its middle (wireRouting.ts), so those of two nodes come to lie
 * on each other there. Each then gets a track of its own across the gap, clear of both ports where there is room:
 * `narrow` is how wide such a gap can be, `port` how far a port reaches into it. Where there is no room for the tracks,
 * not even 2 px apart, the lines stay.
 */
export function spreadGaps(
  wires: readonly NamedWire[],
  parts: readonly Obstacle[],
  narrow: number,
  port: number,
): Map<string, Point[]> {
  const given = netsOf(wires).flatMap((net, i) => net.map((w) => wireOf(w, i, w.points)));
  const group = [...given];
  const under = underParts(parts);
  // lines across the gaps between parts side by side first, then between parts one above the other
  for (const k of [1, 0] as const) {
    // the parts in the order of where they begin across such a line, and of where they end: a line looks outwards from
    // where it is, as far as the first part beside it
    const [starts, ends] = [
      (p: Obstacle) => (k === 1 ? p.x : p.y),
      (p: Obstacle) => (k === 1 ? p.x + p.width : p.y + p.height),
    ];
    const byStart = [...parts].sort((a, b) => starts(a) - starts(b));
    const byEnd = [...parts].sort((a, b) => ends(a) - ends(b));
    const widest = Math.max(0, ...parts.map((p) => ends(p) - starts(p)));
    const gaps = new WeakMap<Stretch, [number, number]>();
    /** The gap a stretch runs along: between the nearest parts on both sides of it, of those beside it. */
    const gapOf = (s: Stretch): [number, number] => {
      const had = gaps.get(s);
      if (had) return had;
      const beside = (p: Obstacle) =>
        k === 1 ? p.y < s.hi && p.y + p.height > s.lo : p.x < s.hi && p.x + p.width > s.lo;
      let [from, to] = [-Infinity, Infinity];
      let n = firstNot(byEnd, (p) => ends(p) <= s.at) - 1;
      while (n >= 0 && !beside(byEnd[n])) n--;
      if (n >= 0) from = ends(byEnd[n]);
      const later = firstNot(byStart, (p) => starts(p) < s.at);
      for (n = later; n < byStart.length && !(beside(byStart[n]) && ends(byStart[n]) > s.at); ) n++;
      if (n < byStart.length) to = starts(byStart[n]);
      // it runs under a part: in no gap
      for (n = later - 1; n >= 0 && starts(byStart[n]) >= s.at - widest - 1; n--)
        if (ends(byStart[n]) > s.at && beside(byStart[n])) [from, to] = [s.at, s.at];
      gaps.set(s, [from, to]);
      return [from, to];
    };
    const lines = keptLines(k, group, () => 0);
    /** Give the lines of `cluster`, all in one gap, their tracks: did they move? */
    const lay = (cluster: readonly Stretch[]) => {
      const around = cluster.map(gapOf);
      const from = Math.max(...around.map((g) => g[0]));
      const to = Math.min(...around.map((g) => g[1]));
      if (!(to - from < narrow)) return false;
      // every line in the gap that one of these runs past shares it out with them, where there is room for them all
      const all = new Set(cluster);
      for (let had = 0; had < all.size; ) {
        had = all.size;
        const lo = Math.min(...[...all].map((s) => s.lo));
        const hi = Math.max(...[...all].map((s) => s.hi));
        for (const s of lines.between(from, to)) if (s.lo < hi && s.hi > lo) all.add(s);
      }
      const rows = (to - from - 4 >= 2 * (all.size - 1) ? [...all] : [...cluster]).sort(order);
      // clear of the ports; in a gap too tight for that, nearer to the parts and to each other rather than on each other
      const clear = Math.max(2, Math.min(port + 1, Math.floor((to - from - NEAR * (rows.length - 1)) / 2)));
      const room = to - from - 2 * clear;
      if (rows.length < 2 || room < 2 * (rows.length - 1)) return false;
      const runs = new Map<number, Map<number, number>>();
      rows.forEach((s, i) => {
        const at = from + clear + Math.round((room * i) / (rows.length - 1));
        for (const [w, run] of s.runs) runs.set(w, (runs.get(w) ?? new Map()).set(run, at));
      });
      const next: [number, Wire][] = [];
      for (const [w, lines] of runs) {
        const wire = group[w];
        const last = wire.points.length - 2;
        // a run at a port stays on it
        if (wire.fixed || lines.has(0) || lines.has(last) || turns(wire.points, k, lines)) break;
        const points = wire.points.map((p, i): Point => {
          const at = lines.get(i) ?? lines.get(i - 1);
          return at === undefined ? p : k === 1 ? [at, p[1]] : [p[0], at];
        });
        const had = under(wire.points);
        if (under(points).some((part) => !had.includes(part))) break;
        next.push([w, wireOf(wire, wire.net, points)]);
      }
      if (next.length !== runs.size) return false;
      for (const [w, wire] of next) lines.set(w, wire);
      return true;
    };
    // the lines are read again only after some moved; each clash is looked at once
    const tried = new Set<string>();
    const keys = new WeakMap<readonly Stretch[], string>();
    const one = () => {
      for (const cluster of lines.clashes()) {
        let key = keys.get(cluster);
        if (key === undefined) keys.set(cluster, (key = cluster.map((s) => `${s.net},${s.at},${s.lo}`).join()));
        if (tried.has(key)) continue;
        tried.add(key);
        if (lay(cluster)) return true;
      }
      return false;
    };
    for (let tries = group.length; tries > 0 && one(); tries--);
  }
  return new Map(group.flatMap((w, i) => (w === given[i] ? [] : [[w.id, straightened(w.points)]])));
}
