import {
  finished,
  lexLess,
  manhattanLength,
  portKey,
  rectOf,
  routeSearch,
  segmentHitsRect,
  segmentsCollinearOverlap,
  segmentsOf,
  simplify,
  untick,
  type Lanes,
  type PlacedSegment,
} from "./routeSearch.ts";
import { keepApart, spreadGaps, type NamedWire } from "./wireApart.ts";
import { atDot, branchPoints, joinNets } from "./wireNets.ts";

export { simplify };

export type Side = "left" | "right" | "top" | "bottom";
export type Point = [number, number];

export type RouteInput = {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
  /** Which element or member an end stands for, where its port stands for several: only the same ones share a line. */
  sourceName?: string;
  targetName?: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  sourcePosition?: Side;
  targetPosition?: Side;
  step?: boolean;
  /** Its ports have no input and no output: the wires at one port run as one line, whichever end stands there. */
  undirected?: boolean;
  /** Saved corners between its two ports, from the source end: it runs along them (squareUp). */
  bends?: readonly Point[];
};

export type Obstacle = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type WireRoute = {
  id: string;
  kind: "forward" | "back" | "step";
  /** The drawn corners, port to port: every segment is horizontal or vertical. */
  points: Point[];
  path: string;
  labelX: number;
  labelY: number;
  /** Where three ends of its node's wires meet on it (branchPoints): a dot each, a square corner. */
  branches?: Point[];
};

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Wires grouped by the port they leave (`source`) or reach (`target`), each group in input order. */
function byPort(wires: readonly RouteInput[], end: "source" | "target"): Map<string, RouteInput[]> {
  const groups = new Map<string, RouteInput[]>();
  for (const w of wires) {
    const key = portKeys(w)[end === "source" ? 0 : 1];
    const list = groups.get(key) ?? [];
    list.push(w);
    groups.set(key, list);
  }
  return groups;
}

const portKeys = (w: RouteInput) =>
  [portKey(w.source, w.sourceHandle, w.sourceName), portKey(w.target, w.targetHandle, w.targetName)] as const;

/**
 * The wires as the router takes them: of those without a direction, one that shares a port with another is turned so that
 * it starts at the port with more of them, where the trunk and its dot are then made as at an output; `undirected` stays
 * set only on these. `turned`: those whose route is to be read the other way round.
 */
function fromHubs(wires: readonly RouteInput[]): { wires: RouteInput[]; turned: Set<string> } {
  const at = new Map<string, number>();
  for (const w of wires) if (w.undirected) for (const k of portKeys(w)) at.set(k, (at.get(k) ?? 0) + 1);
  const turned = new Set<string>();
  const out = wires.map((w) => {
    if (!w.undirected) return w;
    const [from, to] = portKeys(w).map((k) => at.get(k)!);
    if (from === 1 && to === 1) return { ...w, undirected: false };
    if (to <= from) return w;
    turned.add(w.id);
    const { source, sourceHandle, sourceName, sx, sy, sourcePosition } = w;
    const { target, targetHandle, targetName, tx, ty, targetPosition } = w;
    return {
      ...w,
      ...{ source: target, sourceHandle: targetHandle, sourceName: targetName, sx: tx, sy: ty },
      ...{ target: source, targetHandle: sourceHandle, targetName: sourceName, tx: sx, ty: sy },
      sourcePosition: targetPosition ?? "left",
      targetPosition: sourcePosition ?? "right",
    };
  });
  return { wires: out, turned };
}

/** Spacing between the horizontal tracks used by back-wires. */
export function backWireLaneOffset(lane: number): number {
  return Math.max(0, lane) * 18;
}

/** Move each loop's vertical stem sideways too, so its route diverges soon after the port. */
export function backWireExitDistance(lane: number): number {
  return 24 + Math.max(0, lane) * 8;
}

/**
 * Produce an SVG path string for a sequence of points with rounded corners.
 * Corners use quadratic beziers (Q) connecting tangent lines at radius `r`; a corner at a dot of
 * `sharp` (a branch point, where the wire leaves a trunk it shares) stays square.
 */
export function roundedPolyline(
  points: readonly [number, number][],
  radius = 10,
  sharp: readonly Point[] = [],
): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0][0]},${points[0][1]}`;
  if (points.length === 2) return `M ${points[0][0]},${points[0][1]} L ${points[1][0]},${points[1][1]}`;

  let d = `M ${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1];
    const [cx, cy] = points[i];
    const [nx, ny] = points[i + 1];
    const d1 = Math.hypot(cx - px, cy - py);
    const d2 = Math.hypot(nx - cx, ny - cy);
    const ra = sharp.some((p) => atDot(p, [cx, cy])) ? 0 : Math.min(radius, d1 / 2, d2 / 2);
    if (ra < 0.5) {
      d += ` L ${cx},${cy}`;
    } else {
      const a = [cx - Math.sign(cx - px) * ra, cy - Math.sign(cy - py) * ra];
      const b = [cx + Math.sign(nx - cx) * ra, cy + Math.sign(ny - cy) * ra];
      d += ` L ${a[0]},${a[1]} Q ${cx},${cy} ${b[0]},${b[1]}`;
    }
  }
  const last = points[points.length - 1];
  d += ` L ${last[0]},${last[1]}`;
  return d;
}

/** `points` with each end drawn that much nearer along its run, `from` px at the start and `to` at the last point: a
 * run no longer than that stays. */
export function shortened(points: readonly Point[], from: number, to: number): Point[] {
  const out = points.map((p): Point => [p[0], p[1]]);
  for (const [i, next, by] of [
    [0, 1, from],
    [out.length - 1, out.length - 2, to],
  ]) {
    if (!by || !out[next]) continue;
    const [dx, dy] = [out[next][0] - out[i][0], out[next][1] - out[i][1]];
    const length = Math.hypot(dx, dy);
    if (length <= by) continue;
    out[i] = [out[i][0] + (dx / length) * by, out[i][1] + (dy / length) * by];
  }
  return out;
}

/**
 * A step wire's arrowhead (Simplicial's, now the kit's; the annotation arrows take it too): a filled triangle
 * `size` long and `2 * half` wide, its tip on the route's last point, pointing along its last run. The points of an
 * SVG `<polygon>`, or null for a route of fewer than two points.
 */
export function stepArrow(points: readonly Point[], size = 9, half = 4): string | null {
  if (points.length < 2) return null;
  const [a, b] = [points[points.length - 2], points[points.length - 1]];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / length, dy / length];
  const [bx, by] = [b[0] - ux * size, b[1] - uy * size];
  return `${b[0]},${b[1]} ${bx - uy * half},${by + ux * half} ${bx + uy * half},${by - ux * half}`;
}

const DIR: Record<Side, [number, number]> = {
  right: [1, 0],
  left: [-1, 0],
  top: [0, -1],
  bottom: [0, 1],
};

/** How far a wire runs straight out of its port before it may turn. */
const STUB = 16;
/** How far round a port's centre the port is drawn. */
const PORT = 4;
const CLEARANCE = 12;
const LANE_PITCH = 12;
/** How far past its own block's edge a wire runs, out of a port that stands inside the block, before it turns. */
const PAST = 6;
const horizontal = (side: Side) => side === "left" || side === "right";
const OPPOSITE: Record<Side, Side> = { left: "right", right: "left", top: "bottom", bottom: "top" };

/**
 * How far a top or bottom port at `at` stands inside its own block: a block with its name under the plate has its bottom
 * port above the name, well inside what the block takes. 0 for a port at its block's edge, and for a side port.
 */
function deepIn(at: Point, side: Side, own: Obstacle | undefined): number {
  if (!own || horizontal(side)) return 0;
  const d = side === "bottom" ? own.y + own.height - at[1] : at[1] - own.y;
  return d > PORT ? d : 0;
}

/**
 * The straight run out of a port at `at`, facing `side`: `length`, or half the gap to the part in front where that and
 * the stub of a port there don't both fit, so that the wire turns in the gap, not on that part's edge or in its port. Only
 * a part that reaches between the lines `from` and `to`, across which the wire runs, is in front (never `own`, the port's).
 * Out of a port `deep` inside its own block the run goes past that block's edge first, where there is room for a turn.
 */
function stubFrom(
  at: Point,
  side: Side,
  own: string,
  [from, to]: readonly [number, number],
  obstacles: readonly Obstacle[],
  length = STUB,
  deep = 0,
): number {
  const k = horizontal(side) ? 0 : 1;
  const ahead = DIR[side][k];
  const far = deep ? Math.max(length, deep + PAST) : length;
  let gap = far + STUB;
  for (const o of obstacles) {
    // (no lists built here: this runs for every wire against every part)
    const a = k === 0 ? o.x : o.y;
    const size = k === 0 ? o.width : o.height;
    const b = k === 0 ? o.y : o.x;
    const breadth = k === 0 ? o.height : o.width;
    if (o.id === own || b - PORT > to || b + breadth + PORT < from) continue;
    const d = ((ahead > 0 ? a : a + size) - at[k]) * ahead;
    if (d >= 0 && d < gap) gap = d;
  }
  if (gap >= far + STUB) return far;
  // in a gap with no room for a corner clear of both ports there is nothing to stand in
  if (gap < 2 * PORT) return length;
  const past = gap >= deep + 2 * PORT ? deep : 0;
  return past + (gap - past) / 2;
}

/** The line a port at `at` facing `side` stands on: its y where it faces left or right, its x where up or down. */
const lineOf = (at: Point, side: Side) => at[horizontal(side) ? 1 : 0];

function blockingObstacles(
  points: readonly Point[],
  source: string,
  target: string,
  obstacles: readonly Obstacle[],
  pad = CLEARANCE,
): Obstacle[] {
  if (points.length < 2 || obstacles.length === 0) return [];
  const hits: Obstacle[] = [];
  for (const o of obstacles) {
    const endpoint = o.id === source || o.id === target;
    const r = rectOf(o, endpoint ? -1 : pad);
    const startIdx = endpoint ? 1 : 0;
    const endIdx = endpoint ? points.length - 3 : points.length - 2;
    let hit = false;
    for (let i = startIdx; i <= endIdx; i++) {
      if (segmentHitsRect(points[i], points[i + 1], r)) {
        hit = true;
        break;
      }
    }
    if (hit) hits.push(o);
  }
  return hits;
}

export type RouteScore = {
  insideBlocks: number;
  clearanceHits: number;
  collinearOverlaps: number;
  crossings: number;
  bends: number;
  length: number;
};

/** Score routed wires against block obstacles and each other (for auto-arrange candidate selection). */
export function scoreWireRoutes(
  routes: Iterable<WireRoute>,
  wires: readonly RouteInput[],
  obstacles: readonly Obstacle[],
): RouteScore {
  const byId = new Map(wires.map((w) => [w.id, w]));
  const allSegs: PlacedSegment[] = [];
  let insideBlocks = 0;
  let clearanceHits = 0;
  let bends = 0;
  let length = 0;

  for (const r of routes) {
    const w = byId.get(r.id);
    if (!w) continue;
    insideBlocks += blockingObstacles(r.points, w.source, w.target, obstacles, 0).length;
    clearanceHits += blockingObstacles(r.points, w.source, w.target, obstacles, 8).length;
    bends += Math.max(0, r.points.length - 2);
    length += manhattanLength(r.points);
    const [sKey, tKey] = portKeys(w);
    allSegs.push(...segmentsOf(r.points, r.id, sKey, tKey));
  }

  let collinearOverlaps = 0;
  let crossings = 0;
  for (let i = 0; i < allSegs.length; i++) {
    const a = allSegs[i];
    for (let j = i + 1; j < allSegs.length; j++) {
      const b = allSegs[j];
      if (a.wireId === b.wireId || a.sourceKey === b.sourceKey) continue;
      if (a.axis === b.axis) {
        if (segmentsCollinearOverlap(a, b)) collinearOverlaps++;
      } else {
        const h = a.axis === "h" ? a : b;
        const v = a.axis === "v" ? a : b;
        if (v.pos > h.min + 1 && v.pos < h.max - 1 && h.pos > v.min + 1 && h.pos < v.max - 1) {
          crossings++;
        }
      }
    }
  }

  return { insideBlocks, clearanceHits, collinearOverlaps, crossings, bends, length };
}

/**
 * A square route from a port on side `sSide` to one on `tSide`: out of each port by a stub,
 * then one or two turns. `channel` is where the middle run sits (x for side ports, y for top
 * and bottom); absent, halfway. The last argument is the two stubs, shorter in a narrow gap.
 */
// ponytail: no obstacle avoidance for forward wires; a wire may cross a block until dragged.
export function orthoPoints(
  s: Point,
  sSide: Side,
  t: Point,
  tSide: Side,
  channel?: number,
  [out, into]: readonly [number, number] = [STUB, STUB],
): Point[] {
  const [sd, td] = [DIR[sSide], DIR[tSide]];
  const a: Point = [s[0] + sd[0] * out, s[1] + sd[1] * out];
  const b: Point = [t[0] + td[0] * into, t[1] + td[1] * into];
  let mid: Point[];
  if (horizontal(sSide) === horizontal(tSide)) {
    const k = horizontal(sSide) ? 0 : 1; // the axis the ports face along
    const across = (m: number): Point[] =>
      k === 0
        ? [
            [m, a[1]],
            [m, b[1]],
          ]
        : [
            [a[0], m],
            [b[0], m],
          ];
    const along = (m: number): Point[] =>
      k === 0
        ? [
            [a[0], m],
            [b[0], m],
          ]
        : [
            [m, a[1]],
            [m, b[1]],
          ];
    if (sd[k] === td[k])
      mid = across(sd[k] > 0 ? Math.max(a[k], b[k]) : Math.min(a[k], b[k])); // both face the same way
    else if ((b[k] - a[k]) * sd[k] >= 0)
      mid = across(channel ?? (a[k] + b[k]) / 2); // facing each other
    else mid = along((a[1 - k] + b[1 - k]) / 2); // facing away: cross over between them
  } else {
    mid = [horizontal(sSide) ? [b[0], a[1]] : [a[0], b[1]]];
  }
  return simplify([s, a, ...mid, b, t]);
}

/**
 * A wire's drawn corners from its saved bends: the ports at each end and the bends between,
 * the first and last bend turned square with the port they meet (a block moved since).
 */
export function squareUp(from: Point, bends: readonly Point[], to: Point): Point[] {
  const mid = bends.map((b): Point => [b[0], b[1]]);
  const fix = (b: Point, end: Point) => {
    if (Math.abs(b[1] - end[1]) <= Math.abs(b[0] - end[0])) b[1] = end[1];
    else b[0] = end[0];
  };
  if (mid.length) {
    fix(mid[0], from);
    fix(mid[mid.length - 1], to);
  }
  return untick([from, ...mid, to]);
}

/**
 * Segment `i` (points i to i+1) dragged to pass through `at`: it moves across itself, its
 * neighbours stretch. A segment at a port gets a new corner there, so the port end stays put.
 */
export function dragSegment(points: readonly Point[], i: number, at: Point): Point[] {
  const pts = points.map((p): Point => [p[0], p[1]]);
  if (i < 0 || i >= pts.length - 1) return pts;
  if (i === 0) {
    pts.unshift([pts[0][0], pts[0][1]]);
    i++;
  }
  if (i + 1 === pts.length - 1) pts.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  const k = pts[i][1] === pts[i + 1][1] ? 1 : 0; // a horizontal run moves in y
  pts[i][k] = pts[i + 1][k] = Math.round(at[k]);
  return simplify(pts);
}

/** The point on a square route nearest to `at` (where a branch is pulled out of it), whole numbers. */
export function nearestOnRoute(points: readonly Point[], at: Point): Point {
  let best: Point = points[0];
  let dist = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const [p, q] = [points[i], points[i + 1]];
    const x = Math.max(Math.min(p[0], q[0]), Math.min(Math.max(p[0], q[0]), at[0]));
    const y = Math.max(Math.min(p[1], q[1]), Math.min(Math.max(p[1], q[1]), at[1]));
    const d = Math.hypot(x - at[0], y - at[1]);
    if (d < dist) [best, dist] = [[Math.round(x), Math.round(y)], d];
  }
  return best;
}

/** The middle of a route's longest segment: where its label (a delete button) goes. */
export function middleOf(points: readonly Point[]): Point {
  let best: Point = points[0];
  let len = -1;
  for (let i = 0; i + 1 < points.length; i++) {
    const [p, q] = [points[i], points[i + 1]];
    const d = Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
    if (d > len) [best, len] = [[(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], d];
  }
  return best;
}

/** A pass under way: each `next` routes a wire, or takes one of the steps after the last. */
export type RouteSteps = Generator<undefined, Map<string, WireRoute>, undefined>;

/** Every wire's route, in one go (routeSteps). */
export function routeWires(given: readonly RouteInput[], obstacles: readonly Obstacle[] = []): Map<string, WireRoute> {
  return finished(routeSteps(given, obstacles));
}

/**
 * Route all wires on the canvas in one deterministic pass:
 * 1. Forward wires (signal and step) run square, out of each port then across; wires into one
 *    port get distinct vertical channels, wires out of one port share one (a trunk).
 * 2. Back wires (loops) are assigned distinct horizontal tracks below all intermediate obstacles
 *    and nested so shorter loops sit closer to blocks without overlapping; out of a port with
 *    forward wires they drop down its trunk.
 *
 * It hands back after each wire and each step that follows them, so that a canvas can draw in between: the routes it
 * returns at its end are the same however it was run.
 */
export function* routeSteps(given: readonly RouteInput[], obstacles: readonly Obstacle[] = []): RouteSteps {
  const results = new Map<string, WireRoute>();
  if (given.length === 0) return results;
  const { wires, turned } = fromHubs(given);

  // a wire with no direction that shares a port is no loop: it goes the short way
  const isBack = (w: RouteInput) =>
    !w.undirected &&
    (w.sourcePosition ?? "right") === "right" &&
    (w.targetPosition ?? "left") === "left" &&
    w.tx < w.sx + 8;

  const backWires = wires.filter(isBack);
  const forwardWires = wires.filter((w) => !isBack(w));

  // How far each forward wire runs out of its two ports: less where the gap to the part in front is narrow, that is to a
  // part facing the port, or to the wire's other one. Any other part further along, between the lines the wire runs
  // across, only lets a turn come nearer to the port than that.
  const stubs = new Map<RouteInput, [number, number]>();
  const nearest = new Map<RouteInput, [number, number]>();
  const byId = new Map(obstacles.map((o) => [o.id, o]));
  for (const w of forwardWires) {
    const ends = [
      { at: [w.sx, w.sy] as Point, side: w.sourcePosition ?? "right", own: w.source, other: w.target },
      { at: [w.tx, w.ty] as Point, side: w.targetPosition ?? "left", own: w.target, other: w.source },
    ];
    const lengths = ends.map(({ at, side, own, other }, i) => {
      const line = lineOf(at, side);
      const to = lineOf(ends[1 - i].at, side);
      const between: [number, number] = [Math.min(line, to), Math.max(line, to)];
      const end = byId.get(other);
      const deep = deepIn(at, side, byId.get(own));
      const ahead = stubFrom(at, side, own, [line, line], obstacles, STUB, deep);
      // a part only off to the side of a port inside its block doesn't pull the turn back into the block: the wire
      // goes past the block's edge and round that part
      const clear = (run: number) => (ahead >= deep && run < deep ? ahead : run);
      const stub = Math.min(ahead, clear(stubFrom(at, side, own, between, end ? [end] : [], STUB, deep)));
      const least = clear(stubFrom(at, side, own, between, obstacles, STUB, deep));
      // in a narrow gap a turn may move off the middle, to let another line by, until it is just clear of a port
      // (or of its own block, where the port stands inside it)
      const narrow = least < (deep ? deep + PAST : STUB);
      return [stub, narrow ? Math.min(stub, least, (stub > deep ? deep : 0) + PORT + 1) : stub];
    });
    stubs.set(w, [lengths[0][0], lengths[1][0]]);
    nearest.set(w, [lengths[0][1], lengths[1][1]]);
  }
  /** The two stubs at their shortest. */
  const shortest = (w: RouteInput) => nearest.get(w)!;
  /** May a turn of `w` come nearer to a port than its stubs? Then the two ends of its room are worth a look too. */
  const gives = (w: RouteInput) => shortest(w).some((length, i) => length < stubs.get(w)![i]);
  /** orthoPoints with the wire's own stubs, one of them shorter where the channel is nearer its port. */
  const ortho = (w: RouteInput, channel?: number) => {
    const side = w.sourcePosition ?? "right";
    let [out, into] = stubs.get(w)!;
    if (channel !== undefined && (w.targetPosition ?? "left") === OPPOSITE[side]) {
      const k = horizontal(side) ? 0 : 1;
      const [s, t, ahead] = [[w.sx, w.sy][k], [w.tx, w.ty][k], DIR[side][k]];
      if ((t - s) * ahead >= out + into) {
        out = Math.min(out, (channel - s) * ahead);
        into = Math.min(into, (t - channel) * ahead);
      }
    }
    return orthoPoints([w.sx, w.sy], side, [w.tx, w.ty], w.targetPosition ?? "left", channel, [out, into]);
  };
  /** `x` held between the two stubs of a wire from left to right. */
  const between = (w: RouteInput, x: number) => {
    const [out, into] = shortest(w);
    return Math.max(w.sx + out, Math.min(w.tx - into, x));
  };

  // --- Forward wires (signal and step): obstacle-aware, parallel-lane separated ---
  const baseChannelByWire = new Map<string, number>();
  // (wires without a direction that share a port run into it as one line, not beside each other)
  for (const list of byPort(
    forwardWires.filter((w) => !w.undirected),
    "target",
  ).values()) {
    list.sort((a, b) => a.sy - b.sy || byText(a.id, b.id));
    const count = list.length;
    list.forEach((w, lane) => {
      const sSide = w.sourcePosition ?? "right";
      const tSide = w.targetPosition ?? "left";
      if (sSide === "right" && tSide === "left" && count > 1) {
        const midX = (w.sx + w.tx) / 2 + (lane - (count - 1) / 2) * LANE_PITCH;
        baseChannelByWire.set(w.id, between(w, midX));
      }
    });
  }

  const search = routeSearch(wires, obstacles, CLEARANCE);

  // Wires out of one port (left to right) share a trunk: one channel for them all, so they run as one line
  // and branch off it, as in a block diagram. The channel sits halfway to the nearest reader, moved aside
  // when that runs through a block or along another wire; chosen when the first of them is routed.
  // A port's loops (back wires) drop down that channel too.
  // Wires without a direction that start at one port have a trunk on any of its sides, for those that face it.
  const treeOf = new Map<string, RouteInput[]>();
  const turnsOf = new Map<readonly RouteInput[], number[]>();
  /** Does `w` leave its port towards a port that faces back, far enough for a channel between them? */
  const facing = (w: RouteInput) => {
    const side = w.sourcePosition ?? "right";
    const [dx, dy] = DIR[side];
    const [out, into] = stubs.get(w) ?? [STUB, STUB];
    return (w.targetPosition ?? "left") === OPPOSITE[side] && (w.tx - w.sx) * dx + (w.ty - w.sy) * dy >= out + into;
  };
  for (const all of byPort(wires, "source").values()) {
    const list = all.filter((w) => !w.undirected);
    const forward = list.filter((w) => !isBack(w));
    const wide = (w: RouteInput) => (w.sourcePosition ?? "right") === "right" && facing(w);
    if (list.length > 1 && forward.length && forward.every(wide)) for (const w of list) treeOf.set(w.id, forward);
    const net = all.filter((w) => w.undirected && facing(w));
    for (const side of new Set(net.map((w) => w.sourcePosition ?? "right"))) {
      const tree = net.filter((w) => (w.sourcePosition ?? "right") === side);
      // the ports of this one that face across the trunk (a top port beside it), each reached by one turn
      const turns = all
        .filter((w) => w.undirected && horizontal(w.targetPosition ?? "left") !== horizontal(side))
        .map((w) => (horizontal(side) ? w.tx : w.ty));
      if (tree.length + turns.length < 2) continue;
      for (const w of tree) treeOf.set(w.id, tree);
      turnsOf.set(tree, turns);
    }
  }
  const treeChannel = new Map<readonly RouteInput[], number>();
  /** Where the trunk of `list` turns: an x for a side port, a y for a top or bottom one. */
  const channelFor = (list: readonly RouteInput[]): number => {
    const known = treeChannel.get(list);
    if (known !== undefined) return known;
    const side = list[0].sourcePosition ?? "right";
    const k = horizontal(side) ? 0 : 1;
    const ahead = DIR[side][k]; // everything below is measured from the port outwards
    const s = [list[0].sx, list[0].sy][k] * ahead;
    const ends = list.map((w) => [w.tx, w.ty][k] * ahead);
    const lo = s + Math.min(...list.map((w) => shortest(w)[0]));
    const hi = Math.min(...list.map((w, i) => ends[i] - shortest(w)[1]));
    const half = Math.round(Math.min(...ends.map((t) => (s + t) / 2)));
    // a turn that would run a few pixels beside the trunk takes it along, so the two are one line
    const near = turnsOf.get(list)?.find((t) => Math.abs(t * ahead - half) <= 8);
    const center = Math.max(lo, Math.min(hi, near === undefined ? half : near * ahead));
    let best = center;
    let bestCost: number[] | null = null;
    const rims = list.some(gives) ? [lo - center, hi - center] : [];
    for (const delta of [0, -12, 12, -24, 24, -36, 36, -48, 48, ...rims]) {
      const ch = Math.max(lo, Math.min(hi, center + delta));
      const cost = [0, 0, 0];
      for (const w of list) {
        const met = search.meets(w, ortho(w, ch * ahead));
        cost[0] += met.through;
        cost[1] += met.close;
        cost[2] += met.over;
      }
      if (!bestCost || lexLess(cost, bestCost)) {
        best = ch;
        bestCost = cost;
      }
    }
    treeChannel.set(list, best * ahead);
    return best * ahead;
  };

  const orderedForward = [...forwardWires].sort(
    (a, b) =>
      Math.min(a.sx, a.tx) - Math.min(b.sx, b.tx) ||
      Math.min(a.sy, a.ty) - Math.min(b.sy, b.ty) ||
      a.sx - b.sx ||
      a.sy - b.sy ||
      byText(a.id, b.id),
  );
  // Ways back into a port on top or underneath (a loop into a sum's minus) go among themselves the shortest first, so
  // that it takes the lane nearest the blocks and a longer one goes round it, as the back wires below do.
  const returns = (w: RouteInput) =>
    !w.undirected &&
    (w.sourcePosition ?? "right") === "right" &&
    !horizontal(w.targetPosition ?? "left") &&
    w.tx < w.sx;
  const shortestFirst = orderedForward.filter(returns).sort((a, b) => a.sx - a.tx - (b.sx - b.tx));
  let turn = 0;
  orderedForward.forEach((w, i) => {
    if (returns(w)) orderedForward[i] = shortestFirst[turn++];
  });

  for (const w of orderedForward) {
    const sSide = w.sourcePosition ?? "right";
    const tSide = w.targetPosition ?? "left";
    const [out, into] = stubs.get(w)!;
    const tree = treeOf.get(w.id);
    const baseChannel = tree ? channelFor(tree) : baseChannelByWire.get(w.id);

    // (two alike may stand in the list: the first of them wins a tie)
    const candidates: Point[][] = [];
    const addCandidate = (raw: Point[]) => candidates.push(simplify(raw));

    // 1. Direct orthogonal route + channel shifts for parallel vertical separation
    addCandidate(ortho(w, baseChannel));
    if (
      horizontal(sSide) &&
      horizontal(tSide) &&
      (w.tx - w.sx) * DIR[sSide][0] >= out + into &&
      DIR[sSide][0] === -DIR[tSide][0]
    ) {
      const center = baseChannel ?? (w.sx + w.tx) / 2;
      // the port on the left, and its stub
      const [from, to] = shortest(w);
      const [leftStub, rightStub] = w.sx <= w.tx ? [from, to] : [to, from];
      const minCh = Math.min(w.sx, w.tx) + leftStub;
      const maxCh = Math.max(w.sx, w.tx) - rightStub;
      const rims = gives(w) ? [minCh - center, maxCh - center] : [];
      for (const delta of [12, -12, 24, -24, 36, -36, 48, -48, 60, -60, ...rims]) {
        const ch = Math.max(minCh, Math.min(maxCh, center + delta));
        addCandidate(ortho(w, ch));
      }
    }

    // 2. Horizontal jogs if direct horizontal run overlaps another wire on the same y
    const { close: directHits, over: directOverlaps } = search.meets(w, candidates[0]);
    // the lanes of a side-port wire's detours: searched, not listed (routeSearch.ts)
    let lanes: Lanes | null = null;

    if (directOverlaps > 0 && sSide === "right" && tSide === "left" && w.tx - w.sx >= 2 * STUB) {
      const x1 = w.sx + out;
      const x2 = w.tx - into;
      for (const dy of [-12, 12, -24, 24, -36, 36, -48, 48]) {
        const jy = Math.round((w.sy + w.ty) / 2) + dy;
        addCandidate([
          [w.sx, w.sy],
          [x1, w.sy],
          [x1, jy],
          [x2, jy],
          [x2, w.ty],
          [w.tx, w.ty],
        ]);
      }
    }

    // 3. Obstacle-avoiding detours when any obstacle blocks or parallel lanes collide
    if (directHits > 0 || directOverlaps > 0) {
      const spanMinX = Math.min(w.sx, w.tx) - STUB * 2;
      const spanMaxX = Math.max(w.sx, w.tx) + STUB * 2;
      // the blocks across the wire's span; its own two (`ends`) too, for a wire whose port faces away from its
      // other end has to go round its own block
      const nearX = obstacles.filter((o) => o.x + o.width + CLEARANCE >= spanMinX && o.x - CLEARANCE <= spanMaxX);
      const own = (o: Obstacle) => o.id === w.source || o.id === w.target;
      const inSpan = nearX.filter((o) => !own(o));
      const ends = nearX.filter(own);
      /** Lanes above and below `blocks`: past all of them, and past each one. */
      const lanesY = (blocks: readonly Obstacle[], ys: Set<number>) => {
        if (!blocks.length) return ys;
        const minTop = Math.min(...blocks.map((o) => o.y));
        const maxBottom = Math.max(...blocks.map((o) => o.y + o.height));
        for (let k = 0; k < 8; k++) {
          ys.add(Math.round(minTop - CLEARANCE - k * LANE_PITCH));
          ys.add(Math.round(maxBottom + CLEARANCE + k * LANE_PITCH));
        }
        for (const o of blocks)
          for (let k = 0; k < 4; k++) {
            ys.add(Math.round(o.y - CLEARANCE - k * LANE_PITCH));
            ys.add(Math.round(o.y + o.height + CLEARANCE + k * LANE_PITCH));
          }
        return ys;
      };

      if (horizontal(sSide) && horizontal(tSide) && nearX.length > 0) {
        const ys = new Set<number>();
        if (inSpan.length) {
          const minTop = Math.min(...inSpan.map((o) => o.y));
          const maxBottom = Math.max(...inSpan.map((o) => o.y + o.height));
          for (let k = 0; k < 8; k++) {
            ys.add(Math.round(minTop - CLEARANCE - k * LANE_PITCH));
            ys.add(Math.round(maxBottom + CLEARANCE + k * LANE_PITCH));
          }
        }
        lanesY(ends, ys);
        for (const o of inSpan) {
          for (let k = 0; k < 4; k++) {
            ys.add(Math.round(o.y - CLEARANCE - k * LANE_PITCH));
            ys.add(Math.round(o.y + o.height + CLEARANCE + k * LANE_PITCH));
          }
        }
        const sortedY = [...inSpan].sort((a, b) => a.y - b.y);
        for (let i = 0; i + 1 < sortedY.length; i++) {
          const gapTop = sortedY[i].y + sortedY[i].height;
          const gapBot = sortedY[i + 1].y;
          if (gapBot - gapTop >= 2 * CLEARANCE) {
            const mid = Math.round((gapTop + gapBot) / 2);
            ys.add(mid);
            if (mid - LANE_PITCH >= gapTop + CLEARANCE) ys.add(mid - LANE_PITCH);
            if (mid + LANE_PITCH <= gapBot - CLEARANCE) ys.add(mid + LANE_PITCH);
          }
        }

        // and the ports' own heights: straight out of one and a turn at the other, where no channel between is open.
        // Not for a member of a bus, whose line is told from the others' by the lane it takes
        if (!w.sourceName && !w.targetName) ys.add(w.sy).add(w.ty);
        const exits = Array.from({ length: 6 }, (_, k) => w.sx + DIR[sSide][0] * (out + k * LANE_PITCH));
        const entries = Array.from({ length: 6 }, (_, k) => w.tx + DIR[tSide][0] * (into + k * LANE_PITCH));
        lanes = { exits, entries, ys: [...ys] };
      } else if (!horizontal(sSide) || !horizontal(tSide)) {
        const spanMinY = Math.min(w.sy, w.ty) - STUB * 2;
        const spanMaxY = Math.max(w.sy, w.ty) + STUB * 2;
        const inSpanY = obstacles.filter(
          (o) =>
            o.id !== w.source &&
            o.id !== w.target &&
            o.y + o.height + CLEARANCE >= spanMinY &&
            o.y - CLEARANCE <= spanMaxY,
        );
        const exitPt: Point = [w.sx + DIR[sSide][0] * out, w.sy + DIR[sSide][1] * out];
        const entryPt: Point = [w.tx + DIR[tSide][0] * into, w.ty + DIR[tSide][1] * into];
        // round the side of the blocks across the span, its own two included
        const sideways = [...inSpanY, ...obstacles.filter(own)];
        if (sideways.length > 0) {
          const minLeft = Math.min(...sideways.map((o) => o.x));
          const maxRight = Math.max(...sideways.map((o) => o.x + o.width));
          for (let k = 0; k < 6; k++) {
            const lx = Math.round(minLeft - CLEARANCE - k * LANE_PITCH);
            const rx = Math.round(maxRight + CLEARANCE + k * LANE_PITCH);
            addCandidate([[w.sx, w.sy], exitPt, [lx, exitPt[1]], [lx, entryPt[1]], entryPt, [w.tx, w.ty]]);
            addCandidate([[w.sx, w.sy], exitPt, [rx, exitPt[1]], [rx, entryPt[1]], entryPt, [w.tx, w.ty]]);
          }
        }
        // or across, above or below the blocks in the span (its own two included): out of a top or bottom port
        // straight on past its block, then across and into the other port
        const [leastOut, leastInto] = shortest(w);
        const narrow = leastOut < STUB || leastInto < STUB;
        const ys = lanesY(nearX, new Set<number>());
        // and for a top or bottom port with a part close in front, the lane half way to it
        const across: [number, number] = [Math.min(w.sx, w.tx), Math.max(w.sx, w.tx)];
        const halfWay = (side: Side, at: Point, id: string) =>
          ys.add(Math.round(at[1] + DIR[side][1] * stubFrom(at, side, id, across, obstacles)));
        if (!horizontal(sSide) && leastOut < STUB) halfWay(sSide, [w.sx, w.sy], w.source);
        if (!horizontal(tSide) && leastInto < STUB) halfWay(tSide, [w.tx, w.ty], w.target);
        for (const ly of ys) {
          // In a narrow gap a lane may be nearer to a top or bottom port than its stub is long: the stub stops at the
          // lane, where that is clear of the port. Else the wire would come back over itself, and run on along the
          // part's edge once that is tidied away.
          const stubTo = (side: Side, port: Point, end: Point, least: number): Point | null => {
            if (!narrow || horizontal(side) || (ly - end[1]) * DIR[side][1] >= 0) return end;
            return (ly - port[1]) * DIR[side][1] >= least ? [end[0], ly] : null;
          };
          const exit = stubTo(sSide, [w.sx, w.sy], exitPt, leastOut);
          const entry = stubTo(tSide, [w.tx, w.ty], entryPt, leastInto);
          if (!exit || !entry) continue;
          const out: Point = horizontal(sSide) ? exit : [w.sx, ly];
          const into: Point = horizontal(tSide) ? entry : [w.tx, ly];
          addCandidate([[w.sx, w.sy], exit, out, [out[0], ly], [into[0], ly], into, entry, [w.tx, w.ty]]);
        }
      }
    }

    // as the pick priced it, drawn without what it runs over twice; then off the lines of other wires
    const bestPoints = search.aside(w, untick(search.pick(w, candidates, lanes)), LANE_PITCH);
    search.place(w, bestPoints);
    const [labelX, labelY] = middleOf(bestPoints);
    results.set(w.id, {
      id: w.id,
      kind: w.step ? "step" : "forward",
      points: bestPoints,
      path: roundedPolyline(bestPoints, 8),
      labelX,
      labelY,
    });
    yield;
  }

  // --- Back-wires (loops) ---
  if (backWires.length > 0) {
    // Sort loops by horizontal span: inner (shorter) loops get lower lanes (closer to blocks).
    const sortedLoops = [...backWires].sort(
      (a, b) => a.sx - a.tx - (b.sx - b.tx) || a.sx - b.sx || byText(a.source, b.source) || byText(a.id, b.id),
    );
    const loopLaneMap = new Map(sortedLoops.map((w, lane) => [w.id, lane]));

    // Exit lanes per target handle
    const byTarget = byPort(backWires, "target");
    const targetExitLaneMap = new Map<string, number>();
    for (const list of byTarget.values()) {
      list.sort((a, b) => a.sy - b.sy || byText(a.id, b.id));
      list.forEach((w, i) => targetExitLaneMap.set(w.id, i));
    }

    // A wire's own block is not in its way, but a name of it that is wider than the block is: a loop's run down stays
    // past it, as it does past the names of the others.
    const pastName = (id: string, [x, y]: Point, side: "left" | "right") => {
      const name = obstacles.find((o) => o.id === `${id} name`);
      if (!name || name.y + name.height <= y) return -Infinity;
      return (side === "right" ? name.x + name.width - x : x - name.x) + PORT;
    };

    for (const w of backWires) {
      const loopLane = loopLaneMap.get(w.id) ?? 0;
      const tLane = targetExitLaneMap.get(w.id) ?? 0;

      // Loops out of one port drop down one line, the trunk of the port's forward wires if it has any.
      const tree = treeOf.get(w.id);
      // out of its port and into the other, the run down takes half of a gap with no room for it
      const out = stubFrom([w.sx, w.sy], "right", w.source, [w.sy, Infinity], obstacles, backWireExitDistance(0));
      const named = pastName(w.source, [w.sx, w.sy], "right");
      const exitSource = Math.max(tree ? channelFor(tree) - w.sx : out, named);
      const into = backWireExitDistance(tLane);
      const exitTarget = Math.max(
        stubFrom([w.tx, w.ty], "left", w.target, [w.ty, Infinity], obstacles, into),
        pastName(w.target, [w.tx, w.ty], "left"),
      );
      stubs.set(w, [Math.max(out, named), exitTarget]);

      // Find obstacles whose horizontal bounds overlap [tx - exitTarget - 4, sx + exitSource + 4]
      const spanMin = w.tx - exitTarget - 4;
      const spanMax = w.sx + exitSource + 4;
      const obstaclesInSpan = obstacles.filter((o) => o.x + o.width >= spanMin && o.x <= spanMax);
      const maxObstacleBottom = obstaclesInSpan.length
        ? Math.max(...obstaclesInSpan.map((o) => o.y + o.height))
        : -Infinity;

      const baseBelow = Math.max(w.sy, w.ty, maxObstacleBottom) + 28;
      const below = baseBelow + backWireLaneOffset(loopLane);

      const pts: [number, number][] = [
        [w.sx, w.sy],
        [w.sx + exitSource, w.sy],
        [w.sx + exitSource, below],
        [w.tx - exitTarget, below],
        [w.tx - exitTarget, w.ty],
        [w.tx, w.ty],
      ];
      const points = search.aside(w, simplify(pts), LANE_PITCH);
      search.place(w, points);
      results.set(w.id, {
        id: w.id,
        kind: "back",
        points,
        path: roundedPolyline(points, 10),
        labelX: (w.sx + w.tx) / 2,
        // on the run below everything, wherever that ended up
        labelY: Math.max(...points.map((p) => p[1])),
      });
      yield;
    }
  }

  // a turned wire is drawn from its own source again, and a bent one along its bends
  const redraw = (r: WireRoute, points: Point[]) => {
    const [labelX, labelY] = middleOf(points);
    results.set(r.id, { ...r, points, path: roundedPolyline(points, 8), labelX, labelY });
  };
  for (const w of given) {
    const r = results.get(w.id)!;
    const points = turned.has(w.id) ? [...r.points].reverse() : r.points;
    if (w.bends) redraw(r, squareUp(points[0], w.bends, points[points.length - 1]));
    else if (turned.has(w.id)) results.set(w.id, { ...r, points, path: roundedPolyline(points, 8) });
  }

  const stubsOf = new Map(
    wires.map((w) => {
      const [out, into] = stubs.get(w)!;
      return [w.id, turned.has(w.id) ? ([into, out] as const) : ([out, into] as const)];
    }),
  );

  // one node, one tree (wireNets.ts), the trees of different names apart (wireApart.ts), and their dots. An output and
  // an input of one name are two ports; a port without a direction is one.
  const nodes = new Map(
    given.map((w): [string, NamedWire] => {
      const [from, to] = portKeys(w);
      const [a, b] = [portKey(w.source, w.sourceHandle), portKey(w.target, w.targetHandle)];
      const wire = {
        id: w.id,
        ports: w.undirected ? ([from, to] as const) : ([`${from}>`, `${to}<`] as const),
        handles: w.undirected ? ([a, b] as const) : ([`${a}>`, `${b}<`] as const),
        points: results.get(w.id)!.points,
        fixed: !!w.bends,
        stubs: stubsOf.get(w.id),
      };
      return [w.id, wire];
    }),
  );
  const move = (moved: ReadonlyMap<string, Point[]>) => {
    for (const [id, points] of moved) nodes.get(id)!.points = points;
  };
  const joined = joinNets([...nodes.values()], obstacles);
  move(joined);
  yield;
  const parted = keepApart([...nodes.values()], obstacles, STUB);
  move(parted);
  yield;
  // the widest gap a loop takes half of: its way out and another port's stub don't both fit
  const spread = spreadGaps([...nodes.values()], obstacles, backWireExitDistance(0) + STUB, PORT);
  move(spread);
  yield;
  // what moved is drawn again, once
  for (const id of new Set([...joined.keys(), ...parted.keys(), ...spread.keys()])) {
    redraw(results.get(id)!, nodes.get(id)!.points as Point[]);
  }
  for (const [id, branches] of branchPoints([...nodes.values()])) results.set(id, { ...results.get(id)!, branches });
  return results;
}
