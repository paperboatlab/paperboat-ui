// The page resultsFigureBrowser.test.ts drives: a figure of two plots, a plot for each variable of two runs of the motor
// step, the second run's label saying what it had otherwise. What More › Export gave the app: window.figure.exported.
import { useMemo } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { PlotLink } from "../../src/plot/core/link.ts";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { PlotFigure } from "../../src/plot/resultsplot/together.ts";
import type { Results } from "../../src/results/resultsRead.ts";
import { motorStep } from "../fixtures/motorStep.ts";

type Page = { ready: boolean; exported: { path: string; text: string }[] };
const page: Page = { ready: false, exported: [] };
(window as unknown as { figure: Page }).figure = page;
(window as { paperboatShell?: unknown }).paperboatShell = {
  pickSave: async (name?: string) => `/home/demo/${name ?? "results"}`,
  pickFile: async () => null,
  pickFolder: async () => null,
  reveal: () => {},
};

function Figure({ a, b }: { a: Results; b: Results }) {
  const link = useMemo(() => new PlotLink(), []);
  const figure = useMemo(() => new PlotFigure(), []);
  const files = [
    { results: a, label: "Run 1" },
    { results: b, label: "Run 2 · gain=1.2" },
  ];
  return (
    <div id="plots" style={{ width: 700, background: "var(--surface-panel)" }}>
      {["motor.w", "motor.i"].map((name) => (
        <div key={name} style={{ height: 200, display: "grid" }}>
          <ResultsPlot
            results={files}
            shown={{ mode: "time", signals: [name], line: (_, file) => ({ colour: file }) }}
            link={link}
            partOf={{ of: figure, title: name }}
            save={async (path, data) => void page.exported.push({ path, text: await data.text() })}
            home="/home/demo"
          />
        </div>
      ))}
    </div>
  );
}

void Promise.all([motorStep(), motorStep({ gain: 1.2 })]).then(([a, b]) => {
  createRoot(document.getElementById("root")!).render(<Figure a={a} b={b} />);
  page.ready = true;
});
