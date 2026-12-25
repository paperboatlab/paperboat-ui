// The page blockMark.test.ts drives: two constants on a canvas, the first's value changed by the test, and what a
// screenshot's mark would use to find them.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { resolveInPage, suggestInPage } from "../../src/annotate/anchor.ts";
import { partName } from "../../src/annotate/screenshotModel.ts";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import type { BlockDef } from "../../src/canvas/types.ts";

const CONSTANT: BlockDef = {
  type: "constant",
  label: "Constant",
  kind: "source",
  inputs: [],
  outputs: [{ id: "y", type: "signal" }],
  params: [{ id: "value", type: "number", default: 1 }],
  view: { compact: true, shows: "value" },
};
let change: (value: number) => void;
const Plate = ({ id }: { id: string }) => {
  const [value, setValue] = useState(5);
  if (id === "first") change = setValue;
  return <CompactBlock id={id} def={CONSTANT} params={{ value }} selected={false} />;
};
const nodes: Node[] = ["first", "second"].map((id, i) => ({
  id,
  type: "plate",
  position: { x: 60 + i * 200, y: 60 },
  data: {},
}));
Object.assign(window, { resolveInPage, suggestInPage, partName, change: (v: number) => change(v) });
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 600, height: 300 }}>
    <ReactFlow nodes={nodes} nodeTypes={{ plate: Plate }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
  </div>,
);
