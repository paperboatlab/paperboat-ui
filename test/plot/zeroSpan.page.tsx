// The page zeroSpanBrowser.test.ts drives: plots whose x range has no width. A Scope over a 10 s run, which
// window.show({ n }) cuts to its first `n` samples as a replay's playhead or a run that just started does, with a
// ResultsPlot on the same samples under it; and two Plot2Ds, one of a vertical line (every x the same), one whose
// limits are a point until window.limits(...) moves them. window.pixels(which) hashes what a plot's canvas drew; an
// error the page throws lands in window.errors.
import { useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scope, type ScopeSettings } from "../../src/plot/scope/index.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";

type Shown = { n: number; live: boolean; replay: boolean; settings: ScopeSettings };
const page = window as unknown as {
  show: (next: Partial<Shown>) => void;
  limits: (x: [number, number] | null) => void;
  view: number[];
  pixels: (which: string) => string;
  errors: string[];
};
page.errors = [];
window.addEventListener("error", (e) => page.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
page.pixels = (which) => {
  const c = document.querySelector<HTMLCanvasElement>(`${which} canvas`)!;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return `${c.width}x${c.height}:${(h >>> 0).toString(16)}`;
};
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";

const t = Array.from({ length: 401 }, (_, i) => i / 40);
const x = t.map((s) => Math.cos(2 * s));
const v = t.map((s) => -2 * Math.sin(2 * s));
const box = { width: 600, height: 260, display: "grid" };

function Page() {
  const [shown, set] = useState<Shown>({ n: 1, live: true, replay: false, settings: {} });
  const [version, tick] = useState(0);
  const [limits, setLimits] = useState<[number, number] | null>([3, 3]);
  page.show = (next) =>
    flushSync(() => {
      set((s) => ({ ...s, ...next }));
      tick((k) => k + 1);
    });
  page.limits = (r) => flushSync(() => setLimits(r));
  const times = t.slice(0, shown.n);
  const channels = [
    { id: "x", label: "x", unit: "m", buf: { times, values: x.slice(0, shown.n) } },
    { id: "v", label: "v", unit: "m", buf: { times, values: v.slice(0, shown.n) } },
  ];
  const source = useMemo(() => new ScopeSource(), []);
  const viewLimits = useMemo(() => ({ x: limits }), [limits]);
  return (
    <>
      <div id="scope" style={box}>
        <Scope name="scope1" channels={channels} version={version} {...shown} />
      </div>
      <div id="results" style={box}>
        <ResultsPlot results={[source.sync(channels, shown.live, shown.replay)]} span="squishing" />
      </div>
      <div id="vertical" style={box}>
        <Plot2D
          series={[{ x: [2, 2, 2], y: [0, 1, 3], label: "x = 2" }]}
          onViewChange={(w) => (page.view = [...w.limits])}
        />
      </div>
      <div id="point" style={box}>
        <Plot2D series={[{ x: t, y: x, label: "x" }]} viewLimits={viewLimits} />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
