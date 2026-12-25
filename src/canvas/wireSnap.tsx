import { Handle, type Position, useNodeId, type Connection, type ReactFlowState } from "@xyflow/react";
import { createContext, useContext, type CSSProperties } from "react";

/**
 * How easily a wire finds a port (#52), in screen px; one place to tune it (#33).
 * `connect`: a drop this close to a port that accepts the wire snaps to it; `reconnect`:
 * how close to a wire's end you grab it to move it.
 */
export const SNAP = { connect: 40, reconnect: 20 };

/** One end of a wire being dragged: the port that stays put. */
export type Anchor = { nodeId: string; handleId: string | null; type: "source" | "target" };

/** What a PortHandle needs while a wire is dragged; null when none is. */
export type WireDrag = {
  /** The port the wire would join if dropped now: the nearest that accepts it. */
  target: { nodeId: string; handleId: string | null } | null;
  /** May this port take the wire? Ports that can't are dimmed. */
  accepts: (nodeId: string, handleId: string | null, side: "source" | "target") => boolean;
  /** In words, why this port can't take the wire (shown as its hover title while dragging); null if it can or no reason is known. */
  why?: (nodeId: string, handleId: string | null, side: "source" | "target") => string | null;
};
export const WireDragContext = createContext<WireDrag | null>(null);

/** The connection a wire from `anchor` to the port (`nodeId`, `handleId`) would make. */
export function connectionOf(anchor: Anchor, nodeId: string, handleId: string | null): Connection {
  return anchor.type === "source"
    ? { source: anchor.nodeId, sourceHandle: anchor.handleId, target: nodeId, targetHandle: handleId }
    : { source: nodeId, sourceHandle: handleId, target: anchor.nodeId, targetHandle: anchor.handleId };
}

/** Whether a port's handle is closed to wires (not connectable, as a hidden port's is not). */
export function closedPorts(domNode: Element | null | undefined) {
  const closed = new Set(
    [...(domNode?.querySelectorAll(".react-flow__handle:not(.connectable.connectableend)") ?? [])].map((h) =>
      [h.getAttribute("data-nodeid"), h.getAttribute("data-handleid") ?? "", h.classList.contains("source")].join("\n"),
    ),
  );
  return (nodeId: string, handleId: string | null | undefined, type: "source" | "target") =>
    closed.has([nodeId, handleId ?? "", type === "source"].join("\n"));
}

/**
 * The port nearest `point` (flow coordinates) within `radius` px of it that accepts a wire
 * from `anchor`. React Flow's own snap takes the nearest port whether or not it accepts,
 * so a wrong-type port beside the right one would steal the drop. `either`: a port on the
 * anchor's own side may take it too (wires without a direction).
 */
export function nearestAccepting(
  state: ReactFlowState,
  point: { x: number; y: number },
  radius: number,
  anchor: Anchor,
  valid: (c: Connection) => boolean,
  either = false,
): { nodeId: string; handleId: string | null } | null {
  const reach = radius / state.transform[2]; // px on screen to flow units
  const closed = closedPorts(state.domNode);
  const side = anchor.type === "source" ? "target" : "source";
  let best: { nodeId: string; handleId: string | null } | null = null;
  let bestDistance = reach;
  for (const node of state.nodeLookup.values()) {
    const bounds = node.internals.handleBounds;
    for (const [type, h] of [
      ...(bounds?.[side] ?? []).map((h) => [side, h] as const),
      ...(either ? (bounds?.[anchor.type] ?? []).map((h) => [anchor.type, h] as const) : []),
    ]) {
      if (closed(node.id, h.id, type)) continue;
      const d = Math.hypot(
        node.internals.positionAbsolute.x + h.x + h.width / 2 - point.x,
        node.internals.positionAbsolute.y + h.y + h.height / 2 - point.y,
      );
      if (d <= bestDistance && valid(connectionOf(anchor, node.id, h.id ?? null))) {
        best = { nodeId: node.id, handleId: h.id ?? null };
        bestDistance = d;
      }
    }
  }
  return best;
}

/**
 * A port's handle. While a wire is dragged: the port it would join is raised and ringed,
 * ports that can't take it are dimmed. The hit area is a 24px square round the 8px dot.
 */
export function PortHandle({
  type,
  position,
  id,
  className,
  top,
  left,
  label,
  title,
  color,
  closed,
}: {
  type: "source" | "target";
  position: Position;
  id: string;
  className?: string;
  /** Where on the block's side it sits, when not in a port row (a compact block's dots). */
  top?: string;
  /** Likewise along a top or bottom side. */
  left?: string;
  /** Shown on hover and read aloud: for a port with no name row beside it. */
  label?: string;
  title?: string;
  /** The connector's own fill, for a port that keeps its class's design. */
  color?: string;
  /** No wire starts or ends here: a hidden port's handle, which stays for the wires it already has. */
  closed?: boolean;
}) {
  const nodeId = useNodeId();
  const drag = useContext(WireDragContext);
  const state =
    !drag || !nodeId
      ? ""
      : drag.target?.nodeId === nodeId && drag.target.handleId === id
        ? "wire-target"
        : drag.accepts(nodeId, id, type)
          ? ""
          : "wire-dim";
  const why = state === "wire-dim" && drag && nodeId ? drag.why?.(nodeId, id, type) : null;
  return (
    <Handle
      type={type}
      position={position}
      id={id}
      className={[className, state].filter(Boolean).join(" ")}
      style={{ ...(top || left ? { top, left } : {}), ...(color ? ({ "--ip-color": color } as CSSProperties) : {}) }}
      aria-label={label}
      title={why ?? title}
      {...(closed && { isConnectable: false, isConnectableStart: false, isConnectableEnd: false })}
    >
      {label && <span className={`port-tip ${type === "target" ? "in" : "out"}`}>{label}</span>}
    </Handle>
  );
}
