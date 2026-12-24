// The page blockRing.test.ts drives: one plate on a real React Flow canvas, reached with Tab. It has none of React Flow's
// stylesheets: the test puts in the one an app loads, before the kit's.
import { createRoot } from "react-dom/client";
import { type NodeProps, ReactFlow } from "@xyflow/react";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import type { BlockDef } from "../../src/canvas/types.ts";

const def: BlockDef = { type: "gain", label: "Gain", kind: "function", inputs: [], outputs: [], params: [] };
const Block = ({ id }: NodeProps) => <CompactBlock id={id} def={def} params={{}} selected={false} />;

createRoot(document.getElementById("root")!).render(
  <div style={{ width: 600, height: 400 }}>
    <ReactFlow
      defaultNodes={[{ id: "a", type: "block", position: { x: 200, y: 150 }, data: {} }]}
      nodeTypes={{ block: Block }}
    />
  </div>,
);
