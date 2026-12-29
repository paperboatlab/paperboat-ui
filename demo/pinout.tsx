// Pinout, light and dark (?theme=dark): `npm run demo`, then open demo/pinout.html. A board that does not exist, with
// names at its pins (press one to mark it) and as a part of a diagram, a port at each pin and wires from two of them.
import { ReactFlow } from "@xyflow/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
import "@xyflow/react/dist/style.css";
import { Pinout, type PinoutName } from "../src/pinout/index.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import { ROVER } from "../test/fixtures/roverBoard.ts";
import { PART_EDGES, PART_NODES, PART_TYPES } from "../test/fixtures/roverPart.tsx";

const q = new URLSearchParams(location.search);
const NAMES: PinoutName[] = [
  { pin: "D2", id: "left", name: "Left motor" },
  { pin: "D9", id: "right", name: "Right motor" },
  { pin: "D7", id: "wheel", name: "Wheel encoder" },
  { pin: "D8", id: "wheel", name: "Wheel encoder" },
  { pin: "D12", id: "light", name: "Warning light" },
  { pin: "IN1", id: "distance", name: "Distance sensor" },
  { pin: "IN2", id: "battery", name: "Battery" },
  { pin: "5V", id: "arm", name: "Arm servo" },
];
/** What the Rover's D-pins with PWM print, as an app may say it. */
const PRINTED = {
  ...ROVER,
  pins: ROVER.pins.map((p) => (p.pin === "D2" || p.pin === "D9" ? { ...p, text: `~${p.pin}` } : p)),
};
const panel = { background: "var(--surface-panel)", borderRadius: "var(--radius-lg)", padding: 16 };

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const [picked, pick] = useState<string[]>(["wheel"]);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: 16, alignItems: "flex-start" }}>
      <div style={{ ...panel, width: 520 }}>
        <Pinout picture={PRINTED} label="Rover Mk2" lit names={NAMES} picked={picked} onPick={(id) => pick([id])} />
      </div>
      <div style={{ ...panel, width: 620, height: 400, padding: 0 }}>
        <ReactFlow
          defaultNodes={PART_NODES}
          defaultEdges={PART_EDGES}
          nodeTypes={PART_TYPES}
          proOptions={{ hideAttribution: true }}
        />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
