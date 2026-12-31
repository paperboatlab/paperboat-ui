// The page arrangeView.test.ts drives: two blocks (and a hidden one far off). `window.arrange(x)` applies an Arrange
// that puts the second at `x` as an app does it: look first, new places, then fit. `window.pan(x)` moves the view.
import { createRoot } from "react-dom/client";
import { ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useFitAfterArrange } from "../../src/canvas/arrangeView.ts";

const block = (id: string, x: number, hidden = false): Node => ({ id, position: { x, y: 100 }, data: {}, hidden });
const page = window as unknown as { arrange: (x: number) => void; pan: (x: number) => void };

function Canvas() {
  const [nodes, setNodes, onNodesChange] = useNodesState([block("a", 40), block("b", 240), block("far", 5000, true)]);
  const fitAfter = useFitAfterArrange();
  const { setViewport } = useReactFlow();
  page.pan = (x) => void setViewport({ x, y: 0, zoom: 1 });
  page.arrange = (x) => {
    const after = fitAfter();
    setNodes((all) => all.map((n) => (n.id === "b" ? { ...n, position: { x, y: 100 } } : n)));
    setTimeout(() => after({ maxZoom: 1, duration: 0 }), 100);
  };
  return <ReactFlow nodes={nodes} onNodesChange={onNodesChange} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />;
}
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 600, height: 400 }}>
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  </div>,
);
