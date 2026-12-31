// React Flow's node lookup read into the kit's wire routing: where each part and its ports are, and every wire routed
// from port centre to port centre round the other parts (routeWires). Both canvas apps drew the same adapter.

import type { ReactFlowState } from "@xyflow/react";
import type { NameRoom } from "./nameBeside.ts";
import { finished, portKey } from "./routeSearch.ts";
import {
  routeSteps,
  type Obstacle,
  type Point,
  type RouteInput,
  type RouteSteps,
  type Side,
  type WireRoute,
} from "./wireRouting.ts";

type NodeLookup = ReactFlowState["nodeLookup"];

/** A wire as routed: its id and its ends, source first; `step` draws it as a step wire. */
export type LookupWire = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  /** Which element or member an end stands for, where its port stands for several (RouteInput). */
  sourceName?: string;
  targetName?: string;
  step?: boolean;
  /** Its ports have no direction (routeWires): an end may use either square of its port. */
  undirected?: boolean;
  /** Saved corners between the two ports, from the source end. */
  bends?: readonly Point[];
};

export type LookupRouteOptions = {
  /**
   * What stands in for what React Flow has not measured: a part's size, and a part's side when its port is not
   * measured; a port id not found takes the part's first port. Left out, a wire whose port is not measured is not
   * routed (React Flow's own ends are drawn until it is), and an unmeasured part is 0 × 0.
   */
  unmeasured?: { width: number; height: number };
  /** A port is a source and a target square in one place (an acausal one): a wire's end may use either. */
  acausal?: boolean;
  /** The blocks whose names stand beside a wire: where, and how much wider the block's measured box is for it. */
  names?: ReadonlyMap<string, NameRoom>;
};

/** Where one part and its ports are, as a string. */
export function partGeometry(n: NodeLookup extends Map<string, infer N> ? N : never) {
  const { positionAbsolute: at, handleBounds: h } = n.internals;
  const ports = [...(h?.source ?? []), ...(h?.target ?? [])].map((p) => `${p.id}${p.position}@${p.x},${p.y}`).join(" ");
  return `${n.id}${n.hidden ? "~" : "@"}${at.x},${at.y},${n.measured?.width},${n.measured?.height}[${ports}]`;
}

/**
 * Where the parts and their ports are, as one string: React Flow changes its node lookup in place (the same Map),
 * so the routes are worked out again when this changes, not when the lookup does.
 */
export const nodeGeometry = (nodeLookup: NodeLookup) => [...nodeLookup.values()].map(partGeometry).join(";");

const SIDES: readonly string[] = ["left", "right", "top", "bottom"];
const sideOf = (position: string | undefined, none: Side): Side =>
  SIDES.includes(position ?? "") ? (position as Side) : none;

/** Every wire's route, from port centre to port centre, round the other parts and off the other wires. */
export function routeFromNodeLookup(
  nodeLookup: NodeLookup,
  wires: readonly LookupWire[],
  options: LookupRouteOptions = {},
): Map<string, WireRoute> {
  return finished(routeStepsFromNodeLookup(nodeLookup, wires, options));
}

/** The same pass in steps (routeSteps). The lookup is read now: a step later, its parts may have moved. */
export function routeStepsFromNodeLookup(
  nodeLookup: NodeLookup,
  wires: readonly LookupWire[],
  { unmeasured, acausal = false, names }: LookupRouteOptions = {},
): RouteSteps {
  // a hidden part, one in a closed group say, isn't drawn: no wire goes round it or leaves room for it
  const obstacles: Obstacle[] = [];
  for (const n of nodeLookup.values()) {
    if (n.hidden) continue;
    const { x, y } = n.internals.positionAbsolute;
    const name = names?.get(n.id);
    const width = n.measured?.width ?? (unmeasured ? (n.width ?? unmeasured.width) : 0);
    const height = n.measured?.height ?? (unmeasured ? (n.height ?? unmeasured.height) : 0);
    // a name beside a wire is an obstacle of its own: what the box grew by for it is no part of the block
    obstacles.push({ id: n.id, x, y, width: width - (name?.wider ?? 0), height });
    if (name)
      obstacles.push({ id: `${n.id} name`, x: x + name.x, y: y + name.y, width: name.width, height: name.height });
  }
  const inputs: RouteInput[] = [];
  const beside = elementsApart(wires);
  for (const w of wires) {
    const either = acausal || !!w.undirected;
    const s = end(nodeLookup, w.source, w.sourceHandle, "source", either, unmeasured);
    const t = end(nodeLookup, w.target, w.targetHandle, "target", either, unmeasured);
    if (!s || !t) continue;
    beside(s, w.source, w.sourceHandle, w.sourceName);
    beside(t, w.target, w.targetHandle, w.targetName);
    // whole pixels: a port measured a hair off another (zoom) would put a jog in a straight wire
    inputs.push({
      id: w.id,
      source: w.source,
      sourceHandle: w.sourceHandle,
      target: w.target,
      targetHandle: w.targetHandle,
      sourceName: w.sourceName,
      targetName: w.targetName,
      sx: Math.round(s.x),
      sy: Math.round(s.y),
      tx: Math.round(t.x),
      ty: Math.round(t.y),
      sourcePosition: s.side,
      targetPosition: t.side,
      ...(w.step !== undefined && { step: w.step }),
      ...(w.undirected && { undirected: true }),
      ...(w.bends && { bends: w.bends }),
    });
  }
  return routeSteps(inputs, obstacles);
}

/** How far apart the wires of two elements of one port leave it, and across how much of it all of them at most. */
const APART = 5;
const SPREAD = 16;
/** v[2] before v[10]: the lines then lie as the elements are counted. */
const byCount = new Intl.Collator("en", { numeric: true }).compare;

/**
 * Where the wires of one port stand for several of its elements or members, those of each leave it beside the others':
 * from one point their first runs would be one line. Moves `at`, the port's centre, across the port's side.
 */
function elementsApart(wires: readonly LookupWire[]) {
  const names = new Map<string, Set<string>>();
  for (const w of wires)
    for (const [node, handle, name] of [
      [w.source, w.sourceHandle, w.sourceName],
      [w.target, w.targetHandle, w.targetName],
    ] as const) {
      const port = portKey(node, handle);
      names.set(port, (names.get(port) ?? new Set()).add(name ?? ""));
    }
  const sorted = new Map([...names].map(([port, set]) => [port, [...set].sort(byCount)]));
  return (
    at: { x: number; y: number; side: Side },
    node: string,
    handle: string | null | undefined,
    name: string | undefined,
  ) => {
    const all = sorted.get(portKey(node, handle))!;
    if (all.length < 2) return;
    // one of them keeps the port's centre, so that its wire to a part level with it stays straight
    const place = all.indexOf(name ?? "") - Math.floor((all.length - 1) / 2);
    const off = place * Math.min(APART, SPREAD / (all.length - 1));
    at[at.side === "left" || at.side === "right" ? "y" : "x"] += off;
  };
}

/** A port's centre on the canvas and its side, as measured. */
function end(
  nodeLookup: NodeLookup,
  node: string,
  handle: string | null | undefined,
  kind: "source" | "target",
  acausal: boolean,
  unmeasured: LookupRouteOptions["unmeasured"],
): { x: number; y: number; side: Side } | null {
  const n = nodeLookup.get(node);
  if (!n) return null;
  const { x: ax, y: ay } = n.internals.positionAbsolute;
  const own = n.internals.handleBounds?.[kind] ?? [];
  const named = (list: typeof own) => list.find((b) => (b.id ?? null) === (handle ?? null));
  const h =
    named(own) ??
    (acausal ? named(n.internals.handleBounds?.[kind === "source" ? "target" : "source"] ?? []) : undefined) ??
    (unmeasured ? own[0] : undefined);
  if (h)
    return {
      x: ax + h.x + h.width / 2,
      y: ay + h.y + h.height / 2,
      side: sideOf(h.position, kind === "source" ? "right" : "left"),
    };
  if (!unmeasured) return null;
  // no port measured: the part's own edge, its output on the right and its input on the left
  const { width: w, height: ht } = {
    width: n.measured?.width ?? unmeasured.width,
    height: n.measured?.height ?? unmeasured.height,
  };
  return { x: kind === "source" ? ax + w : ax, y: ay + ht / 2, side: kind === "source" ? "right" : "left" };
}
