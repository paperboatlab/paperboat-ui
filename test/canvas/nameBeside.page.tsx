// Blocks with ports at their bottom on a real React Flow canvas, for nameBesideBrowser.test.ts: the test wires, renames
// and fits through `window`.
import {
  applyEdgeChanges,
  applyNodeChanges,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import "@xyflow/react/dist/style.css";
import { CanvasWires, useCanvasWires } from "../../src/canvas/CanvasWires.tsx";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import type { BlockDef, IconDef, ParamValue } from "../../src/canvas/types.ts";
import { WireEdge } from "../../src/canvas/WireEdge.tsx";

type Port = [id: string, side: "left" | "right" | "top" | "bottom", at?: number];
const icon = (ports: Port[]): IconDef => ({
  g: [
    {
      t: "line",
      p: [
        [20, 50],
        [80, 50],
      ],
    },
  ],
  ports: ports.map(([id, side, at = 50]) => ({ id, class: "Pin", side, at })),
});
type Data = { label: string; ports?: Port[]; value?: string };

function Plate({ id, data, selected }: NodeProps<Node<Data>>) {
  // a plain block, turned so that its output is at the bottom; else one whose icon places its ports
  const def: BlockDef = data.ports
    ? {
        type: id,
        label: data.label,
        kind: "function",
        inputs: [],
        outputs: [],
        params: [],
        view: { compact: true, icon: icon(data.ports), value: data.value },
      }
    : {
        type: id,
        label: data.label,
        kind: "function",
        inputs: [{ id: "u", type: "signal" }],
        outputs: [{ id: "y", type: "signal" }],
        params: [],
        view: { compact: true, glyph: "gain" },
      };
  const params: Record<string, ParamValue> = data.value ? { k: 2.5 } : {};
  return (
    <>
      <CompactBlock
        id={id}
        def={def}
        sides={data.ports ? undefined : { bottom: ["y"] }}
        params={params}
        selected={!!selected}
        card={<div style={{ width: 90 }}>{data.label}</div>}
      />
      {/* what an app may draw beside a block in its node */}
      {id === "one" && (
        <button type="button" className="beside-block" style={{ position: "absolute", top: -16, left: 0 }}>
          tag
        </button>
      )}
    </>
  );
}

const at = (id: string, x: number, y: number, data: Data): Node<Data> => ({
  id,
  type: "plate",
  position: { x, y },
  data,
});
const NODES: Node<Data>[] = [
  at("one", 100, 160, {
    label: "capacitor3",
    ports: [
      ["a", "left"],
      ["b", "bottom"],
    ],
  }),
  at("two", 320, 160, {
    label: "kp",
    value: "{k}",
    ports: [
      ["l", "bottom", 25],
      ["r", "bottom", 75],
    ],
  }),
  at("turned", 520, 160, { label: "turned" }),
  // above and below the place where the first one's name goes: a straight wire between them would cross it
  at("up", 147, 20, { label: "up", ports: [["d", "bottom"]] }),
  at("down", 147, 320, { label: "down", ports: [["t", "top"]] }),
  at("far", 420, 380, {
    label: "far",
    ports: [
      ["t", "top", 25],
      ["s", "top", 75],
      ["a", "left"],
    ],
  }),
];

/** "one.b down.t" */
const edge = (ends: string): Edge => {
  const [[source, sourceHandle], [target, targetHandle]] = ends.split(" ").map((end) => end.split("."));
  return { id: ends, source, sourceHandle, target, targetHandle, type: "wire", data: {} };
};

function Canvas() {
  const [nodes, setNodes] = useState(NODES);
  const [edges, setEdges] = useState<Edge[]>([]);
  const flow = useReactFlow();
  Object.assign(window, {
    wire: (...ends: string[]) => setEdges(ends.map(edge)),
    rename: (id: string, label: string) =>
      setNodes((all) => all.map((n) => (n.id === id ? { ...n, data: { ...n.data, label } } : n))),
    fit: () => flow.fitView({ padding: 0, duration: 0 }),
  });
  const wires = useCanvasWires({
    edges,
    wire: () => ({ kind: "signal" }),
    check: () => null,
    make: (c) => setEdges((all) => [...all, edge(`${c.source}.${c.sourceHandle} ${c.target}.${c.targetHandle}`)]),
    move: () => {},
    bend: () => {},
    remove: () => {},
  });
  return (
    <CanvasWires wires={wires}>
      <div {...wires.canvas} style={{ width: 720, height: 560 }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={{ plate: Plate }}
          edgeTypes={{ wire: WireEdge }}
          onNodesChange={(c: NodeChange[]) => setNodes((n) => applyNodeChanges(c, n) as Node<Data>[])}
          onEdgesChange={(c: EdgeChange[]) => setEdges((e) => applyEdgeChanges(c, e))}
          {...wires.flow}
          proOptions={{ hideAttribution: true }}
        />
      </div>
    </CanvasWires>
  );
}

document.body.style.margin = "0";
createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <Canvas />
  </ReactFlowProvider>,
);
