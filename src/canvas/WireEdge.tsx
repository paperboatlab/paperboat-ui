// A wire on a canvas: routed square round the parts (the canvas's one pass), or along the bends the user dragged; a step
// wire 2 px with its arrowhead, an image wire dashed, a physical one by its class; the selected one in the accent, 2 px,
// with its remove key and its movable segments. Wires out of one port run as one line and part at a dot; Ctrl-drag or
// right-drag on a wire pulls a new branch out of it. It is React Flow's edge type under CanvasWires (useCanvasWires).

import { BaseEdge, EdgeLabelRenderer, Position, useReactFlow, useStoreApi, type EdgeProps } from "@xyflow/react";
import { memo, useContext, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { RemoveKey } from "../controls/Key.tsx";
import { CanvasWiresContext, type CanvasWiresState } from "./canvasWiresContext.ts";
import { branchAnchor, type ShownWire } from "./canvasWiresModel.ts";
import { untick } from "./routeSearch.ts";
import { useWireBends } from "./wireBends.tsx";
import { closedPorts } from "./wireSnap.tsx";
import {
  middleOf,
  nearestOnRoute,
  orthoPoints,
  roundedPolyline,
  shortened,
  squareUp,
  stepArrow,
  type Point,
  type Side,
  type WireRoute,
} from "./wireRouting.ts";

const sideOf = (p: Position): Side =>
  p === Position.Left ? "left" : p === Position.Top ? "top" : p === Position.Bottom ? "bottom" : "right";

export function WireEdge({ id, selected, markerEnd, ...ends }: EdgeProps) {
  // Every wire hears of every change of the canvas's (a drag's new routes among them) and hands on only what it shows:
  // a drag of one part changes a few routes of hundreds, and only those wires are drawn again.
  const canvas = useContext(CanvasWiresContext)!;
  return (
    <Drawn
      id={id}
      selected={!!selected}
      markerEnd={markerEnd}
      source={ends.source}
      target={ends.target}
      sourceX={ends.sourceX}
      sourceY={ends.sourceY}
      targetX={ends.targetX}
      targetY={ends.targetY}
      sourcePosition={ends.sourcePosition}
      targetPosition={ends.targetPosition}
      wire={canvas.wires.get(id)}
      route={canvas.routes.get(id)}
      follow={canvas.lit ? (canvas.lit.has(id) ? " lit" : " dim") : ""}
      locked={canvas.locked}
      sourcePinned={canvas.pinned.has(ends.source)}
      targetPinned={canvas.pinned.has(ends.target)}
      branching={canvas.line?.wire === id ? canvas.line : null}
      pulled={canvas.pulled}
      branch={canvas.branch}
      bend={canvas.bend}
      remove={canvas.remove}
      finish={canvas.finish}
    />
  );
}

type DrawnProps = Pick<
  EdgeProps,
  | "markerEnd"
  | "source"
  | "target"
  | "sourceX"
  | "sourceY"
  | "targetX"
  | "targetY"
  | "sourcePosition"
  | "targetPosition"
> &
  Pick<CanvasWiresState, "locked" | "pulled" | "branch" | "bend" | "remove" | "finish"> & {
    id: string;
    selected: boolean;
    wire: ShownWire | undefined;
    route: WireRoute | undefined;
    follow: string;
    sourcePinned: boolean;
    targetPinned: boolean;
    branching: CanvasWiresState["line"];
  };

const samePoints = (a: readonly Point[] = [], b: readonly Point[] = []) =>
  a.length === b.length && a.every(([x, y], i) => x === b[i]![0] && y === b[i]![1]);
/** Whether two routes draw alike: a pass makes new ones also where nothing moved. */
const sameRoute = (a?: WireRoute, b?: WireRoute) =>
  a === b ||
  (!!a &&
    !!b &&
    a.labelX === b.labelX &&
    a.labelY === b.labelY &&
    samePoints(a.points, b.points) &&
    samePoints(a.branches, b.branches));

const Drawn = memo(Wire, (a, b) =>
  (Object.keys(b) as (keyof DrawnProps)[]).every((k) => (k === "route" ? sameRoute(a[k], b[k]) : a[k] === b[k])),
);

function Wire({ id, selected, markerEnd, wire, route, follow, ...canvas }: DrawnProps) {
  const { screenToFlowPosition } = useReactFlow();
  const store = useStoreApi();
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition } = canvas;
  const look = wire?.look ? ` ${wire.look}` : "";
  const ink = wire?.color ? ({ "--wire-ink": wire.color } as CSSProperties) : undefined;

  // The ports as the router saw them, else as React Flow does.
  const from: Point = route ? route.points[0] : [sourceX, sourceY];
  const to: Point = route ? route.points[route.points.length - 1] : [targetX, targetY];
  const routed = wire?.bends
    ? squareUp(from, wire.bends, to)
    : (route?.points ?? untick(orthoPoints(from, sideOf(sourcePosition), to, sideOf(targetPosition))));
  const { points, handles } = useWireBends(
    routed,
    selected && !canvas.locked,
    (bends) => canvas.bend(id, bends),
    () => canvas.finish(id),
  );
  const dots = route?.branches ?? [];
  // The line at a pin starts at the port's edge (React Flow's own end), not in its middle: the board is under the
  // wires, and the pin is seen whole and takes a press.
  const atPin = (pinned: boolean, at: Position, x: number, y: number, end: Point) => {
    if (!pinned) return 0;
    return at === Position.Left || at === Position.Right ? Math.abs(x - end[0]) : Math.abs(y - end[1]);
  };
  const drawn = shortened(
    points,
    atPin(canvas.sourcePinned, sourcePosition, sourceX, sourceY, from),
    atPin(canvas.targetPinned, targetPosition, targetX, targetY, to),
  );
  const path = roundedPolyline(drawn, 8, dots);

  // Ctrl-drag or right-drag pulls a branch out of the wire, once the pointer has moved (a Ctrl-click still picks it).
  const grab = (e: ReactPointerEvent) => {
    if (canvas.locked || !wire || !(e.ctrlKey || e.metaKey || e.button === 2)) return;
    e.preventDefault(); // no pan, no box
    const down = { x: e.clientX, y: e.clientY };
    const move = (m: PointerEvent) => {
      if (Math.hypot(m.clientX - down.x, m.clientY - down.y) < 4) return;
      off();
      const at = screenToFlowPosition(down);
      // off the finished route: one still being worked out is run out first
      const way = canvas.finish(id) ?? points;
      const on = nearestOnRoute(way, [at.x, at.y]);
      const closed = closedPorts(store.getState().domNode);
      const from = branchAnchor(wire, way, on, (n, h) => closed(n, h, "source") || closed(n, h, "target"));
      if (from) canvas.branch(id, from, on);
    };
    const off = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", off);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", off);
  };
  const { branching } = canvas;
  // as the app says a pulled wire looks (ConnectionLine), else in the ink of the wire it leaves
  const as = branching && canvas.pulled?.(branching.anchor, branching.onto);
  const arrow = wire?.kind === "step" ? stepArrow(drawn) : null;
  const [x, y] = route && !wire?.bends && points === routed ? [route.labelX, route.labelY] : middleOf(points);
  return (
    <>
      {/* Casing: a wider stroke in the canvas colour, so where wires cross, one is seen to pass over the other. */}
      <path d={path} className={`wire-casing${follow}${look}`} />
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={ink}
        className={`wire-${wire?.kind ?? "signal"}${follow}${look}`}
      />
      {arrow && <polygon className={`wire-arrow${follow}${look}`} style={ink} points={arrow} />}
      {dots.map(([cx, cy]) => (
        <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={3.5} className={`wire-dot${follow}${look}`} style={ink} />
      ))}
      {/* Where a branch is grabbed: a wide, invisible stroke (nokey: a key held here pulls one, not a selection box). */}
      <path
        d={path}
        className="wire-hit nokey"
        data-wire={id}
        onPointerDown={grab}
        onContextMenu={(e) => !canvas.locked && e.preventDefault()}
      />
      {branching && (
        <path
          className={
            as
              ? `react-flow__edge-path wire-${as.kind ?? "signal"} wire-branching${as.look ? ` ${as.look}` : ""}`
              : "wire-branching"
          }
          style={as ? (as.color ? ({ "--wire-ink": as.color } as CSSProperties) : undefined) : ink}
          d={roundedPolyline([branching.from, [branching.from[0], branching.to[1]], branching.to], 8)}
        />
      )}
      {selected && !canvas.locked && (
        <EdgeLabelRenderer>
          <span
            className="wire-remove nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y - 16}px)` }}
          >
            <RemoveKey label="Delete the wire" onClick={() => canvas.remove(id)} />
          </span>
        </EdgeLabelRenderer>
      )}
      {handles}
    </>
  );
}
