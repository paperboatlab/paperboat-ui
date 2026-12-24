// The page manyBlocks.test.ts drives: a canvas of many wired blocks, plates and cards, as an app draws a flow. Each block
// asks for its ports twice, as an app's block does (its own port layout, and the plate). window.flow opens a flow and
// changes all its blocks at once; window.seen counts the store's updates, and keeps what each frame shows.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  applyNodeChanges,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  ReactFlow,
  ReactFlowProvider,
  useStoreApi,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { BlockCard } from "../../src/canvas/BlockCard.tsx";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import { rotateIcon, type RotationDeg } from "../../src/canvas/geometry.ts";
import { usePortLayout } from "../../src/canvas/portLayout.tsx";
import type { PortSides } from "../../src/canvas/ports.ts";
import type { BlockDef, IconDef, PortDef } from "../../src/canvas/types.ts";

/** A frame as it is painted: the blocks shown, the wires drawn, and how far the worst wire's end is from its port, in px. */
type Frame = { blocks: number; wires: number; off: number };
type Look = { rotation: RotationDeg; mirror: boolean; inputs: number; card: boolean; sides?: PortSides };
type Flow = { nodes: Node<Look>[]; edges: Edge[] };

const port = (id: string) => ({ id, label: id, type: "signal" }) as unknown as PortDef;
const icon: IconDef = {
  g: [{ t: "line", p: [[0, 50] as [number, number], [100, 50] as [number, number]] }],
  ports: [
    { id: "a", class: "Pin", side: "left", at: 30 },
    { id: "b", class: "Pin", side: "left", at: 70 },
    { id: "y", class: "Pin", side: "right", at: 50 },
  ],
};

function Block({ id, data }: NodeProps<Node<Look>>) {
  const def: BlockDef = {
    type: "S",
    label: "Sum",
    kind: "function",
    inputs: ["a", "b", "c", "d", "e", "f"].slice(0, data.inputs).map(port),
    outputs: [port("y")],
    params: [],
    // with more ports than the icon has, the plain plate, which grows with them
    view: { compact: true, ...(data.inputs === 2 ? { icon: rotateIcon(icon, data) } : {}) },
  } as unknown as BlockDef;
  const ports = usePortLayout({ id, def, sides: data.sides, save: () => {}, handles: data.card });
  if (!data.card)
    return <CompactBlock id={id} def={def} params={{}} selected={false} connectors={{}} sides={data.sides} />;
  return <BlockCard kind="function" name="Sum" ports={ports} />;
}
const nodeTypes = { block: Block };

/** `count` blocks in a grid, each fed by the one before it and the one ten before it, as Simplicial's big flow test. */
function chain(count: number, cards: boolean): Flow {
  const nodes = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "block",
    position: { x: 190 * (i % 10), y: 170 * Math.floor(i / 10) },
    data: { rotation: 0 as RotationDeg, mirror: false, inputs: 2, card: cards },
  }));
  const wire = (from: number, to: number, target: string): Edge => ({
    id: `s${from}-s${to}-${target}`,
    type: "straight",
    source: `s${from}`,
    sourceHandle: "y",
    target: `s${to}`,
    targetHandle: target,
  });
  const edges = nodes.flatMap((_, i) => [
    ...(i >= 1 ? [wire(i - 1, i, "a")] : []),
    ...(i >= 10 ? [wire(i - 10, i, "b")] : []),
  ]);
  return { nodes, edges };
}

const seen = { updates: 0, frames: [] as Frame[] };

/** What is painted now: called after a frame's layout and before its paint. */
function look(): Frame {
  const view = document.querySelector(".react-flow__viewport")?.getBoundingClientRect();
  const blocks = [...document.querySelectorAll<HTMLElement>(".react-flow__node")].filter(
    (n) => n.style.visibility !== "hidden",
  );
  const wires = [...document.querySelectorAll<SVGPathElement>(".react-flow__edge-path")];
  let off = 0;
  const dot = (node: string, handle: string) => {
    const el = document.querySelector<HTMLElement>(
      `.react-flow__node[data-id="${node}"] .react-flow__handle[data-handleid="${handle}"]`,
    );
    if (!el || !view) return undefined;
    const r = el.getBoundingClientRect();
    const side = (["left", "right", "top", "bottom"] as const).find((s) =>
      el.classList.contains(`react-flow__handle-${s}`),
    );
    // React Flow ends a wire at the middle of the port's outer edge
    return {
      x: (side === "left" ? r.left : side === "right" ? r.right : r.x + r.width / 2) - view.x,
      y: (side === "top" ? r.top : side === "bottom" ? r.bottom : r.y + r.height / 2) - view.y,
    };
  };
  for (const p of wires) {
    const [from, to, target] = (p.closest<HTMLElement>(".react-flow__edge")?.dataset.id ?? "").split("-");
    const [x0, y0, x1, y1] = (p.getAttribute("d")?.match(/-?[\d.]+/g) ?? []).map(Number);
    for (const [at, x, y] of [
      [dot(from, "y"), x0, y0],
      [dot(to, target), x1, y1],
    ] as const)
      off = Math.max(off, at ? Math.hypot(at.x - x, at.y - y) : 999);
  }
  return { blocks: blocks.length, wires: wires.length, off: Math.round(off * 10) / 10 };
}

function Count() {
  const store = useStoreApi();
  useEffect(() => store.subscribe(() => void seen.updates++), [store]);
  return null;
}

function Page() {
  const [flow, setFlow] = useState<Flow>({ nodes: [], edges: [] });
  const every = (edit: (d: Look, i: number) => Partial<Look>) =>
    setFlow((f) => ({ ...f, nodes: f.nodes.map((n, i) => ({ ...n, data: { ...n.data, ...edit(n.data, i) } })) }));
  const [past, setPast] = useState<Flow | null>(null);
  Object.assign(window, {
    seen,
    flow: {
      open: (count: number, cards = false) => setFlow(chain(count, cards)),
      close: () => setFlow({ nodes: [], edges: [] }),
      keep: () => setPast(flow),
      undo: () => past && setFlow(past),
      turn: () => every((d) => ({ rotation: ((d.rotation + 90) % 360) as RotationDeg })),
      flip: () => every((d) => ({ mirror: !d.mirror })),
      grow: () => every(() => ({ inputs: 6 })),
      sides: () =>
        every(() => ({ sides: { top: ["a", "b"], left: [], right: ["y"], bottom: [] } as unknown as PortSides })),
      unfold: () => every((d) => ({ card: !d.card })),
      rename: () =>
        setFlow((f) => {
          const to = (id: string) => id.replace("s", "t");
          return {
            nodes: f.nodes.map(({ measured: _, ...n }) => ({ ...n, id: to(n.id) })),
            edges: f.edges.map((e) => {
              const [source, target] = [to(e.source), to(e.target)];
              return { ...e, id: `${source}-${target}-${e.targetHandle}`, source, target };
            }),
          };
        }),
    },
  });
  return (
    <div style={{ width: 1960, height: 1100 }}>
      <ReactFlow
        nodes={flow.nodes}
        edges={flow.edges}
        nodeTypes={nodeTypes}
        onNodesChange={(c: NodeChange<Node<Look>>[]) => setFlow((f) => ({ ...f, nodes: applyNodeChanges(c, f.nodes) }))}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
      >
        <Count />
      </ReactFlow>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <Page />
  </ReactFlowProvider>,
);

// Every frame: a box that changes size in the frame's own callback, so that its observer is told after the frame's layout,
// just before the paint. Observers are told in the order they were made: this one waits for React Flow's.
const probe = document.body.appendChild(document.createElement("div"));
probe.style.cssText = "position:fixed;left:0;top:0;height:1px;pointer-events:none";
let watching = false;
let odd = false;
const tick = () => {
  if (!watching && document.querySelector(".react-flow__node")) {
    watching = true;
    new ResizeObserver(() => seen.frames.push(look())).observe(probe);
  }
  odd = !odd;
  probe.style.width = odd ? "1px" : "2px";
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
