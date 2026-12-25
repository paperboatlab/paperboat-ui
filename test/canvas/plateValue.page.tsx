// The page plateValue.test.ts drives: a constant's plate for each type of value, short and long, its settings under
// them, and one block whose value the test changes.
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import { inForm } from "../../src/canvas/ports.ts";
import { MatrixCells } from "../../src/canvas/MatrixCells.tsx";
import { ParamRow } from "../../src/canvas/ParamRow.tsx";
import type { BlockDef, ParamDef, ParamValue } from "../../src/canvas/types.ts";

const y = [{ id: "y", type: "signal" }];
const form = (name: string, value: ParamDef) => ({
  name,
  inputs: [],
  outputs: y,
  params: [value],
  view: { compact: true, shows: "value" },
});
const CONSTANT: BlockDef = {
  type: "constant",
  label: "Constant",
  kind: "source",
  inputs: [],
  outputs: y,
  params: [{ id: "form", type: "enum", default: "number", options: ["number", "matrix", "text", "boolean"] }],
  forms: [
    form("number", { id: "value", type: "number", default: 1 }),
    form("matrix", { id: "value", type: "matrix", default: "1 0; 0 1" }),
    form("text", { id: "value", type: "text", default: "hello" }),
    form("boolean", { id: "value", type: "boolean", default: true }),
  ],
};
const identity = (n: number) =>
  Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)).join(" ")).join("; ");
const shown: [string, Record<string, ParamValue>][] = [
  ["unset", {}],
  ["five", { form: "number", value: 5 }],
  ["long", { form: "number", value: -12345.6789 }],
  ["tiny", { form: "number", value: 1.23456e-7 }],
  ["variable", { form: "number", value: { var: "kp" } }],
  ["formula", { form: "number", value: { expr: "2 * pi * f" } }],
  ["2x2", { form: "matrix" }],
  ["2x2 real", { form: "matrix", value: "0 1; -9.8 0" }],
  ["1x5", { form: "matrix", value: "1 2 3 4 5" }],
  ["3x3", { form: "matrix", value: identity(3) }],
  ["4x4", { form: "matrix", value: identity(4) }],
  ["20x30", { form: "matrix", value: Array.from({ length: 20 }, () => Array(30).fill(0).join(" ")).join("; ") }],
  ["hello", { form: "text" }],
  ["sentence", { form: "text", value: "pendulum angular velocity, filtered at 50 Hz" }],
  ["a word", { form: "text", value: "Donaudampfschifffahrt" }],
  ["wide", { form: "text", value: "WWW MMM WWWW MMMM" }],
  ["on", { form: "boolean" }],
  ["off", { form: "boolean", value: false }],
];
const Plate = ({ id, data }: { id: string; data: { i: number } }) => {
  const params = shown[data.i][1];
  return <CompactBlock id={id} def={inForm(CONSTANT, params)} params={params} selected={false} />;
};
const nodes: Node[] = shown.map(([id], i) => ({
  id,
  type: "plate",
  position: { x: 50 + (i % 6) * 170, y: 20 + Math.floor(i / 6) * 105 },
  data: { i },
}));

function Settings() {
  const [matrix, setMatrix] = useState<ParamValue>("1 0; 0 -1.5");
  const [text, setText] = useState<ParamValue>("hello");
  const def = (type: "matrix" | "text") => ({ id: "value", type, default: "" }) as ParamDef;
  return (
    <div style={{ display: "flex", alignItems: "start", gap: 40, padding: "0 50px" }}>
      <div className="block-params" id="matrix" data-value={String(matrix)}>
        <ParamRow def={def("matrix")} value={matrix} onChange={setMatrix} vars={[]} />
        <MatrixCells label="value" value={matrix} onChange={setMatrix} />
      </div>
      <div className="block-params" id="text">
        <ParamRow def={def("text")} value={text} onChange={setText} lines />
      </div>
      <div className="block-params" id="read-only">
        <ParamRow def={def("text")} value={text} onChange={setText} lines readOnly />
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 1080, height: 460 }}>
    <div style={{ height: 330 }}>
      <ReactFlow nodes={nodes} nodeTypes={{ plate: Plate }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
    </div>
    <Settings />
  </div>,
);
