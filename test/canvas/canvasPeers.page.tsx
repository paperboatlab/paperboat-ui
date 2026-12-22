// The page canvasPeers.test.ts opens in Chromium, and the pull request's pictures: two blocks and a wire, with two
// other people on the canvas. `?theme=dark`. window.view(x, y, zoom) pans and zooms; window.pointer() is your own
// pointer as an app would send it; window.others(false) leaves nobody else there,
// window.move(x, y) moves a block. Nothing here draws the marks again: they follow by themselves.
import { Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node } from "@xyflow/react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import { CanvasPeers, useCanvasPointer, type CanvasPeer } from "../../src/canvas/index.ts";
import { useTheme, type Theme } from "../../src/theme/theme.tsx";

const NODES: Node[] = [
  { id: "arm", type: "part", position: { x: 70, y: 90 }, data: { label: "Rotary arm" } },
  { id: "pendulum", type: "part", position: { x: 340, y: 220 }, data: { label: "Pendulum" } },
];
const EDGES: Edge[] = [{ id: "shaft", source: "arm", target: "pendulum" }];
const OTHERS: CanvasPeer[] = [
  { window: "1", name: "Ada", color: 1, canvas: { point: [168, 132], selection: ["arm", "gone"] } },
  { window: "2", name: "Grace", color: 3, canvas: { point: [300, 190], selection: ["wire:shaft"] } },
];

function Part({ data }: { data: { label: string } }) {
  return (
    <div
      style={{
        padding: "14px 22px",
        background: "var(--surface-raised)",
        border: "1px solid var(--line-strong)",
        borderRadius: "var(--radius-md)",
        font: "var(--size-xs) var(--font-sans)",
        color: "var(--text)",
      }}
    >
      {data.label}
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const TYPES = { part: Part };

function Canvas() {
  const wrap = useRef<HTMLDivElement>(null);
  const [there, setThere] = useState(true);
  return (
    <div ref={wrap} style={{ width: 560, height: 360 }}>
      <ReactFlow defaultNodes={NODES} defaultEdges={EDGES} nodeTypes={TYPES} proOptions={{ hideAttribution: true }}>
        <Inside wrap={wrap} peers={there ? OTHERS : []} setThere={setThere} />
      </ReactFlow>
    </div>
  );
}

function Inside({
  wrap,
  peers,
  setThere,
}: {
  wrap: React.RefObject<HTMLDivElement | null>;
  peers: CanvasPeer[];
  setThere: (there: boolean) => void;
}) {
  const graph = useReactFlow();
  const pointer = useCanvasPointer(wrap);
  Object.assign(window, {
    pointer,
    others: setThere,
    move: (x: number, y: number) => graph.updateNode("arm", { position: { x, y } }),
    view: (x: number, y: number, zoom: number) => graph.setViewport({ x, y, zoom }),
  });
  return <CanvasPeers peers={peers} wrap={wrap} />;
}

function Page() {
  useTheme((new URLSearchParams(location.search).get("theme") as Theme) || "light");
  return (
    <div style={{ background: "var(--surface-ground)", width: 600, padding: 20 }}>
      <ReactFlowProvider>
        <Canvas />
      </ReactFlowProvider>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
