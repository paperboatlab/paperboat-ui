// The page wiresRedraw.test.ts drives: 300 wires on a canvas (locked unless ?open), which window.step draws again as
// an app does while a run goes: one part's value changes. window.redraws counts the wires React drew for it.
import {
  applyNodeChanges,
  type Edge,
  type EdgeProps,
  Handle,
  type Node,
  type NodeChange,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import { Profiler, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CanvasWires, useCanvasWires } from "../../src/canvas/CanvasWires.tsx";
import { WireEdge } from "../../src/canvas/WireEdge.tsx";

const WIRES = 300;
const open = new URLSearchParams(location.search).has("open");

function Part({ data }: NodeProps<Node<{ value: number }>>) {
  return (
    <div style={{ width: 80, height: 40, border: "1px solid" }}>
      <Handle id="in" type="target" position={Position.Left} />
      {data.value}
      <Handle id="out" type="source" position={Position.Right} />
    </div>
  );
}

let redraws = 0;
function Counted(props: EdgeProps) {
  return (
    <Profiler id={props.id} onRender={() => redraws++}>
      <WireEdge {...props} />
    </Profiler>
  );
}
const nodeTypes = { part: Part };
const edgeTypes = { wire: Counted };

const PARTS: Node<{ value: number }>[] = Array.from({ length: WIRES + 1 }, (_, i) => ({
  id: `p${i}`,
  type: "part",
  position: { x: (i % 20) * 140, y: Math.floor(i / 20) * 90 },
  data: { value: 0 },
}));
const EDGES: Edge[] = Array.from({ length: WIRES }, (_, i) => ({
  id: `w${i}`,
  source: `p${i}`,
  sourceHandle: "out",
  target: `p${i + 1}`,
  targetHandle: "in",
  type: "wire",
}));

function Canvas() {
  const [nodes, setNodes] = useState(PARTS);
  // the app's callbacks are new ones on every render, as they are in an app
  const wires = useCanvasWires({
    edges: EDGES,
    wire: () => ({ kind: "signal" }),
    check: () => null,
    locked: !open,
    make: () => {},
    move: () => {},
    bend: () => {},
    remove: () => {},
    pulled: () => ({ kind: "signal" }),
  });
  Object.assign(window, {
    /** One part's value changes; how long the canvas took to draw that, in ms. */
    step() {
      const start = performance.now();
      flushSync(() => setNodes((all) => all.map((n, i) => (i ? n : { ...n, data: { value: n.data.value + 1 } }))));
      return performance.now() - start;
    },
    redraws: () => redraws,
  });
  return (
    <CanvasWires wires={wires}>
      <div {...wires.canvas} style={{ width: "100vw", height: "100vh" }}>
        <ReactFlow
          nodes={nodes}
          edges={EDGES}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={(c: NodeChange<Node<{ value: number }>>[]) => setNodes((n) => applyNodeChanges(c, n))}
          {...wires.flow}
          fitView
          minZoom={0.1}
          proOptions={{ hideAttribution: true }}
        />
      </div>
    </CanvasWires>
  );
}

createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <Canvas />
  </ReactFlowProvider>,
);
