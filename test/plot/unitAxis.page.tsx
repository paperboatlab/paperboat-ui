// The page unitAxisBrowser.test.ts drives: a speed controller's set point, a number without a unit, beside the speed it
// settles at in rad/s, in a Scope (#scope) and in a results plot (#plot). window.current(on) wires a current in A into
// the Scope; window.unitViews holds what the results plot's Save view gave.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scope } from "../../src/plot/scope/index.ts";
import type { ScopeChannel } from "../../src/plot/scope/types.ts";
import { LiveResults } from "../../src/results/resultsLive.ts";

declare global {
  interface Window {
    current: (on: boolean) => void;
    unitViews: TomlTable[];
  }
}
window.unitViews = [];

const t = Array.from({ length: 401 }, (_, i) => i / 100);
const set = t.map(() => 10);
const speed = t.map((s) => 10 * (1 - Math.exp(-s / 0.5)));
const current = t.map((s) => 0.4 + 1.6 * Math.exp(-s / 0.5));
const channels: ScopeChannel[] = [
  { id: "set", label: "Set point", buf: { times: t, values: set } },
  { id: "w", label: "Speed", unit: "rad/s", buf: { times: t, values: speed } },
];
const amps: ScopeChannel = { id: "i", label: "Current", unit: "A", buf: { times: t, values: current } };

const run = LiveResults.over({
  title: "Speed control",
  t,
  columns: [
    { id: "set", name: "Set point", values: set },
    { id: "w", name: "Speed", unit: "rad/s", values: speed },
    { id: "i", name: "Current", unit: "A", values: current },
  ],
});

function Page() {
  const [wired, setWired] = useState(false);
  window.current = setWired;
  return (
    <div style={{ display: "grid", gap: 16, padding: 12, width: 720 }}>
      <div id="scope" style={{ display: "grid", height: 260 }}>
        <Scope name="speed" channels={wired ? [...channels, amps] : channels} version={1} live={false} settings={{}} />
      </div>
      <div id="plot" style={{ display: "grid", height: 280 }}>
        <ResultsPlot
          results={[run]}
          view={{ signals: ["set", "w", "i"], hidden: ["i"] }}
          onSaveView={(v) => window.unitViews.push(v)}
        />
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
