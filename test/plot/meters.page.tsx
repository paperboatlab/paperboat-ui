// The page metersBrowser.test.ts drives: the Board's Gauge and Level at its card sizes, inside and outside their ranges,
// and before a run. ?theme=dark.
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { GaugeInstrument, LevelInstrument } from "../../src/plot/InstrumentFaces.tsx";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
document.documentElement.dataset.app = "simplicial";

const SIZES = { compact: [1, 1], normal: [2, 1], large: [2, 2], xlarge: [3, 3] } as const;
const speed = { name: "speed", from: 0, to: 12, redFrom: 10, unit: "rad/s" };
const voltage = { name: "voltage", from: -12, to: 12, unit: "V" };

const cards: Record<string, { size: keyof typeof SIZES; card: ReactNode }> = {
  gauge: { size: "large", card: <GaugeInstrument {...speed} latest={8.4} /> },
  heading: { size: "large", card: <GaugeInstrument name="heading" from={0} to={1} fullTurn latest={49} /> },
  small: { size: "compact", card: <GaugeInstrument {...speed} latest={8.4} /> },
  past: { size: "normal", card: <GaugeInstrument {...speed} latest={15} /> },
  level: { size: "normal", card: <LevelInstrument {...voltage} latest={10.3} /> },
  over: { size: "normal", card: <LevelInstrument {...voltage} latest={-15.25} /> },
  under: { size: "compact", card: <LevelInstrument name="tank" from={0} to={100} latest={-5} unit="%" /> },
  brim: { size: "compact", card: <LevelInstrument name="tank" from={0} to={100} latest={108} unit="%" /> },
  still: { size: "large", card: <GaugeInstrument {...speed} latest={3} idle /> },
  empty: { size: "normal", card: <LevelInstrument {...voltage} /> },
  huge: { size: "xlarge", card: <GaugeInstrument {...speed} latest={8.4} /> },
  tall: { size: "large", card: <LevelInstrument {...voltage} latest={10.3} /> },
};

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexWrap: "wrap", gap: 12, padding: 12, background: "var(--surface-panel)" }}>
    {Object.entries(cards).map(([id, { size, card }]) => {
      const [w, h] = SIZES[size];
      return (
        <div key={id} id={id} className={`size-${size}`} style={{ width: 182 * w - 12, height: 128 * h - 12 }}>
          {card}
        </div>
      );
    })}
  </div>,
);
