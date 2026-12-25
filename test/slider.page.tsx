// The page sliderBrowser.test.ts drives: a slider, one that is read-only and one that is disabled, and what each reported.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Slider } from "../src/index.ts";
import "../src/tokens.css";
import "../src/ui.css";

const log: Record<string, number[]> = { free: [], fixed: [], off: [] };
Object.assign(window, { log });

function One({ name, ...how }: { name: string; readOnly?: boolean; disabled?: boolean }) {
  const [v, set] = useState(20);
  return (
    <div id={name} style={{ width: 200 }}>
      <Slider
        label={name}
        ends={["slower", "faster"]}
        min={0}
        max={100}
        value={v}
        says={`${Math.round(v)} of 100`}
        onChange={(x) => {
          log[name].push(x);
          set(x);
        }}
        {...how}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <div style={{ padding: 20, display: "grid", gap: 20 }}>
    <One name="free" />
    <One name="fixed" readOnly />
    <One name="off" disabled />
  </div>,
);
