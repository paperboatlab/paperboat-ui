// The page selectKeys.test.ts drives: two blocks on a real React Flow canvas with the kit's canvas hotkeys, the
// upper one's enum param a kit Select (ParamRow) of 40 choices, opt35 chosen. What the canvas did is on `window.log`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { applyNodeChanges, ReactFlow, type Node, type NodeChange } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { ParamRow } from "../../src/canvas/ParamRow.tsx";
import { Select } from "../../src/controls/Select.tsx";
import { useCanvasHotkeys } from "../../src/canvas/canvasHotkeys.ts";

const log = ((window as unknown as { log: { deleted: number; rotated: number; picked: string } }).log = {
  deleted: 0,
  rotated: 0,
  picked: "opt35",
});
const OPTIONS = Array.from({ length: 40 }, (_, i) => `opt${String(i).padStart(2, "0")}`);

/** ?notes: one choice says who has it, one why it can't be picked. */
const NOTES: Record<string, { meta?: string; disabled?: boolean; why?: string }> = {
  opt34: { meta: "on Motor" },
  opt36: { disabled: true, why: "the serial line" },
};
const choice = new URLSearchParams(location.search).has("notes") ? (o: string) => NOTES[o] ?? {} : undefined;

function Block() {
  const [value, setValue] = useState("opt35");
  return (
    <div
      className="block-card"
      style={{ padding: 8, width: 200, background: "var(--surface-raised)", border: "1px solid var(--line)" }}
    >
      <div className="grip" style={{ height: 16 }}>
        block
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 4 }}>
        <ParamRow
          def={{ id: "mode", type: "enum", default: "opt00", options: OPTIONS }}
          value={value}
          choice={choice}
          onChange={(v) => {
            setValue(String(v));
            log.picked = String(v);
          }}
        />
      </div>
    </div>
  );
}
function Other() {
  return (
    <div style={{ width: 200, height: 300, background: "var(--surface-panel)", border: "1px solid var(--line)" }}>
      the block below
    </div>
  );
}

function Page() {
  const zoom = Number(new URLSearchParams(location.search).get("zoom") ?? 1);
  const [nodes, setNodes] = useState<Node[]>([
    { id: "a", type: "block", position: { x: 40, y: 40 }, data: {} },
    { id: "b", type: "other", position: { x: 40, y: 110 }, data: {} },
  ]);
  (window as unknown as { nodes: Node[] }).nodes = nodes;
  useCanvasHotkeys({ hasSelection: true, onDelete: () => log.deleted++, onRotateCW: () => log.rotated++ });
  return (
    <div style={{ width: 900, height: 600 }}>
      <ReactFlow
        nodes={nodes}
        nodeTypes={{ block: Block, other: Other }}
        onNodesChange={(c: NodeChange[]) => setNodes((ns) => applyNodeChanges(c, ns))}
        defaultViewport={{ x: 0, y: 0, zoom }}
        minZoom={0.2}
        maxZoom={4}
        deleteKeyCode={null}
      />
    </div>
  );
}
/** ?plain&y=<px>&scale=<s>: the same Select off the canvas, `y` px down a page at interface scale `s` (useScale's zoom). */
function Plain() {
  const q = new URLSearchParams(location.search);
  document.documentElement.style.zoom = q.get("scale") ?? "";
  const [value, setValue] = useState("opt35");
  return (
    <div style={{ position: "absolute", top: Number(q.get("y") ?? 100), left: 120, width: 160 }}>
      <Select label="mode" value={value} onChange={setValue} options={OPTIONS.map((o) => ({ value: o, label: o }))} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).has("plain") ? <Plain /> : <Page />,
);
