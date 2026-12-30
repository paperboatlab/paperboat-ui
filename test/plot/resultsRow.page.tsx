// The page resultsRowBrowser.test.ts drives: one results plot's row at every width, with its signals' unit carets,
// Add signal and Compare. sweep() gives it 2 to 26 signals in turn and every width.
import { remeasure, rowFault } from "./rowSweep.ts";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { LiveResults } from "../../src/results/resultsLive.ts";

declare global {
  interface Window {
    resultsSweep: (counts: number[], from: number, to: number, step: number, chip?: boolean) => Promise<string[]>;
  }
}

const box = document.getElementById("root")!;
box.style.cssText = "display:grid;height:320px;width:900px";
const errors: string[] = [];
const root = createRoot(box, { onUncaughtError: (e) => errors.push(String(e).slice(0, 90)) });

function draw(n: number) {
  const columns = Array.from({ length: n }, (_, k) => ({
    id: `s${k}`,
    name: `signal ${k + 1}`,
    unit: "rad/s",
    values: [0, k, 2 * k],
  }));
  const run = LiveResults.over({ title: "run", t: [0, 1, 2], columns });
  flushSync(() =>
    root.render(
      <ResultsPlot key={n} results={[run]} view={{ signals: columns.map((c) => c.id) }} onCompare={() => {}} />,
    ),
  );
}

/** The signals' traces are read after the first draw. */
const drawn = async (n: number) => {
  for (let i = 0; i < 100 && box.querySelectorAll(".pb-plot-signals > .pb-plot-signal").length !== n; i++)
    await new Promise((r) => setTimeout(r, 10));
};

// with `chip`, an Edited chip stands in the row too, as a file the service holds has one after Compare
window.resultsSweep = async (counts, from, to, step, chip) => {
  const found: string[] = [];
  for (const n of counts) {
    draw(n);
    await drawn(n);
    if (chip) {
      const edited = document.createElement("button");
      edited.className = "pb-edited";
      edited.textContent = "Edited";
      box.querySelector(".pb-plothead")?.append(edited);
    }
    for (let width = from + (n % step); width <= to; width += step) {
      box.style.width = `${width}px`;
      remeasure();
      const head = box.querySelector(".pb-plothead")!;
      const over = head.scrollWidth > head.clientWidth + 4 ? "the row runs out of the plot" : "";
      const fault = errors.shift() ?? (rowFault(box, n) || over);
      if (fault) found.push(`${n} signals at ${width}: ${fault}`);
      if (found.length > 4) return found;
    }
  }
  return found;
};
