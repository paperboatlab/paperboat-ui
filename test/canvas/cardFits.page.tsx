// The page cardFits.test.ts drives: cards whose signs, port names and lists are long, as Simplicial's blocks have them.
import { createRoot } from "react-dom/client";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { BlockCard } from "../../src/canvas/BlockCard.tsx";
import { CardSign } from "../../src/canvas/Compact.tsx";
import { ParamRow } from "../../src/canvas/ParamRow.tsx";
import { usePortLayout } from "../../src/canvas/portLayout.tsx";
import type { IconDef, ParamDef } from "../../src/canvas/types.ts";

const ports = (names: string) =>
  names
    .split(" ")
    .filter(Boolean)
    .map((id) => ({ id, type: "signal" }));
const typed = (id: string, value: string, type: "matrix" | "text" = "text"): ParamDef => ({ id, type, default: value });
const list = (id: string, ...options: string[]): ParamDef => ({ id, type: "enum", default: options[0], options });
type Card = {
  sign?: string | IconDef;
  in: string;
  out: string;
  params?: ParamDef[];
  bound?: Record<string, string>;
};
const cards: Record<string, Card> = {
  FFT: { sign: "FFT", in: "u", out: "magnitude peak_hz", params: [list("window", "none", "hann")] },
  Split: { sign: "a,b", in: "text delimiter", out: "parts count" },
  Delay: { sign: "z⁻¹", in: "in", out: "y" },
  "Text Test": { sign: "T?", in: "text", out: "y", params: [list("operation", "contains", "starts with", "is empty")] },
  "Signal switch": {
    in: "u1 u2 u3",
    out: "y",
    params: [list("criterion", "u2 >= threshold", "u2 > threshold"), { id: "threshold", type: "number", default: 0 }],
  },
  // LQR's settings, one of them of each kind that is typed as text
  LQR: {
    in: "",
    out: "K P",
    params: [
      typed("A", "0 1; 0 -0.5"),
      typed("Q", "10 0; 0 1", "matrix"),
      typed("R", "0.1"),
      { id: "integral_action", type: "boolean", default: false },
      { id: "sample_time", type: "number", default: 1, unit: "s" },
      typed("long", "100 0 0 0; 0 100 0 0; 0 0 1 0; 0 0 0 1"),
    ],
  },
  // settings that a variable gives: what each comes to
  Bound: {
    in: "x",
    out: "u",
    params: [typed("A", "0", "matrix"), typed("R", "1", "matrix"), typed("name", "")],
    bound: {
      A: "[1.0 0.009995001502802641 0.0 0.0; 0.0 0.999 0.0 0.0; 0.0 0.0 1.0 0.01; 0.0 0.0 0.2 1.001]",
      R: "0.1",
      name: "1 2",
    },
  },
  // a drawing is as faint as a sign of letters
  "Signal → Step": {
    sign: {
      g: [
        { t: "ellipse", x: 10, y: 40, w: 20, h: 25 },
        { t: "rect", x: 70, y: 40, w: 20, h: 25, fill: "ink" },
      ],
    },
    in: "signal",
    out: "next",
  },
  "A long list": { in: "u", out: "y", params: [list("choice", "a choice whose name goes on and on and on")] },
};
function Face({ data }: { data: { name: string } }) {
  const card = cards[data.name];
  const view = typeof card.sign === "string" ? { glyph: card.sign } : { icon: card.sign };
  const layout = usePortLayout({
    id: data.name,
    def: { inputs: ports(card.in), outputs: ports(card.out) },
    sides: undefined,
    save: () => {},
  });
  return (
    <BlockCard
      name={data.name}
      kind="function"
      glyph={
        card.sign && (
          <CardSign
            def={{ type: data.name, label: data.name, kind: "function", inputs: [], outputs: [], params: [], view }}
            params={{}}
          />
        )
      }
      ports={layout}
      params={card.params?.map((def) => (
        <ParamRow
          key={def.id}
          def={def}
          value={card.bound && { var: `the_${def.id}` }}
          computed={card.bound?.[def.id]}
          vars={[]}
          onChange={() => {}}
        />
      ))}
    />
  );
}
const nodes: Node[] = Object.keys(cards).map((name, i) => ({
  id: name,
  type: "card",
  position: { x: 30 + (i % 3) * 260, y: 20 + Math.floor(i / 3) * 170 },
  data: { name },
}));
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 830, height: 540 }}>
    <ReactFlow nodes={nodes} nodeTypes={{ card: Face }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
  </div>,
);
