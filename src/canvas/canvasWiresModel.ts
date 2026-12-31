// What a canvas works out about its wires without drawing them: their routes round the parts, worked out again only when
// something they depend on changed, the wires the pointer is on, and where a branch or a moved end starts.
// CanvasWires.tsx is the hook over it, WireEdge.tsx the wire.

import type { Connection, Edge, ReactFlowState } from "@xyflow/react";
import type { Anchor } from "./wireSnap.tsx";
import type { NameRoom } from "./nameBeside.ts";
import { partGeometry, routeStepsFromNodeLookup } from "./nodeLookupRoutes.ts";
import { finished, portKey } from "./routeSearch.ts";
import { branchPoints, netsOf } from "./wireNets.ts";
import type { Point, RouteSteps, WireRoute } from "./wireRouting.ts";

/** What the kit reads of one wire shown, besides its two ends. */
export type CanvasWire = {
  /** Drawn as `wire-<kind>`: "signal" when left out; "step" is 2 px with an arrowhead; a "net-…" wire (netWireType) has
   *  no direction. */
  kind?: string;
  /** The ink of the wire, its dots and its arrowhead; the canvas's own when left out. */
  color?: string;
  /** Saved corners between the two ports, from the edge's source end. */
  bends?: Point[];
  /** Which element or member an end stands for, where its port stands for several (an array's, a bus's): wires share a
   *  line and a dot only where this is the same too, and leave such a port a few pixels apart. A branch pulled out of a
   *  wire reaches `make` without it, as a wire pulled from the port does. */
  sourceName?: string;
  targetName?: string;
  /** More classes for it: "wire-commented", "wire-missing", "lit". */
  look?: string;
};

/** A wire's two ends, as React Flow has them. */
export type WireEnds = {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
};

export type ShownWire = CanvasWire & WireEnds;

/** A wire between two ports with no input and no output: it joins them whichever stands first. */
export const noDirection = (kind: string | undefined) => !!kind?.startsWith("net-");

/**
 * Route every wire shown round the parts, from where React Flow has measured them and their ports (routeFromNodeLookup,
 * 190 x 130 for a part not measured yet). `either`: on this canvas a wire's end may use the source or the target square
 * of its port (React Flow's loose connection mode).
 */
export function routeCanvasWires(
  nodeLookup: ReactFlowState["nodeLookup"],
  wires: readonly ShownWire[],
  either = false,
  names?: ReadonlyMap<string, NameRoom>,
) {
  return finished(canvasWireSteps(nodeLookup, wires, either, names));
}

/** The same pass in steps (routeSteps), of the parts as they lie now. */
export function canvasWireSteps(
  nodeLookup: ReactFlowState["nodeLookup"],
  wires: readonly ShownWire[],
  either = false,
  names?: ReadonlyMap<string, NameRoom>,
): RouteSteps {
  return routeStepsFromNodeLookup(
    nodeLookup,
    wires.map((w) => ({
      id: w.id,
      source: w.source,
      sourceHandle: w.sourceHandle,
      target: w.target,
      targetHandle: w.targetHandle,
      step: w.kind === "step",
      undirected: noDirection(w.kind),
      bends: w.bends,
      sourceName: w.sourceName,
      targetName: w.targetName,
    })),
    { unmeasured: { width: 190, height: 130 }, acausal: either, names },
  );
}

/** What the routing reads of the wires shown: each one's ends, kind and saved bends, as one string. */
const wiresKey = (wires: readonly ShownWire[]) =>
  wires
    .map(
      (w) =>
        `${w.id}|${w.source}|${w.sourceHandle ?? ""}|${w.target}|${w.targetHandle ?? ""}|${w.kind}|${JSON.stringify([w.bends, w.sourceName, w.targetName])}`,
    )
    .join(";");

/**
 * Where the parts and their ports are (nodeGeometry), to whole pixels: React Flow measures a port again after each zoom
 * and fit, and its answer moves in the 4th decimal each time (58.99988, 59.00004, 59.00009), which made every measure a
 * change and every change a new route. The routes are worked out from whole pixels (routeFromNodeLookup).
 */
export const wholePixels = (geometry: string) =>
  geometry.replace(/-?\d+\.\d+(?:e[-+]?\d+)?/g, (n) => String(Math.round(Number(n))));

/**
 * A pass that fits a frame (ms): while the last one did, every change routes every wire at once. Where it did not, the
 * pass at a release or a rest routes this long a task.
 */
const FRAME_MS = 8;
/**
 * How long parts lie still (ms) before every wire is routed again after a move that routed only some, and in how many
 * steps that is waited. A frame that takes longer than the whole wait holds back the moves made during it: a single timer
 * would run out before they are read. Between one step and the next they are.
 */
const REST_MS = 150;
const REST_STEPS = 3;
/** How many changes in a row are routed whole at once where a pass is slow, and how long without one (ms) ends the row. */
const AT_ONCE = 3;
const STILL_MS = 100;

/**
 * `whole` with the wires `at` what moved routed anew as `routed`, and none for those left out of it. The dots of their
 * nodes are found again among the routes as they now lie, so that none stays where a wire has left.
 */
function patched(
  shown: readonly ShownWire[],
  whole: ReadonlyMap<string, WireRoute>,
  at: readonly ShownWire[],
  routed: ReadonlyMap<string, WireRoute>,
) {
  const routes = new Map(whole);
  for (const w of at) routes.delete(w.id);
  for (const [id, r] of routed) routes.set(id, r);
  // as the router names a wire's two ports (routeWires): an output and an input of one name are two
  const portsOf = (w: ShownWire) => {
    const from = portKey(w.source, w.sourceHandle, w.sourceName);
    const to = portKey(w.target, w.targetHandle, w.targetName);
    return noDirection(w.kind) ? ([from, to] as const) : ([`${from}>`, `${to}<`] as const);
  };
  const wires = shown.flatMap((w) => {
    const route = routes.get(w.id);
    return route ? [{ id: w.id, ports: portsOf(w), points: route.points }] : [];
  });
  const touched = new Set<string>(at.flatMap(portsOf));
  for (const net of netsOf(wires)) {
    if (!net.some((w) => w.ports.some((port) => touched.has(port)))) continue;
    const dots = branchPoints(net);
    for (const { id } of net) routes.set(id, { ...routes.get(id)!, branches: dots.get(id) });
  }
  return routes;
}

/** Each part's place and ports (partGeometry), to whole pixels. */
const places = (nodeLookup: ReactFlowState["nodeLookup"]) =>
  new Map([...nodeLookup].map(([id, n]) => [id, wholePixels(partGeometry(n))]));

/**
 * The routes of the wires shown, worked out again only when what they depend on changed: the wires as the routing reads
 * them, or where the parts and their ports are (`geometry`, nodeGeometry through `wholePixels`, which stands for the
 * node lookup React Flow changes in place). The wires shown are a new array on every render, so a memo keyed by the array
 * worked every route out again on each one, and 200 blocks took minutes to open.
 *
 * While a pass over every wire fits a frame, each change gets one. Where the last one took longer, a change of where
 * parts are (a part dragged, or moved with the arrow keys) routes only the wires at the parts that moved since then, and
 * the others stay as they are; every wire is routed again once the parts have lain still for REST_MS, or as soon as they
 * are let go (`held`: a part is being dragged). That pass runs a slice a task, so that the window goes on drawing: the
 * routes stay as they are meanwhile and are all swapped at its end. A move drops it, and `finish` runs it out for what
 * reads a route and not the screen. So at rest the routes are always those of a pass over every wire. The size of a
 * canvas decides nothing, only the time its last pass took.
 *
 * Where most wires are at the parts that moved (a canvas just measured, or arranged anew), routing only those saves
 * nothing: there a row of changes is routed at once three times, so that parts turned, flipped or brought back by an undo
 * have their wires on their ports from the first frame, and after that once per task, the wires keeping their last
 * routes meanwhile: `schedule` calls back, after `ms`, when to look again. Where so many are let go, they are drawn as
 * React Flow draws them until the pass is done. Other wires than before (another canvas, a wire more) are never a move,
 * and are routed at once. Parts that have just come in are hidden until React Flow has measured them, so nothing is
 * routed until then. `passes` counts the routes worked out, for a test that counts work, not time.
 */
export function routeCache(
  steps: typeof canvasWireSteps = canvasWireSteps,
  schedule: (again: () => void, ms: number) => void = (again, ms) => void setTimeout(again, ms),
  now: () => number = () => performance.now(),
) {
  let key: string | undefined;
  let routes: Map<string, WireRoute> | undefined;
  /** The last pass over every wire: its routes, how long it took, and where the parts were if that was too long. */
  let whole: Map<string, WireRoute> | undefined;
  let took = 0;
  let placed: Map<string, string> | undefined;
  let some = false; // the routes are `whole` but for the wires at what moved since
  let waiting = false; // for the next task, to route a row of changes
  let resting = false; // for the parts to lie still
  let partly = 0; // the moves that routed only some wires
  let rested = false; // they have
  let due = false; // the task that a row of changes waited for
  let row = 0; // the changes since the last still moment, or since the wires were others
  let last = -Infinity; // when the last change was seen or routed
  let othersBefore: string | undefined;
  let heldBefore = false;
  /** The pass over every wire that is under way, a slice a task. */
  let pass: { of: string; steps: RouteSteps; at: Map<string, string>; took: number; again: () => void } | undefined;
  /** A pass over every wire is done: `found` are the canvas's routes. */
  const landed = (found: Map<string, WireRoute>, ms: number, at: () => Map<string, string>) => {
    some = false;
    cache.passes++;
    routes = whole = found;
    took = ms;
    placed = took > FRAME_MS ? at() : undefined;
  };
  /** Routes on with `under` until it is done or `ms` have gone. Done, the canvas is asked to draw its routes. */
  const run = (under: NonNullable<typeof pass>, ms: number) => {
    const start = now();
    let next = under.steps.next();
    while (!next.done && now() - start < ms) next = under.steps.next();
    under.took += now() - start;
    if (!next.done) return schedule(() => pass === under && run(under, FRAME_MS), 0);
    pass = undefined;
    landed(next.value, under.took, () => under.at);
    under.again();
  };
  const cache = {
    passes: 0,
    /** `again`: asked to be called when the canvas should ask again, after a change that waited. */
    routes(
      nodeLookup: ReactFlowState["nodeLookup"],
      shown: readonly ShownWire[],
      geometry: string,
      again: () => void = () => {},
      either = false,
      names?: ReadonlyMap<string, NameRoom>,
      held = false,
    ) {
      const others = `${wiresKey(shown)}\n${JSON.stringify([...(names ?? [])])}`;
      const asked = `${geometry}\n${others}`;
      const letGo = heldBefore && !held;
      heldBefore = held;
      const all = () => {
        pass = undefined;
        due = rested = false;
        key = asked;
        const start = now();
        const found = finished(steps(nodeLookup, shown, either, names));
        last = now();
        landed(found, last - start, () => places(nodeLookup));
        return found;
      };
      /** A pass over every wire, from the next task on; one that is under way for the same goes on. */
      const inSlices = () => {
        if (pass?.of === asked) return;
        const parts = steps(nodeLookup, shown, either, names);
        const under = (pass = { of: asked, steps: parts, at: places(nodeLookup), took: 0, again });
        schedule(() => pass === under && run(under, FRAME_MS), 0);
      };
      if (routes && asked === key) {
        if (some && (rested || letGo)) inSlices();
        due = rested = false;
        return routes;
      }
      if (routes && [...nodeLookup.values()].some((n) => !n.hidden && !n.internals.handleBounds)) return routes;
      const changed = others !== othersBefore;
      othersBefore = others;
      if (changed || now() - last > STILL_MS) row = 0;
      last = now();
      row++;
      if (!routes || changed || !placed || due) return all();
      pass = undefined; // what it was routing has moved
      const moved = new Set([...places(nodeLookup)].filter(([id, is]) => placed!.get(id) !== is).map(([id]) => id));
      const at = shown.filter((w) => moved.has(w.source) || moved.has(w.target));
      const few = at.length * 4 <= shown.length;
      const settled = letGo || rested;
      rested = false;
      if (few || letGo) {
        key = asked;
        some = true;
        cache.passes++;
        // routed alone where they are a few; where not, they are left to React Flow until every wire is routed
        const alone = few ? finished(steps(nodeLookup, at, either, names)) : new Map<string, WireRoute>();
        routes = patched(shown, whole!, at, alone);
        last = now();
        partly++;
        if (settled) inSlices();
        else if (!resting) {
          resting = true;
          let seen = partly;
          let still = 0;
          const step = () => {
            still = partly === seen ? still + 1 : 0;
            seen = partly;
            if (some && still < REST_STEPS) return schedule(step, REST_MS / REST_STEPS);
            resting = false;
            if (!some) return;
            rested = true;
            again();
          };
          schedule(step, REST_MS / REST_STEPS);
        }
        return routes;
      }
      if (row > AT_ONCE) {
        if (!waiting) {
          waiting = true;
          schedule(() => {
            waiting = false;
            due = true;
            again();
          }, 0);
        }
        return routes;
      }
      return all();
    },
    /**
     * A pass under way run to its end here and now, for what reads a route and not the screen (a drag of a wire's run
     * writes its corners into the app's model): the finished routes. Nothing where none was under way.
     */
    finish() {
      if (!pass) return;
      run(pass, Number.POSITIVE_INFINITY);
      return routes;
    },
  };
  return cache;
}

/** The wires of what the pointer is on: a port's, the wire itself, a part's. null: on none of these. */
export function wiresUnder(edges: readonly WireEnds[], on: Element | null): string[] | null {
  const handle = on?.closest?.(".react-flow__handle");
  const node = on?.closest?.(".react-flow__node");
  const wire = on?.closest?.(".react-flow__edge");
  if (handle) {
    const n = handle.getAttribute("data-nodeid");
    const h = handle.getAttribute("data-handleid");
    return edges
      .filter((w) => (w.source === n && w.sourceHandle === h) || (w.target === n && w.targetHandle === h))
      .map((w) => w.id);
  }
  if (wire) return [wire.getAttribute("data-id") ?? ""];
  if (!node) return null;
  const n = node.getAttribute("data-id");
  return edges.filter((w) => w.source === n || w.target === n).map((w) => w.id);
}

/** A wire's end being moved: the end that stays put is the anchor. */
export const reconnectAnchor = (wire: Edge, end: "source" | "target"): Anchor =>
  end === "target"
    ? { nodeId: wire.source, handleId: wire.sourceHandle ?? null, type: "source" }
    : { nodeId: wire.target, handleId: wire.targetHandle ?? null, type: "target" };

/** Do wire `w` and connection `c` join the same two ports, the same way round? */
export const sameEnds = (w: Edge, c: Connection): boolean =>
  w.source === c.source &&
  w.target === c.target &&
  (w.sourceHandle ?? null) === (c.sourceHandle ?? null) &&
  (w.targetHandle ?? null) === (c.targetHandle ?? null);

/**
 * The port a branch pulled out of a wire starts at, grabbed at `at` on its route `points`: the wire's output, and for a
 * wire with no direction the port nearer to where it was grabbed. No wire starts at a `shut` port: a wire with no
 * direction then branches from its other one. null: from neither.
 */
export function branchAnchor(
  wire: ShownWire,
  points: readonly Point[],
  at: Point,
  shut: (nodeId: string, handleId: string | null) => boolean = () => false,
): Anchor | null {
  const far = (p: Point) => Math.hypot(p[0] - at[0], p[1] - at[1]);
  const source: Anchor = { nodeId: wire.source, handleId: wire.sourceHandle ?? null, type: "source" };
  const target: Anchor = { nodeId: wire.target, handleId: wire.targetHandle ?? null, type: "source" };
  const nearest = far(points[points.length - 1]) < far(points[0]) ? [target, source] : [source, target];
  return (noDirection(wire.kind) ? nearest : [source]).find((a) => !shut(a.nodeId, a.handleId)) ?? null;
}

/** Whether port `handle` is a source and a target square in one place: it has no direction, and takes a wire from
 *  either side. */
export function bothWays(node: ReturnType<ReactFlowState["nodeLookup"]["get"]>, handle: string | null): boolean {
  const { source, target } = node?.internals.handleBounds ?? {};
  return !!source?.some(
    (s) => s.id === handle && target?.some((t) => t.id === handle && Math.abs(s.x - t.x) + Math.abs(s.y - t.y) < 2),
  );
}
