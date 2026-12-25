// The page turnedPorts.test.ts drives: two plates on a real React Flow canvas, wired a.n to b.p and b.n to a.p, as an
// app draws a part from its catalog. window.place(rotation, mirror, handle) turns and flips plate a (rotateIcon) and
// gives the ports of both a shape; the plate stays the same size, so React Flow sees no resize. As Articula does, the
// page hands React Flow each node with the size it measured (`measured`), so a changed node isn't hidden and measured
// again.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { applyNodeChanges, ReactFlow, type Edge, type Node, type NodeChange, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import { rotateIcon, type RotationDeg } from "../../src/canvas/geometry.ts";
import type { ConnectorDef, Connectors, IconDef } from "../../src/canvas/types.ts";

type Handle = ConnectorDef["handle"];
// the ports in an ink of their own, so that the test can tell their pixels from the wires' and the plate's
const connectors = (handle: Handle): Connectors => ({
  Pin: { kind: "acausal", handle, size: 8, weight: 1.2, color: "rgb(200, 0, 0)" },
});
const icon: IconDef = {
  g: [
    {
      t: "line",
      p: [
        [0, 50],
        [100, 50],
      ],
    },
  ],
  ports: [
    { id: "p", class: "Pin", side: "left", at: 50 },
    { id: "n", class: "Pin", side: "right", at: 50 },
  ],
};
type Data = { icon: IconDef; handle: Handle };
function Plate({ id, data }: NodeProps<Node<Data>>) {
  return (
    <CompactBlock
      id={id}
      def={{
        type: "C",
        label: id,
        kind: "function",
        inputs: [],
        outputs: [],
        params: [],
        view: { compact: true, icon: data.icon },
      }}
      params={{}}
      selected={false}
      connectors={connectors(data.handle)}
    />
  );
}
const edges: Edge[] = [
  { id: "a.n|b.p", source: "a", sourceHandle: "n", target: "b", targetHandle: "p" },
  { id: "b.n|a.p", source: "b", sourceHandle: "n", target: "a", targetHandle: "p" },
];

function Page() {
  const [{ turned, handle }, setLook] = useState({ turned: icon, handle: "square" as Handle });
  (window as unknown as { place: (r: RotationDeg, m: boolean, h: Handle) => void }).place = (
    rotation,
    mirror,
    handle,
  ) => setLook({ turned: rotateIcon(icon, { rotation, mirror }), handle });
  const [nodes, setNodes] = useState<Node<Data>[]>([]);
  useEffect(
    () =>
      setNodes((prev) =>
        (
          [
            ["a", 300, 300, turned],
            ["b", 80, 80, icon],
          ] as const
        ).map(([id, x, y, look]) => ({
          id,
          type: "plate",
          position: { x, y },
          measured: prev.find((n) => n.id === id)?.measured,
          data: { icon: look, handle },
        })),
      ),
    [turned, handle],
  );
  return (
    <div style={{ width: 900, height: 600 }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={{ plate: Plate }}
        onNodesChange={(c: NodeChange<Node<Data>>[]) => setNodes((n) => applyNodeChanges(c, n))}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
