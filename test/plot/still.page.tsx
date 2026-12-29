// The page stillBrowser.test.ts drives: ResultsPlot over a run that is over, held as columns, as a pinned card's copy.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { LiveResults } from "../../src/results/resultsLive.ts";

const run = LiveResults.over({
  t: Array.from({ length: 101 }, (_, i) => i / 2),
  columns: [{ id: "x(1)", name: "x[1]", unit: "m", values: Array.from({ length: 101 }, (_, i) => Math.sin(i / 10)) }],
});
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 700, height: 400, display: "flex" }}>
    <ResultsPlot results={[run]} shown={{ mode: "time", signals: ["x(1)"] }} />
  </div>,
);
