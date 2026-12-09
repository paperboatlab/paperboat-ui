// FlowPreview, light and dark (?theme=dark): `npm run demo`, then open demo/flow.html. A flow drawn read-only, without
// React Flow: the whole flow, one part of it with stubs to the rest, the whole flow as one SVG, and a subsystem from
// outside.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { FlowPreview, flowPreviewSvg, SubsystemPlate } from "../src/canvas/index.ts";
import type { FlowFileGraph } from "../src/flowfile.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";

const q = new URLSearchParams(location.search);
// a recipe as a Step flow: a frame of pours, a subsystem of two blocks, a story; a monitor beside it
const MIX: FlowFileGraph = {
  flow: "step",
  nodes: [
    { id: "start-1", type: "start", pos: [0, 0] },
    { id: "pour-1", type: "dispense", pos: [200, 0] },
    { id: "pour-2", type: "dispense", pos: [400, 0] },
    { id: "shake", type: "shake_chill", pos: [600, 0] },
    { id: "ice", type: "constant", pos: [600, 120] },
    { id: "serve", type: "serve", pos: [800, 0] },
    { id: "cup", type: "cup_sensor", pos: [0, 200] },
    { id: "show", type: "display", pos: [200, 200] },
  ],
  edges: [
    { from: ["start-1", "next"], to: ["pour-1", "in"] },
    { from: ["pour-1", "next"], to: ["pour-2", "in"] },
    { from: ["pour-2", "next"], to: ["shake", "in"] },
    { from: ["ice", "y"], to: ["shake", "ice"] },
    { from: ["shake", "next"], to: ["serve", "in"] },
    { from: ["cup", "fill_ml"], to: ["show", "in"] },
  ],
  groups: [
    { id: "pour", kind: "visual", label: "Pour Base", nodes: ["pour-1", "pour-2"] },
    { id: "mix", kind: "subsystem", label: "Shake & Chill", nodes: ["shake", "ice"] },
    { id: "s1", kind: "story", label: "Serve", nodes: ["serve"] },
  ],
};
const card = {
  width: 660,
  background: "var(--surface-panel)",
  border: "1px solid var(--line)",
  borderRadius: "var(--radius-lg)",
  paddingTop: 8,
};
const head = { margin: "0 12px 8px", font: "var(--size-2xs) var(--font-mono)", color: "var(--text-muted)" };

function Flow() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 16,
        padding: 16,
        minHeight: "100vh",
        boxSizing: "border-box",
        alignItems: "flex-start",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "13px var(--font-sans)",
      }}
    >
      <div style={card}>
        <div style={head}>the whole flow</div>
        <FlowPreview graph={MIX} />
      </div>
      <div style={card}>
        <div style={head}>a part: Shake &amp; Chill, dashed stubs to the rest</div>
        <FlowPreview graph={MIX} scope={MIX.groups![1]} />
      </div>
      <div style={card}>
        <div style={head}>the whole flow as one SVG (flowPreviewSvg: a page made without the browser)</div>
        <div
          style={{ padding: "0 8px 8px" }}
          dangerouslySetInnerHTML={{ __html: flowPreviewSvg(MIX, { label: "mix" }) }}
        />
      </div>
      <div style={card}>
        <div style={head}>a subsystem from outside</div>
        <SubsystemPlate label="PID" kind="subsystem" ins={["error"]} outs={["Out 1"]} />
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Flow />
  </StrictMode>,
);
