// The page matrixPeek.test.ts drives: a compact block whose caption is a 20×30 matrix, with blocks after it on the
// canvas (below and beside, later in React Flow's order) and a wire under where its values float on hover.
import { createRoot } from "react-dom/client";
import { ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import type { BlockDef } from "../../src/canvas/types.ts";

const GAIN: BlockDef = {
  type: "gain",
  label: "Gain",
  kind: "function",
  inputs: [{ id: "u", type: "signal" }],
  outputs: [{ id: "y", type: "signal" }],
  params: [],
  view: { compact: true, value: "{k}" },
};
const big = Array.from({ length: 20 }, (_, i) =>
  Array.from({ length: 30 }, (_, j) => (i === j ? 1.5 : 0)).join(" "),
).join("; ");
const Gain = ({ id, data }: { id: string; data: { k: string } }) => (
  <CompactBlock id={id} def={GAIN} params={{ k: data.k }} selected={false} />
);

const nodes: Node[] = [
  { id: "a", type: "gain", position: { x: 200, y: 40 }, data: { k: big } },
  { id: "b", type: "gain", position: { x: 200, y: 140 }, data: { k: "[1 0 0 0; 0 1 0 0; 0 0 1 0; 0 0 0 1]" } },
  { id: "c", type: "gain", position: { x: 300, y: 140 }, data: { k: "2" } },
  { id: "d", type: "gain", position: { x: 100, y: 140 }, data: { k: "3" } },
];
const edges: Edge[] = [{ id: "e", source: "d", target: "c", sourceHandle: "y", targetHandle: "u" }];
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 900, height: 600 }}>
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={{ gain: Gain }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
  </div>,
);
