// The page paramEscape.test.ts drives: a compact block whose card floats, with a number and a matrix param that take
// variables, and a text that waits. What the card set is on `window.sets`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { BlockCard } from "../../src/canvas/BlockCard.tsx";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import { ParamRow } from "../../src/canvas/ParamRow.tsx";
import type { BlockDef, ParamValue } from "../../src/canvas/types.ts";

const page = window as unknown as { sets: [string, ParamValue][] };
page.sets = [];

const def: BlockDef = {
  type: "gain",
  label: "Gain",
  kind: "function",
  inputs: [{ id: "u", type: "signal" }],
  outputs: [{ id: "y", type: "signal" }],
  params: [
    { id: "k", type: "number", default: 1 },
    { id: "m", type: "matrix", default: "1 0; 0 1" },
    { id: "s", type: "text", default: "+-" },
  ],
  view: { compact: true, glyph: "K" },
};
const vars = [{ name: "kp", type: "number", value: "4", of: "number" as const }];

function Face({ id }: { id: string }) {
  const [params, setParams] = useState<Record<string, ParamValue>>({});
  return (
    <CompactBlock
      id={id}
      def={def}
      params={params}
      selected
      card={
        <BlockCard
          name={def.label}
          kind="function"
          ports={{ rows: <div style={{ height: 54 }} /> }}
          params={def.params.map((p) => (
            <ParamRow
              key={p.id}
              def={p}
              value={params[p.id]}
              vars={vars}
              waits={p.type === "text"}
              onChange={(v) => {
                page.sets.push([p.id, v]);
                setParams((o) => ({ ...o, [p.id]: v }));
              }}
            />
          ))}
        />
      }
    />
  );
}
const nodes: Node[] = [{ id: "g", type: "plate", position: { x: 200, y: 120 }, data: {} }];
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 800, height: 560 }}>
    <ReactFlow nodes={nodes} nodeTypes={{ plate: Face }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
  </div>,
);
