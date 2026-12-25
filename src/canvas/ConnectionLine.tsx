// The wire being drawn from a port: routed square and inked like every placed wire, so it doesn't change look
// when it lands. Pass it to React Flow as `connectionLineComponent` (useCanvasWires does). On a canvas whose app says how
// a pulled wire looks (`pulled`), it has the width and the ink of the wire it becomes.
import { Position, type ConnectionLineComponentProps } from "@xyflow/react";
import { useContext, type CSSProperties } from "react";
import { CanvasWiresContext } from "./canvasWiresContext.ts";
import { orthoPoints, roundedPolyline, type Side } from "./wireRouting.ts";

const side = (p: Position): Side =>
  p === Position.Left ? "left" : p === Position.Top ? "top" : p === Position.Bottom ? "bottom" : "right";

export function ConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition,
  fromHandle,
  toHandle,
  connectionStatus,
}: ConnectionLineComponentProps) {
  const pulled = useContext(CanvasWiresContext)?.pulled;
  const d = roundedPolyline(orthoPoints([fromX, fromY], side(fromPosition), [toX, toY], side(toPosition)), 8);
  if (!pulled) return <path className="wire-drawing" d={d} />;
  const at = (h: typeof fromHandle) => ({ nodeId: h.nodeId, handleId: h.id ?? null, type: h.type });
  const onto = connectionStatus === "valid" && toHandle ? at(toHandle) : null;
  const { kind = "signal", color, look } = pulled(at(fromHandle), onto);
  return (
    <path
      className={`react-flow__edge-path wire-${kind}${look ? ` ${look}` : ""}`}
      style={color ? ({ "--wire-ink": color } as CSSProperties) : undefined}
      d={d}
    />
  );
}
