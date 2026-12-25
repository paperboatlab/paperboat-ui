// What a canvas works out about its wires without drawing them: their routes round the parts, worked out again only when
// something they depend on changed, the dots where wires part, how many meet at each port, the wires the pointer is on,
// and where a branch or a moved end starts. CanvasWires.tsx is the hook over it, WireEdge.tsx the wire.

import type { Edge, ReactFlowState } from "@xyflow/react";
import type { Anchor } from "./wireSnap.tsx";
import { routeFromNodeLookup } from "./nodeLookupRoutes.ts";
import { branchPoints, squareUp, type Point, type WireRoute } from "./wireRouting.ts";

/** What the kit reads of one wire shown, besides its two ends. */
export type CanvasWire = {
  /** Drawn as `wire-<kind>`: "signal" when left out; "step" is 2 px with an arrowhead; a "net-…" wire (netWireType) has
   *  no direction. */
  kind?: string;
  /** The ink of the wire, its dots and its arrowhead; the canvas's own when left out. */
  color?: string;
  /** Saved corners between the two ports, from the edge's source end. */
  bends?: Point[];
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

const portKey = (node: string, handle: string | null | undefined) => `${node}:${handle ?? ""}`;

/**
 * Route every wire shown round the parts, from where React Flow has measured them and their ports (routeFromNodeLookup,
 * 190 x 130 for a part not measured yet); then mark where wires out of one port branch off each other, as drawn (along
 * their saved bends, if any). A wire with no direction counts at both its ports. `either`: on this canvas a wire's end
 * may use the source or the target square of its port (React Flow's loose connection mode).
 */
export function routeCanvasWires(
  nodeLookup: ReactFlowState["nodeLookup"],
  wires: readonly ShownWire[],
  either = false,
) {
  const routes = routeFromNodeLookup(
    nodeLookup,
    wires.map((w) => ({
      id: w.id,
      source: w.source,
      sourceHandle: w.sourceHandle,
      target: w.target,
      targetHandle: w.targetHandle,
      step: w.kind === "step",
      undirected: noDirection(w.kind),
    })),
    { unmeasured: { width: 190, height: 130 }, acausal: either },
  );
  const drawn = wires.flatMap((w) => {
    const r = routes.get(w.id);
    if (!r) return [];
    const points = w.bends ? squareUp(r.points[0], w.bends, r.points[r.points.length - 1]) : r.points;
    const out = [{ id: w.id, from: portKey(w.source, w.sourceHandle), points }];
    if (noDirection(w.kind))
      out.push({ id: w.id, from: portKey(w.target, w.targetHandle), points: [...points].reverse() });
    return out;
  });
  for (const [id, at] of branchPoints(drawn)) routes.set(id, { ...routes.get(id)!, branches: at });
  return routes;
}

/** What the routing reads of the wires shown: each one's ends, kind and saved bends, as one string. */
const wiresKey = (wires: readonly ShownWire[]) =>
  wires
    .map(
      (w) =>
        `${w.id}|${w.source}|${w.sourceHandle ?? ""}|${w.target}|${w.targetHandle ?? ""}|${w.kind}|${JSON.stringify(w.bends ?? "")}`,
    )
    .join(";");

/**
 * Where the parts and their ports are (nodeGeometry), to whole pixels: React Flow measures a port again after each zoom
 * and fit, and its answer moves in the 4th decimal each time (58.99988, 59.00004, 59.00009), which made every measure a
 * change and every change a new route. The routes are worked out from whole pixels (routeFromNodeLookup).
 */
export const wholePixels = (geometry: string) =>
  geometry.replace(/-?\d+\.\d+(?:e[-+]?\d+)?/g, (n) => String(Math.round(Number(n))));

/** After a pass that took longer than this (ms), or on a canvas with more wires than this, a run of changes waits. */
const SLOW_MS = 24;
const MANY_WIRES = 60;
/** How many moves of a big canvas's parts in a row are routed at once, and how long without one (ms) ends the row. */
const AT_ONCE = 3;
const STILL_MS = 100;

/**
 * The routes of the wires shown, worked out again only when what they depend on changed: the wires as the routing reads
 * them, or where the parts and their ports are (`geometry`, nodeGeometry through `wholePixels`, which stands for the
 * node lookup React Flow changes in place). The wires shown are a new array on every render, so a memo keyed by the array
 * worked every route out again on each one, and 200 blocks took minutes to open. One pass takes long on a big canvas
 * (the router's work grows faster than the wires), so there a row of moves (a part dragged) waits: `schedule` calls back,
 * once, when to look again, the moves until then become one pass, and the wires keep their last routes meanwhile. The
 * first moves of a row go at once, so that parts turned, flipped or brought back by an undo have their wires on their
 * ports from the first frame: first the change itself, then the ports as measured. Other wires than before (another
 * canvas, a wire more) are never a drag, and start a new row. Parts that have just come in are hidden until React Flow
 * has measured them, so nothing is routed until then. A small canvas never waits. `passes` counts the routes worked out,
 * for a test that counts work, not time.
 */
export function routeCache(
  route: typeof routeCanvasWires = routeCanvasWires,
  schedule: (again: () => void) => void = (again) => void setTimeout(again, 0),
  now: () => number = () => performance.now(),
) {
  let key: string | undefined;
  let routes: Map<string, WireRoute> | undefined;
  let took = 0;
  let waiting = false;
  let due = false;
  let row = 0; // the moves since the last still moment, or since the wires were others
  let last = -Infinity; // when the last move was seen or routed
  let wiresBefore: string | undefined;
  const cache = {
    passes: 0,
    /** `again`: asked to be called when the canvas should ask again, after a change that waited. */
    routes(
      nodeLookup: ReactFlowState["nodeLookup"],
      shown: readonly ShownWire[],
      geometry: string,
      again: () => void = () => {},
      either = false,
    ) {
      const wiresNow = wiresKey(shown);
      const asked = `${geometry}\n${wiresNow}`;
      if (routes && asked === key) return routes;
      if (routes && [...nodeLookup.values()].some((n) => !n.hidden && !n.internals.handleBounds)) return routes;
      if (wiresNow !== wiresBefore || now() - last > STILL_MS) row = 0;
      wiresBefore = wiresNow;
      last = now();
      row++;
      const big = took > SLOW_MS || shown.length > MANY_WIRES;
      if (routes && big && row > AT_ONCE && !due) {
        if (!waiting) {
          waiting = true;
          schedule(() => {
            waiting = false;
            due = true;
            again();
          });
        }
        return routes;
      }
      due = false;
      key = asked;
      cache.passes++;
      const start = now();
      routes = route(nodeLookup, shown, either);
      last = now();
      took = last - start;
      return routes;
    },
  };
  return cache;
}

/** How many wires meet at each port of each part (CompactBlock's `wires`: three or more draw a junction dot). */
export function wiresPerPort(edges: readonly WireEnds[]): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  for (const w of edges)
    for (const [node, handle] of [
      [w.source, w.sourceHandle],
      [w.target, w.targetHandle],
    ] as const) {
      if (!handle) continue;
      const c = out.get(node) ?? {};
      c[handle] = (c[handle] ?? 0) + 1;
      out.set(node, c);
    }
  return out;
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

/**
 * The port a branch pulled out of a wire starts at, grabbed at `at` on its route `points`: the wire's output, and for a
 * wire with no direction the port nearer to where it was grabbed.
 */
export function branchAnchor(wire: ShownWire, points: readonly Point[], at: Point): Anchor {
  const far = (p: Point) => Math.hypot(p[0] - at[0], p[1] - at[1]);
  return noDirection(wire.kind) && far(points[points.length - 1]) < far(points[0])
    ? { nodeId: wire.target, handleId: wire.targetHandle ?? null, type: "source" }
    : { nodeId: wire.source, handleId: wire.sourceHandle ?? null, type: "source" };
}

/** Whether port `handle` is a source and a target square in one place: it has no direction, and takes a wire from
 *  either side. */
export function bothWays(node: ReturnType<ReactFlowState["nodeLookup"]["get"]>, handle: string | null): boolean {
  const { source, target } = node?.internals.handleBounds ?? {};
  return !!source?.some(
    (s) => s.id === handle && target?.some((t) => t.id === handle && Math.abs(s.x - t.x) + Math.abs(s.y - t.y) < 2),
  );
}
