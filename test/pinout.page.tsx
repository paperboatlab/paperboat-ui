// The page pinoutBrowser.test.ts drives: the made-up board with names at its pins, and with a point at each pin. The
// names' board is as wide as a panel, the points' is its own size.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Pinout, type PinoutName } from "../src/pinout/index.ts";
import { ROVER } from "./fixtures/roverBoard.ts";

if (location.search === "?dark") document.documentElement.dataset.theme = "dark";

const LONG = "The arm's lower joint, left side";
const NAMES: PinoutName[] = [
  ...["D2", "D3", "D4", "D5", "D6"].map((pin) => ({ pin, id: pin, name: `Wheel ${pin}` })),
  { pin: "D7", id: "both", name: "Encoder" },
  { pin: "D8", id: "both", name: "Encoder" },
  { pin: "D9", id: "arm", name: LONG },
  { pin: "IN1", id: "distance", name: "Distance sensor" },
];
const seen = window as unknown as { pressed: string[] };
seen.pressed = [];

function Page() {
  const [picked, pick] = useState<string[]>([]);
  return (
    <>
      <div id="names" style={{ width: 520, background: "var(--surface-panel)" }}>
        <Pinout
          picture={ROVER}
          label="Rover Mk2"
          lit
          names={NAMES}
          picked={picked}
          onPick={(id) => {
            seen.pressed.push(id);
            pick([id]);
          }}
        />
      </div>
      <div id="points" style={{ width: "fit-content", margin: 16, background: "var(--surface-panel)" }}>
        <Pinout
          picture={ROVER}
          label="Rover Mk2"
          point={(pin, side, nth) => <i data-point={`${pin} ${side} ${nth}`} />}
        />
      </div>
      <div id="quiet" style={{ width: 300 }}>
        <Pinout picture={ROVER} label="Rover Mk2" names={NAMES.slice(0, 1)} />
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
