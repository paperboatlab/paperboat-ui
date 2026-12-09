// The page resultsBigBrowser.test.ts drives: ResultsPlot over 50 million points (five signals of ten million samples
// on one time base, 1000 s at 10 kHz), given as a reader would give them (`readTable`'s typed arrays) without writing
// a 600 MB file first. window.big.draws records each draw's length (the plot's data-draw-ms) while the test zooms and pans, and
// window.big.frames each animation frame's.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import type { Results, ResultsSignal } from "../../src/results/resultsRead.ts";

const N = 10_000_000;
const IDS = ["a", "b", "c", "d", "e"];
const big = { frames: [] as number[], draws: [] as number[], recording: false, built: 0, errors: [] as string[] };
(window as unknown as { big: typeof big }).big = big;
window.addEventListener("error", (e) => big.errors.push(String(e.message)));

const t = new Float64Array(N);
for (let i = 0; i < N; i++) t[i] = i * 1e-4;
const columns = Object.fromEntries(
  IDS.map((id, k) => {
    const v = new Float64Array(N);
    let s = k + 1;
    for (let i = 0; i < N; i++) {
      s = (s * 1103515245 + 12345) % 2147483648;
      v[i] = Math.sin(i * 1e-5 * (k + 1)) * (k + 1) + (s / 2147483648 - 0.5) * 0.2;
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
const table = { id: "main", part: "tables/main.csv", kind: "fixed", unit: "s", rows: N, signals, entry: {} };
const results = {
  signals,
  tables: [table],
  views: [{ name: "All", signals: IDS }],
  manifest: { title: "Fifty million points" },
  pbr: { part: () => undefined },
  signal: (id: string) => signals.find((s) => s.id === id),
  table: (id: string) => (id === "main" ? table : undefined),
  readTable: async () => ({ t: { type: "f64", values: t }, ...columns }),
  events: async () => [],
} as unknown as Results;

// each draw's length, as the plot says it (data-draw-ms), while recording
new MutationObserver(() => {
  const ms = Number(document.querySelector(".pb-results")?.getAttribute("data-draw-ms"));
  if (big.recording && ms >= 0) big.draws.push(ms);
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
  <div style={{ width: 1100, height: 420 }}>
    <ResultsPlot results={[results]} />
  </div>,
);
const wait = setInterval(() => {
  if (document.querySelector(".pb-results")?.getAttribute("data-span")) {
    big.built = performance.now() - t0;
    clearInterval(wait);
  }
}, 20);
