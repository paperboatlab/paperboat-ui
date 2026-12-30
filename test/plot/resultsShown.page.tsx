// The page resultsShownBrowser.test.ts drives: one ResultsPlot over two runs of the motor step, the second with its
// speed signal renamed (`rotor.w`), or over a live run, whose props the test sets while it is shown (`window.shown`).
// window.shown.strokes() says what the last draw stroked for its traces (the series colour's number, `d` when dashed);
// window.shown.exported and saved are what More › Export and Save view gave the app.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { ResultsPlot, type ResultsPlotFile, type ResultsPlotProps } from "../../src/plot/ResultsPlot.tsx";
import { token } from "../../src/theme/drawTokens.ts";
import { useTheme } from "../../src/theme/theme.tsx";
import { type MotorLive, motorLive } from "../fixtures/motorLive.ts";
import { motorStep } from "../fixtures/motorStep.ts";

type Files = "two" | "renamedFirst" | "live";
type Page = {
  ready: boolean;
  set: (props: Partial<ResultsPlotProps>) => void;
  /** Which files the plot shows; `names`: the renamed run says what it calls the speed. */
  files: (which: Files, names?: boolean) => void;
  strokes: () => string[];
  exported: { path: string; text: string }[];
  saved: TomlTable[];
  live?: MotorLive;
};

const q = new URLSearchParams(location.search);
let drawn: { style: string; dash: string }[] = [];
const { clearRect, stroke } = CanvasRenderingContext2D.prototype;
CanvasRenderingContext2D.prototype.clearRect = function (...box) {
  drawn = [];
  clearRect.apply(this, box);
};
CanvasRenderingContext2D.prototype.stroke = function (...args: unknown[]) {
  // a trace is a Path2D; the grid, the events and the cursors are drawn without one
  if (args[0] instanceof Path2D) drawn.push({ style: String(this.strokeStyle), dash: this.getLineDash().join(" ") });
  (stroke as (...a: unknown[]) => void).apply(this, args);
};

const page = ((window as unknown as { shown: Page }).shown = {
  ready: false,
  set: () => {},
  files: () => {},
  exported: [],
  saved: [],
  strokes: () => {
    const series = [1, 2, 3, 4, 5, 6].map((k) => token(`--series-${k}`, "").toLowerCase());
    return drawn.map((d) => `${series.indexOf(d.style) + 1 || d.style}${d.dash ? "d" : ""}`);
  },
} as Page);
(window as { paperboatShell?: unknown }).paperboatShell = {
  pickSave: async (name?: string) => `/home/demo/${name ?? "results"}`,
  pickFile: async () => null,
  pickFolder: async () => null,
  reveal: () => {},
};

async function runs() {
  const [a, b] = await Promise.all([motorStep(), motorStep({ gain: 1.2, speedId: "rotor.w" })]);
  return { a, b };
}

/** ?view: the plot opens on a view zoomed in time, with an x–y asked for by the app. */
const VIEWED: Partial<ResultsPlotProps> = {
  view: { signals: ["motor.w"], x: [0.8, 1.6] },
  shown: { mode: "xy", signals: ["motor.i", "ctrl.u", "mode"] },
};

function Plot({ a, b, live }: Awaited<ReturnType<typeof runs>> & { live: MotorLive }) {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [props, setProps] = useState<Partial<ResultsPlotProps>>(q.has("view") ? VIEWED : {});
  const [which, setWhich] = useState<{ files: Files; names: boolean }>({ files: "two", names: false });
  page.set = setProps;
  page.files = (files, names = false) => setWhich({ files, names });
  const renamed: ResultsPlotFile = {
    results: b,
    label: "run 2",
    ...(which.names && { names: { "motor.w": "rotor.w" } }),
  };
  const first: ResultsPlotFile = { results: a, label: "run 1" };
  const files =
    which.files === "live"
      ? [{ results: live.results, label: "live" }]
      : which.files === "two"
        ? [first, renamed]
        : [renamed, first];
  return (
    <div id="plot" style={{ width: 900, height: 420, background: "var(--surface-panel)" }}>
      <ResultsPlot
        key={which.files}
        results={files}
        onSaveView={(v) => page.saved.push(v)}
        save={async (path, data) => void page.exported.push({ path, text: await data.text() })}
        home="/home/demo"
        {...props}
      />
    </div>
  );
}

const live = motorLive();
live.advance(1.5);
page.live = live;
void runs().then((r) => {
  createRoot(document.getElementById("root")!).render(<Plot {...r} live={live} />);
  page.ready = true;
});
