// Pinout, light and dark (?theme=dark): `npm run demo`, then open demo/pinout.html. A board that does not exist, with
// names at its pins (press one to mark it) and with a connection point at each pin.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Pinout, type PinoutName } from "../src/pinout/index.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import { ROVER } from "../test/fixtures/roverBoard.ts";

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
const dot = {
  position: "absolute",
  width: 8,
  height: 8,
  translate: "-50% -50%",
  borderRadius: "var(--radius-round)",
  border: "1px solid var(--line-ink)",
  background: "var(--surface-raised)",
} as const;

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const [picked, pick] = useState<string[]>(["wheel"]);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, padding: 16, alignItems: "flex-start" }}>
      <div style={{ ...panel, width: 520 }}>
        <Pinout picture={PRINTED} label="Rover Mk2" lit names={NAMES} picked={picked} onPick={(id) => pick([id])} />
      </div>
      <div style={panel}>
        <Pinout picture={ROVER} label="Rover Mk2" point={() => <span style={dot} />} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
