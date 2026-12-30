// An app's canvas with what the apps put on one (two blocks and a wire, the overview, the canvas tools, a bar over the
// selection), at the interface scale ?scale= as a browser tab takes it (applyScale): canvasScaleBrowser.test.ts.
import { Background, MiniMap, NodeToolbar, ReactFlow, ReactFlowProvider, type Edge, type Node } from "@xyflow/react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
import "@xyflow/react/dist/style.css";
import { CanvasTools } from "../src/canvas/CanvasTools.tsx";
import { applyScale, type Scale } from "../src/theme/scale.ts";

applyScale(Number(new URLSearchParams(location.search).get("scale") ?? 1) as Scale);

const NODES: Node[] = [
  { id: "a", position: { x: 40, y: 60 }, data: { label: "source" }, sourcePosition: "right" as never, type: "input" },
  { id: "b", position: { x: 320, y: 200 }, data: { label: "gain" }, targetPosition: "left" as never, type: "output" },
];
const EDGES: Edge[] = [{ id: "ab", source: "a", target: "b" }];

createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <ReactFlow
      defaultNodes={NODES}
      defaultEdges={EDGES}
      nodeDragThreshold={0}
      paneClickDistance={0}
      proOptions={{ hideAttribution: true }}
    >
      <Background />
      <MiniMap pannable />
      <CanvasTools />
      <NodeToolbar nodeId="b" isVisible>
        <button type="button" className="bar-key">
          Delete
        </button>
      </NodeToolbar>
    </ReactFlow>
  </ReactFlowProvider>,
);
