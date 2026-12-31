// The page plateFits.test.ts drives: plates with long signs, words, port names and values, side by side.
import { createRoot } from "react-dom/client";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/canvas/canvas.css";
import { CompactBlock } from "../../src/canvas/Compact.tsx";
import type { BlockDef, ParamValue } from "../../src/canvas/types.ts";

const ports = (...ids: string[]) => ids.map((id) => ({ id, type: "signal" as const }));
const block = (type: string, view: BlockDef["view"], inputs = ports("u"), outputs = ports("y")): BlockDef => ({
  type,
  label: type,
  kind: "function",
  inputs,
  outputs,
  params: [],
  view: { compact: true, ...view },
});
const KEYCAP: BlockDef["view"] = {
  icon: {
    w: 1,
    h: 1,
    g: [
      { t: "rect", x: 5, y: 25, w: 90, h: 50, corner: "sm" },
      { t: "text", x: 50, y: 45, s: "{key:key}", size: 12, font: "mono" },
    ],
  },
};
const FRACTION: BlockDef["view"] = {
  icon: {
    w: 2,
    h: 1,
    g: [
      { t: "text", x: 50, y: 30, s: "{num:poly}", size: 13, font: "mono" },
      {
        t: "line",
        p: [
          [10, 50],
          [90, 50],
        ],
      },
      { t: "text", x: 50, y: 70, s: "{den:poly}", size: 13, font: "mono" },
    ],
  },
};
const RAMP: BlockDef["view"] = {
  icon: {
    w: 1,
    h: 1,
    g: [
      {
        t: "line",
        p: [
          [5, 70],
          [95, 25],
        ],
      },
    ],
  },
};

// A part whose ports are told apart by name, with a line between its two groups: a board's pins above its own ports.
const port = (id: string, side: "left" | "right", at: number) => ({
  id,
  class: side === "left" ? "In" : "Out",
  side,
  at,
});
const PART = (w: number): BlockDef["view"] => ({
  icon: {
    w,
    h: 2,
    names: true,
    g: [
      {
        t: "line",
        p: [
          [0, 50],
          [100, 50],
        ],
      },
      { t: "ellipse", x: 40, y: 15, w: 20, h: 20 },
    ],
    ports: [
      port("D9", "left", 15),
      port("D10", "left", 35),
      port("angle", "left", 65),
      port("load", "left", 85),
      port("A0", "right", 15),
      port("A1", "right", 35),
      port("current", "right", 65),
      port("speed", "right", 85),
    ],
  },
});
const CONNECTORS = {
  In: { kind: "input" as const, handle: "circle" as const, size: 8 as const, weight: 1.2 as const },
  Out: { kind: "output" as const, handle: "circle" as const, size: 8 as const, weight: 1.2 as const },
};

const shown: [BlockDef, Record<string, ParamValue>][] = [
  [block("Now", { glyph: "now" }), {}],
  [block("Series", { glyph: "1 2 3" }), {}],
  [block("Deadband", { glyph: "deadband" }), {}],
  [block("Longest", { glyph: "a sign of many words" }), {}],
  [block("Key", KEYCAP, []), { key: "ArrowLeft" }],
  [block("Key W", KEYCAP, []), { key: "KeyW" }],
  [block("Key long", KEYCAP, []), { key: "MediaTrackNext" }],
  [block("Transfer function", FRACTION), { num: "5", den: "1 2 3 4 5" }],
  [block("Transfer long", FRACTION), { num: "1.25 3.5", den: "1.234 2.345 3.456 4.567 5.678" }],
  [block("Map", RAMP, ports("u", "in_min", "in_max", "out_min", "out_max")), {}],
  [block("Coordinates", RAMP, ports("a", "b", "c", "d"), ports("position", "velocity", "a_very_long_name", "z")), {}],
  [block("Sum", { glyph: "+" }, ports("a", "b", "c", "d")), { signs: "+-+-" }],
  [block("Replace", { glyph: "a→b", value: "{find}→{replace}" }), { find: "a long text to find", replace: "another" }],
  [block("Replace none", { glyph: "a→b", value: "{find}→{replace}" }), { find: "", replace: "" }],
  [block("Part", PART(3), [], []), {}],
  [block("Narrow part", PART(1), [], []), {}],
];
shown[11][0].ports_from = "signs";

const Plate = ({ id, data }: { id: string; data: { i: number } }) => (
  <CompactBlock id={id} def={shown[data.i][0]} params={shown[data.i][1]} selected={false} connectors={CONNECTORS} />
);
const nodes: Node[] = shown.map(([def], i) => ({
  id: def.type,
  type: "plate",
  position: { x: 40 + (i % 5) * 200, y: 30 + Math.floor(i / 5) * 140 },
  data: { i },
}));
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 1080, height: 640 }}>
    <ReactFlow nodes={nodes} nodeTypes={{ plate: Plate }} defaultViewport={{ x: 0, y: 0, zoom: 1 }} />
  </div>,
);
