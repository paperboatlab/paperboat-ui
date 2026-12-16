// The page resultsBigBrowser.test.ts drives: ResultsPlot over 50 million points (five signals of ten million samples
// on one time base, 1000 s at 10 kHz), given as a reader would give them (`readTable`'s typed arrays) without writing
// a 600 MB file first; and under it the reference, the same five signals over the same 1000 s with a tenth of the
// samples, which shows what a draw costs on the machine that runs this. window.big.draws.big and .reference record each
// plot's draw lengths (its data-draw-ms) while the test zooms and pans, and window.big.frames each animation frame's.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import type { Results, ResultsSignal } from "../../src/results/resultsRead.ts";

const N = 10_000_000;
const IDS = ["a", "b", "c", "d", "e"];
const big = {
  frames: [] as number[],
  draws: { big: [] as number[], reference: [] as number[] },
  recording: false,
  built: 0,
  errors: [] as string[],
};
(window as unknown as { big: typeof big }).big = big;
window.addEventListener("error", (e) => big.errors.push(String(e.message)));

/** Five signals of `n` samples each over 1000 s, as a results file read. */
function file(n: number, title: string): Results {
  const t = new Float64Array(n);
  for (let i = 0; i < n; i++) t[i] = i * (1000 / n);
  // the same waves at any n: sample i stands for the one `step` of the fifty million file's would
  const step = N / n;
  const columns = Object.fromEntries(
    IDS.map((id, k) => {
      const v = new Float64Array(n);
      let s = k + 1;
      for (let i = 0; i < n; i++) {
        s = (s * 1103515245 + 12345) % 2147483648;
        v[i] = Math.sin(i * step * 1e-5 * (k + 1)) * (k + 1) + (s / 2147483648 - 0.5) * 0.2;
      }
      return [id, { type: "f64", values: v }];
    }),
  );
  const signals = IDS.map(
    (id): ResultsSignal => ({
      id,
      table: "main",
      name: `Signal ${id}`,
      unit: "V",
      type: "f64",
      interpolation: "linear",
      columns: [id],
      entry: {},
    }),
  );
  const table = { id: "main", part: "tables/main.csv", kind: "fixed", unit: "s", rows: n, signals, entry: {} };
  return {
    signals,
    tables: [table],
    views: [{ name: "All", signals: IDS }],
    manifest: { title },
    pbr: { part: () => undefined },
    signal: (id: string) => signals.find((s) => s.id === id),
    table: (id: string) => (id === "main" ? table : undefined),
    readTable: async () => ({ t: { type: "f64", values: t }, ...columns }),
    events: async () => [],
  } as unknown as Results;
}
const results = file(N, "Fifty million points");
const reference = file(N / 10, "The reference");

// each draw's length, as the plot says it (data-draw-ms), while recording
new MutationObserver((records) => {
  for (const { target } of records) {
    const plot = target as Element;
    const ms = Number(plot.getAttribute("data-draw-ms"));
    if (big.recording && ms >= 0) big.draws[plot.closest("#reference") ? "reference" : "big"].push(ms);
  }
}).observe(document.body, { subtree: true, attributeFilter: ["data-draw-ms"] });

let last = performance.now();
const tick = (now: number) => {
  if (big.recording) big.frames.push(now - last);
  last = now;
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

const t0 = performance.now();
createRoot(document.getElementById("root")!).render(
  <>
    <div id="big" style={{ width: 1100, height: 420 }}>
      <ResultsPlot results={[results]} />
    </div>
    <div id="reference" style={{ width: 1100, height: 420 }}>
      <ResultsPlot results={[reference]} />
    </div>
  </>,
);
const wait = setInterval(() => {
  if (document.querySelectorAll(".pb-results[data-span]").length === 2) {
    big.built = performance.now() - t0;
    clearInterval(wait);
  }
}, 20);
