// The page resultsNoteBrowser.test.ts drives: plots as a note holds them. A run of two signals, one named as its id,
// opened in x–y with that one alone (#two, its wheel taking Ctrl); a run of one signal in x–y (#one); two Plot2Ds, one
// with its wheel taking Ctrl, as a CSV's plot in a note; a run of three signals in x–y (#three); one of a vector
// alone in x–y, its first element the axis of its second (#four); and two elements of an imported matrix, whose ids
// hold round brackets where their names hold square ones (#five).
// window.views counts what each Plot2D told of its view, window.words holds what was written on a canvas.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { memoryStore } from "../../src/pbr/write.ts";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { signalColumns } from "../../src/results/resultsLayout.ts";
import { readResults, type Results } from "../../src/results/resultsRead.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";

const page = window as unknown as { ready: boolean; views: Record<string, number>; words: string[] };
page.views = { ctrl: 0, any: 0 };
page.words = [];
const { fillText } = CanvasRenderingContext2D.prototype;
CanvasRenderingContext2D.prototype.fillText = function (...written) {
  page.words.push(written[0]);
  fillText.apply(this, written);
};

type Signal = [id: string, name: string, unit?: string, shape?: number[]];

async function run(signals: Signal[], view = ["theta"], mode: "xy" | "time" = "xy"): Promise<Results> {
  const w = new ResultsWriter({
    store: memoryStore(),
    manifest: {
      created: new Date("2026-12-09T14:42:09Z"),
      title: "Pendulum",
      results: {
        guaranteed: true,
        run: { status: "finished", start: 0, stop: 1 },
        table: [{ id: "main", kind: "fixed", dt: 0.01 }],
        signal: signals.map(([id, name, unit = "rad", shape]) => ({
          id,
          table: "main",
          name,
          unit,
          path: id,
          ...(shape && { shape }),
        })),
        view: [{ name: "Phase", mode, signals: view }],
      },
    },
  });
  const columns = signals.flatMap(([id, , , shape]) => signalColumns(id, shape));
  const main = await w.table("main", ["t", ...columns]);
  for (let k = 0; k <= 100; k++) await main.row([k / 100, ...columns.map((_, i) => Math.sin(k / 10 + i))]);
  return readResults(await new Response((await w.finish()).zip()).blob());
}

const THETA: [string, string] = ["theta", "theta"];
const COOLING: [string, string, string][] = [
  ["minutes", "minutes", "min"],
  ["Euler", "Euler", "°C"],
  ["exact", "exact", "°C"],
];
const VECTOR: Signal[] = [["p", "Position", "m", [2]]];
const ELEMENTS: Signal[] = [
  ["R(1,1)", "R[1,1]", "m"],
  ["R(2,1)", "R[2,1]", "m"],
];
const box = { height: 260, display: "grid", marginBottom: 12 };

function Page() {
  const [runs, setRuns] = useState<Results[] | null>(null);
  useEffect(() => {
    const cooling = run(
      COOLING,
      COOLING.map(([id]) => id),
    );
    const elements = run(
      ELEMENTS,
      ELEMENTS.map(([id]) => id),
      "time",
    );
    void Promise.all([run([THETA, ["w", "Speed"]]), run([THETA]), cooling, run(VECTOR, ["p"]), elements]).then((r) => {
      setRuns(r);
      page.ready = true;
    });
  }, []);
  if (!runs) return null;
  return (
    <div style={{ width: 640 }}>
      <div id="two" style={{ ...box, height: 320 }}>
        <ResultsPlot results={[runs[0]!]} wheel="ctrl" />
      </div>
      <div id="one" style={box}>
        <ResultsPlot results={[runs[1]!]} />
      </div>
      <div id="three" style={{ ...box, height: 320 }}>
        <ResultsPlot results={[runs[2]!]} />
      </div>
      <div id="four" style={box}>
        <ResultsPlot results={[runs[3]!]} />
      </div>
      <div id="five" style={box}>
        <ResultsPlot results={[runs[4]!]} />
      </div>
      {(["ctrl", "any"] as const).map((id) => (
        <div key={id} id={id} style={box}>
          <Plot2D
            series={[{ x: [0, 1, 2], y: [0, 1, 0], label: "y" }]}
            wheel={id === "ctrl" ? "ctrl" : undefined}
            onViewChange={() => page.views[id]!++}
          />
        </div>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
