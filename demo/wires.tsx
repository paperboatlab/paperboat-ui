// The canvas's wires (useCanvasWires and WireEdge), light and dark (?theme=dark): `npm run demo`, then open
// demo/wires.html. One output into three inputs, and one electrical port with three wires, of which two name it second.
// Drag from a port for a new wire, Ctrl-drag or right-drag a wire for a branch, drag a wire's end to move it, click a
// wire for its remove key and segments. ?mode=loose is React Flow's loose connection mode, ?locked takes nothing, and
// ?thick pulls wires 2 px in red, to see that a pulled one looks as the app says. ?heat has a wire at a hidden port,
// ?elements one that is of a single element of its port, ?standin adds a block with a port that only takes what
// stands in for something real, and the wire to it. ?below shows the heat ports and wires two: a block's name then
// stands beside the wire at its bottom. ?names adds a part that names its ports, as a board with a motor on it would.
import {
  applyEdgeChanges,
  applyNodeChanges,
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
// after the kit's styles, as Articula imports it: the kit's wires keep their widths and inks
import "@xyflow/react/dist/style.css";
import { CanvasWires, useCanvasWires, type WireOrigin } from "../src/canvas/CanvasWires.tsx";
import { CompactBlock } from "../src/canvas/Compact.tsx";
import type { BlockDef, Connectors, IconDef } from "../src/canvas/types.ts";
import { connectError, netWireType } from "../src/canvas/ports.ts";
import { WireEdge } from "../src/canvas/WireEdge.tsx";
import type { Point } from "../src/canvas/wireRouting.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
if (q.get("app")) document.documentElement.dataset.app = q.get("app")!;

const CONNECTORS: Connectors = {
  Pin: { kind: "acausal", handle: "square", size: 8, weight: 1.2, color: "var(--series-1)" },
  In: { kind: "input", handle: "circle", size: 8, weight: 1.2 },
  Out: { kind: "output", handle: "circle", size: 8, weight: 1.2 },
};
type Port = [id: string, cls: keyof typeof CONNECTORS, side: "left" | "right" | "top" | "bottom", when?: string];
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
  ports: ports.map(([id, cls, side, when]) => ({ id, class: cls, side, at: 50, if: when })),
});
const PARTS: Record<string, Port[]> = {
  source: [["y", "Out", "right"]],
  gain: [
    ["u", "In", "left"],
    ["y", "Out", "right"],
  ],
  // each also has a heat port its params leave hidden
  resistor: [
    ["p", "Pin", "left"],
    ["n", "Pin", "right"],
    ["heat", "Pin", "bottom", "useHeat"],
  ],
  ground: [
    ["p", "Pin", "top"],
    ["heat", "Pin", "bottom", "useHeat"],
  ],
};

/** ?standin: a block for a pin, whose "sim" input only takes a model's signal in a simulation. */
const PIN_BLOCK: BlockDef = {
  type: "pin",
  label: "pin",
  kind: "function",
  inputs: [{ id: "sim", type: "signal", stand_in: true }],
  outputs: [{ id: "y", type: "signal" }],
  params: [],
  view: { compact: true, glyph: "pin" },
};

/** ?names: a part that says its ports' names inside its plate. */
const BOARD: IconDef = {
  w: 3,
  h: 2,
  names: true,
  g: [],
  ports: [
    { id: "D9", class: "In", side: "left", at: 33 },
    { id: "load", class: "In", side: "left", at: 66 },
    { id: "A0", class: "Out", side: "right", at: 25 },
    { id: "D2", class: "Out", side: "right", at: 50 },
    { id: "speed", class: "Out", side: "right", at: 75 },
  ],
};

function Plate({ id, data, selected }: NodeProps<Node<{ part: string }>>) {
  if (data.part === "pin")
    return <CompactBlock id={id} def={PIN_BLOCK} params={{}} selected={!!selected} connectors={CONNECTORS} />;
  const def: BlockDef = {
    type: data.part,
    label: q.has("below") && id === "c" ? "capacitor3" : id,
    kind: "function",
    inputs: [],
    outputs: [],
    params: [],
    view: { compact: true, icon: data.part === "board" ? BOARD : icon(PARTS[data.part]) },
  };
  const params: Record<string, boolean> = q.has("below") ? { useHeat: true } : {};
  return <CompactBlock id={id} def={def} params={params} selected={!!selected} connectors={CONNECTORS} />;
}

const at = (id: string, part: string, x: number, y: number): Node => ({
  id,
  type: "plate",
  position: { x, y },
  data: { part },
});
const NODES: Node[] = [
  at("in", "source", 40, 120),
  at("g1", "gain", 280, 24),
  at("g2", "gain", 280, 120),
  at("g3", "gain", 280, 216),
  at("g4", "gain", 460, 168),
  at("r", "resistor", 40, 360),
  at("c", "resistor", 280, 320),
  at("l", "resistor", 280, 440),
  at("gnd", "ground", 160, 480),
  ...(q.has("standin") ? [at("model", "source", 460, 320), at("knob", "pin", 620, 320)] : []),
  ...(q.has("names") ? [at("motor", "board", 460, 24)] : []),
];

/** The connector of a port, for the fit rules and the wire's look. */
const connectorAt = (nodes: Node[], node: string, handle: string | null | undefined) => {
  const part = nodes.find((n) => n.id === node)?.data.part as string;
  const cls =
    part === "board"
      ? BOARD.ports?.find((p) => p.id === handle)?.class
      : PARTS[part]?.find((p) => p[0] === handle)?.[1];
  return cls ? CONNECTORS[cls as keyof typeof CONNECTORS] : undefined;
};
type Wire = Edge<{ bends?: Point[] }>;
const wire = (a: string, b: string): Wire => {
  const [source, sourceHandle] = a.split(".");
  const [target, targetHandle] = b.split(".");
  return { id: `${a}|${b}`, source, sourceHandle, target, targetHandle, type: "wire", data: {} };
};
const EDGES: Wire[] = [
  wire("in.y", "g1.u"),
  wire("in.y", "g2.u"),
  wire("in.y", "g3.u"),
  // the port r.n: named first once, second twice
  wire("r.n", "c.p"),
  wire("l.p", "r.n"),
  wire("gnd.p", "r.n"),
  // ?heat: a wire at a port that the params leave hidden, which stays for it
  ...(q.has("heat") ? [wire("c.heat", "l.n")] : []),
  ...(q.has("below") ? [wire("c.heat", "gnd.heat")] : []),
  ...(q.has("standin") ? [wire("model.y", "knob.sim")] : []),
];

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const [nodes, setNodes] = useState(NODES);
  const [edges, setEdges] = useState(EDGES);
  const [said, say] = useState("");
  const [moves, setMoves] = useState(0);
  const check = (c: Connection, of?: WireOrigin) => {
    Object.assign(window, { asked: [c, of] }); // for a test
    if (c.source === c.target) return "";
    const from = connectorAt(nodes, c.source, c.sourceHandle);
    const to = connectorAt(nodes, c.target, c.targetHandle);
    if (!from || !to) return "";
    const same = (e: Wire) =>
      (e.source === c.source &&
        e.sourceHandle === c.sourceHandle &&
        e.target === c.target &&
        e.targetHandle === c.targetHandle) ||
      (e.source === c.target &&
        e.sourceHandle === c.targetHandle &&
        e.target === c.source &&
        e.targetHandle === c.sourceHandle);
    const others = edges.filter((e) => e.id !== of?.moved);
    if (others.some(same)) return "already wired";
    if (to.kind !== "acausal" && others.some((e) => e.target === c.target && e.targetHandle === c.targetHandle))
      return "that input has its wire";
    return connectError({ kind: from.kind, cls: "Pin" }, { kind: to.kind, cls: "Pin" });
  };
  const made = (c: Connection) => wire(`${c.source}.${c.sourceHandle}`, `${c.target}.${c.targetHandle}`);
  const wires = useCanvasWires<Wire>({
    edges,
    wire: (e) => {
      const c = connectorAt(nodes, e.source, e.sourceHandle);
      // ?elements: this one is a wire of one element of the port r.n
      const targetName = q.has("elements") && e.id === "gnd.p|r.n" ? "R[1]" : undefined;
      return {
        kind: netWireType(c),
        color: c?.kind === "acausal" ? c.color : undefined,
        look: e.target === "knob" && e.targetHandle === "sim" ? "wire-stand-in" : undefined,
        bends: e.data?.bends,
        targetName,
      };
    },
    check,
    locked: q.has("locked"),
    make: (c, of) => {
      Object.assign(window, { made: [c, of] });
      setEdges((all) => [...all, made(c)]);
    },
    move: (edge, c) => {
      setMoves((n) => n + 1);
      setEdges((all) => all.map((e) => (e.id === edge.id ? made(c) : e)));
    },
    bend: (edge, bends) => setEdges((all) => all.map((e) => (e.id === edge.id ? { ...e, data: { bends } } : e))),
    remove: (edge) => setEdges((all) => all.filter((e) => e.id !== edge.id)),
    refused: say,
    pulled: (from) => {
      if (q.has("thick")) return { kind: "net-20", color: "rgb(255, 0, 0)" };
      const c = connectorAt(nodes, from.nodeId, from.handleId);
      return { kind: netWireType(c), color: c?.kind === "acausal" ? c.color : undefined };
    },
  });
  return (
    <CanvasWires wires={wires}>
      <div {...wires.canvas} style={{ width: "100vw", height: "100vh", background: "var(--surface-panel)" }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={{ plate: Plate }}
          edgeTypes={{ wire: WireEdge }}
          connectionMode={q.get("mode") === "loose" ? ConnectionMode.Loose : ConnectionMode.Strict}
          onNodesChange={(c: NodeChange[]) => setNodes((n) => applyNodeChanges(c, n))}
          onEdgesChange={(c: EdgeChange[]) => setEdges((e) => applyEdgeChanges(c, e as Wire[]) as Wire[])}
          {...wires.flow}
          proOptions={{ hideAttribution: true }}
        />
        <p data-said style={{ position: "absolute", left: 12, bottom: 0 }}>
          {said}
        </p>
        <output data-wires data-moves={moves} hidden>
          {JSON.stringify(edges.map((e) => e.id))}
        </output>
      </div>
    </CanvasWires>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ReactFlowProvider>
      <Demo />
    </ReactFlowProvider>
  </StrictMode>,
);
