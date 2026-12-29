// The page pinsUnderWires.test.ts drives: the board as a part (fixtures/roverPart.tsx) with the kit's own wires, one of
// them saved on a way across the board.
import {
  applyNodeChanges,
  ConnectionMode,
  type Edge,
  type NodeChange,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import "@xyflow/react/dist/style.css";
import { CanvasWires, useCanvasWires } from "../../src/canvas/CanvasWires.tsx";
import { WireEdge } from "../../src/canvas/WireEdge.tsx";
import type { Point } from "../../src/canvas/wireRouting.ts";
import { PART_NODES, PART_TYPES } from "../fixtures/roverPart.tsx";

if (location.search === "?dark") document.documentElement.dataset.theme = "dark";

type Wire = Edge<{ bends?: Point[] }>;
const wire = (id: string, sourceHandle: string, targetHandle: string, bends?: Point[]): Wire => ({
  id,
  source: "board",
  sourceHandle,
  target: "motor",
  targetHandle,
  type: "wire",
  data: { bends },
});
// D2 stands at x 126: its wire goes down the board, and out of its right edge below the chip
const EDGES = [
  wire("d9", "D9", "p"),
  wire("gnd", "GND", "n"),
  wire("over", "D2", "p", [
    [126, 215],
    [456, 215],
  ]),
];

function Page() {
  const [nodes, setNodes] = useState(PART_NODES);
  const wires = useCanvasWires<Wire>({
    edges: EDGES,
    wire: (e) => ({ bends: e.data?.bends }),
    check: () => null,
    make: (c) => Object.assign(window, { made: c }),
    move: (_, c) => Object.assign(window, { moved: c }),
    bend: () => {},
    remove: () => {},
    refused: () => {},
  });
  return (
    <CanvasWires wires={wires}>
      <div {...wires.canvas} style={{ width: "100vw", height: "100vh" }}>
        <ReactFlow
          nodes={nodes}
          edges={EDGES}
          nodeTypes={PART_TYPES}
          edgeTypes={{ wire: WireEdge }}
          connectionMode={ConnectionMode.Loose}
          onNodesChange={(c: NodeChange[]) => setNodes((n) => applyNodeChanges(c, n))}
          {...wires.flow}
          proOptions={{ hideAttribution: true }}
        />
      </div>
    </CanvasWires>
  );
}

createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <Page />
  </ReactFlowProvider>,
);
