// The page releasePass.test.ts drives: 150 parts in rows with two wires into most, a canvas whose pass over every wire
// takes several frames. `?at=<index>,<x>,<y>` puts a part there from the start. window.pick selects a wire, window.bent
// and window.places say what was bent and where the parts are.
import {
  applyEdgeChanges,
  applyNodeChanges,
  type Edge,
  type EdgeChange,
  Handle,
  type Node,
  type NodeChange,
  Position,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CanvasWires, useCanvasWires } from "../../src/canvas/CanvasWires.tsx";
import { WireEdge } from "../../src/canvas/WireEdge.tsx";

const PARTS = 150;
const COLUMNS = 15;

function Part() {
  return (
    <div style={{ width: 66, height: 56, border: "1px solid", background: "var(--paper, white)" }}>
      <Handle id="a" type="target" position={Position.Left} style={{ top: 14 }} />
      <Handle id="b" type="target" position={Position.Left} style={{ top: 42 }} />
      <Handle id="out" type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { part: Part };
const edgeTypes = { wire: WireEdge };

const moved = new Map(
  new URLSearchParams(location.search).getAll("at").map((at) => {
    const [i, x, y] = at.split(",").map(Number);
    return [i, { x: x!, y: y! }];
  }),
);
const NODES: Node[] = Array.from({ length: PARTS }, (_, i) => ({
  id: `p${i}`,
  type: "part",
  position: moved.get(i) ?? { x: (i % COLUMNS) * 140, y: Math.floor(i / COLUMNS) * 100 + (i % 3) * 8 },
  data: {},
}));
const wire = (from: number, to: number, port: string): Edge => ({
  id: `p${from}-p${to}`,
  source: `p${from}`,
  sourceHandle: "out",
  target: `p${to}`,
  targetHandle: port,
  type: "wire",
});
const EDGES: Edge[] = NODES.flatMap((_, i) => [
  ...(i > 0 ? [wire(i - 1, i, "a")] : []),
  ...(i > COLUMNS + 1 ? [wire(i - COLUMNS - 2, i, "b")] : []),
]);

const bent: string[] = [];

function Canvas() {
  const [nodes, setNodes] = useState(NODES);
  const [edges, setEdges] = useState(EDGES);
  const wires = useCanvasWires({
    edges,
    wire: () => ({ kind: "signal" }),
    check: () => null,
    make: () => {},
    move: () => {},
    bend: (edge) => void bent.push(edge.id),
    remove: () => {},
  });
  Object.assign(window, {
    pick: (id: string) => setEdges((all) => all.map((e) => ({ ...e, selected: e.id === id }))),
    bent,
    places: () => nodes.map((n) => n.position),
  });
  return (
    <CanvasWires wires={wires}>
      <div {...wires.canvas} style={{ width: "100vw", height: "100vh" }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={(c: NodeChange[]) => setNodes((n) => applyNodeChanges(c, n))}
          onEdgesChange={(c: EdgeChange[]) => setEdges((e) => applyEdgeChanges(c, e))}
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
