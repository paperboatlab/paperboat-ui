// The page cardInView.test.ts drives: a plate at each corner of the canvas and one in the middle, each with a card, and
// in the corners below what an app fixes there: its tools on the left, the small map on the right.
import { createRoot } from "react-dom/client";
import { MiniMap, Panel, ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { BlockCard } from "../../src/canvas/BlockCard.tsx";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import { ParamRow } from "../../src/canvas/ParamRow.tsx";
import type { BlockDef } from "../../src/canvas/types.ts";

const def: BlockDef = {
  type: "zoh",
  label: "Zero-order hold",
  kind: "function",
  inputs: [{ id: "u", type: "signal" }],
  outputs: [{ id: "y", type: "signal" }],
  params: ["sample_time", "sample_offset"].map((id) => ({ id, type: "number", default: 0, unit: "s" })),
  view: { compact: true, glyph: "ZOH" },
};
const Face = ({ id }: { id: string }) => (
  <CompactBlock
    id={id}
    def={def}
    params={{}}
    selected
    card={
      <BlockCard
        name={def.label}
        kind="function"
        ports={{ rows: <div style={{ height: 54 }} /> }}
        params={def.params.map((p) => <ParamRow key={p.id} def={p} value={undefined} onChange={() => {}} />)}
      />
    }
  />
);
const at = {
  middle: [300, 200],
  "top left": [10, 5],
  "bottom right": [620, 400],
  "off the left": [-20, 200],
  "over the map": [560, 240],
  "left of the map": [430, 420],
  "over the tools": [60, 380],
};
const nodes: Node[] = Object.entries(at).map(([id, [x, y]]) => ({ id, type: "plate", position: { x, y }, data: {} }));
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 700, height: 480, margin: 40 }}>
    <ReactFlow nodes={nodes} nodeTypes={{ plate: Face }} defaultViewport={{ x: 0, y: 0, zoom: 1 }}>
      <MiniMap style={{ width: 160, height: 100 }} />
      <Panel position="bottom-left" style={{ width: 108, height: 24 }}>
        tools
      </Panel>
    </ReactFlow>
  </div>,
);
