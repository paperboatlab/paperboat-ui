// A selection on the canvas, light and dark (?theme=dark), in any app's accent (?app=julix): `npm run demo`, then
// open demo/select.html. Two plates and a card selected, one plate not, a selected step wire with its handles and an
// unselected wire. Each selected block takes --select-outline (a thin accent line set off it), the selected wire the
// accent at 2 px, its arrow, handles and remove key too; hover is ink. Shift-drag draws the marquee, and once it ends
// no box is left round the selection. Click, Shift-click and Shift-drag to try it. ?problem adds a plate and a card
// that can't run as they are, each saying why.
import {
  applyEdgeChanges,
  applyNodeChanges,
  BaseEdge,
  EdgeLabelRenderer,
  type Edge,
  type EdgeChange,
  type EdgeProps,
  type Node,
  type NodeChange,
  type NodeProps,
  ReactFlow,
  useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
import { BlockCard } from "../src/canvas/BlockCard.tsx";
import { CompactBlock } from "../src/canvas/Compact.tsx";
import type { BlockDef } from "../src/canvas/types.ts";
import { middleOf, orthoPoints, roundedPolyline, stepArrow } from "../src/canvas/wireRouting.ts";
import { useWireBends } from "../src/canvas/wireBends.tsx";
import { RemoveKey } from "../src/controls/Key.tsx";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
if (q.get("app")) document.documentElement.dataset.app = q.get("app")!;

const def = (type: string, label: string, glyph: string, step = false): BlockDef => ({
  type,
  label,
  kind: "function",
  inputs: [{ id: "in", type: step ? "step" : "signal" }],
  outputs: [{ id: "out", type: step ? "step" : "signal" }],
  params: [],
  view: { compact: true, glyph },
});
const DEFS: Record<string, BlockDef> = {
  gain: def("gain", "Gain", "K", true),
  sum: def("sum", "Sum", "+", true),
  clamp: def("clamp", "Clamp", "≤"),
  out: def("out", "Digital output", "D9"),
};
/** ?problem: why a block can't run as it is. */
const PROBLEM = "D9 is already used by Motor";

function Plate({ id, data, selected }: NodeProps<Node<{ def: string; problem?: string }>>) {
  return <CompactBlock id={id} def={DEFS[data.def]} params={{}} selected={!!selected} problem={data.problem} />;
}

function Card({ data, selected }: NodeProps<Node<{ problem?: string }>>) {
  return (
    <BlockCard
      name="PID"
      kind="function"
      selected={!!selected}
      problem={data.problem}
      ports={{ rows: <div style={{ height: 32 }} /> }}
    />
  );
}

function Wire({ id, selected, data, ...g }: EdgeProps<Edge<{ step?: boolean }>>) {
  const routed = orthoPoints([g.sourceX, g.sourceY], "right", [g.targetX, g.targetY], "left");
  const { points, handles } = useWireBends(routed, !!selected, () => {});
  const { deleteElements } = useReactFlow();
  const arrow = data?.step ? stepArrow(points) : null;
  const path = roundedPolyline(points, 8);
  const [x, y] = middleOf(points);
  return (
    <>
      <path d={path} className="wire-casing" />
      <BaseEdge id={id} path={path} className={data?.step ? "wire-step" : undefined} />
      {arrow && <polygon className="wire-arrow" points={arrow} />}
      {selected && (
        <EdgeLabelRenderer>
          <span
            className="wire-remove nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y - 16}px)` }}
          >
            <RemoveKey label="Delete the wire" onClick={() => void deleteElements({ edges: [{ id }] })} />
          </span>
        </EdgeLabelRenderer>
      )}
      {handles}
    </>
  );
}

const NODES: Node[] = [
  { id: "a", type: "plate", position: { x: 40, y: 40 }, data: { def: "gain" }, selected: true },
  { id: "b", type: "plate", position: { x: 240, y: 120 }, data: { def: "sum" }, selected: true },
  { id: "c", type: "plate", position: { x: 440, y: 40 }, data: { def: "clamp" } },
  { id: "pid", type: "card", position: { x: 40, y: 220 }, data: {}, selected: true },
  ...(q.has("problem")
    ? [
        { id: "lamp", type: "plate", position: { x: 280, y: 230 }, data: { def: "out", problem: PROBLEM } },
        { id: "twice", type: "card", position: { x: 440, y: 220 }, data: { problem: PROBLEM } },
      ]
    : []),
];
const EDGES: Edge[] = [
  { id: "a-b", source: "a", target: "b", type: "wire", data: { step: true }, selected: true },
  { id: "b-c", source: "b", target: "c", type: "wire", data: {} },
];

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const [nodes, setNodes] = useState(NODES);
  const [edges, setEdges] = useState(EDGES);
  return (
    <div style={{ width: "100vw", height: "100vh", background: "var(--surface-panel)" }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={{ plate: Plate, card: Card }}
        edgeTypes={{ wire: Wire }}
        onNodesChange={(c: NodeChange[]) => setNodes((n) => applyNodeChanges(c, n))}
        onEdgesChange={(c: EdgeChange[]) => setEdges((e) => applyEdgeChanges(c, e))}
        proOptions={{ hideAttribution: true }}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
