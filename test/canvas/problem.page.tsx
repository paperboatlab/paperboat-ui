// The page problem.test.ts looks at: a plate and a card that can't run as they are, each with its sentence, and the
// same two without one.
import { createRoot } from "react-dom/client";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { BlockCard } from "../../src/canvas/BlockCard.tsx";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import type { BlockDef } from "../../src/canvas/types.ts";

const PROBLEM = "D9 is already used by a motor with a rather long name";
const OUT: BlockDef = {
  type: "out",
  label: "Digital output",
  kind: "function",
  inputs: [{ id: "u", type: "signal" }],
  outputs: [],
  params: [],
  view: { compact: true, glyph: "D9" },
};

const Plate = ({ id, data }: { id: string; data: { problem?: string } }) => (
  <CompactBlock id={id} def={OUT} params={{}} selected={false} problem={data.problem} />
);
const Card = ({ data }: { data: { problem?: string } }) => (
  <BlockCard name="PID" kind="function" problem={data.problem} ports={{ rows: <div style={{ height: 32 }} /> }} />
);

const at = (id: string, type: string, x: number, y: number, problem?: string): Node => ({
  id,
  type,
  position: { x, y },
  data: { problem },
});
const nodes = [
  at("plate", "plate", 40, 40),
  at("bad-plate", "plate", 300, 40, PROBLEM),
  at("card", "card", 40, 200),
  at("bad-card", "card", 300, 200, PROBLEM),
];
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 640, height: 400 }}>
    <ReactFlow nodes={nodes} nodeTypes={{ plate: Plate, card: Card }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
  </div>,
);
