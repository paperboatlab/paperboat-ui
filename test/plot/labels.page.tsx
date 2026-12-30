// The page labelsBrowser.test.ts drives, 300 px wide: Plot2Ds and ResultsPlots with long, negative and power-of-ten
// labels, the Scope in lanes, a Scatter whose last x label is long, one point to zoom into, and a live plot that
// window.show(n, gain) grows. Every label the canvases write is recorded: window.outside() lists those that reach past their canvas; window.clear() forgets them.
// window.show(n, offset) is the live run's first `n` samples of a sine about `offset`.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scatter } from "../../src/plot/Scatter.tsx";
import { Scope } from "../../src/plot/scope/index.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";

type Written = { plot: string; text: string; from: number; to: number; width: number };
const page = window as unknown as {
  show: (n: number, offset?: number) => void;
  outside: () => Written[];
  written: () => number;
  clear: () => void;
  errors: string[];
};
page.errors = [];
window.addEventListener("error", (e) => page.errors.push(`${e.message} ${e.error?.stack ?? ""}`));

let log: Written[] = [];
const fillText = CanvasRenderingContext2D.prototype.fillText;
CanvasRenderingContext2D.prototype.fillText = function (text, x, y, max) {
  const w = this.measureText(text).width;
  const from =
    this.textAlign === "right" || this.textAlign === "end" ? x - w : this.textAlign === "center" ? x - w / 2 : x;
  const plot = this.canvas.closest("[data-plot]")?.getAttribute("data-plot") ?? "?";
  log.push({ plot, text, from, to: from + w, width: this.canvas.width });
  fillText.call(this, text, x, y, max);
};
page.outside = () => log.filter((t) => t.from < -0.5 || t.to > t.width + 0.5);
page.written = () => log.length;
page.clear = () => {
  log = [];
};

const t = Array.from({ length: 101 }, (_, i) => i);
const sets: [string, number[], number[]][] = [
  ["long", [0, 0.1, 0.2, 0.3, 0.4, 0.5], [3.0512, 3.0513, 3.0514, 3.0512, 3.0515, 3.0516]],
  ["negative", t, t.map((i) => -123456 + i / 2)],
  ["powers", t.map((i) => i * 1e4), t.map((i) => 1.5e-7 * Math.sin(i / 9))],
];
const channel = (id: string, unit: string, times: number[], values: number[]) => ({
  id,
  label: id,
  unit,
  buf: { times, values },
});
const box = { width: 300, height: 240, display: "grid" };
const still = sets.map(([name, x, y]) => ({
  name,
  x,
  y,
  run: new ScopeSource().sync([channel("x", "m", x, y)], false, false),
}));
const liveT = Array.from({ length: 2000 }, (_, i) => i / 20);

function Live() {
  const [[n, offset, version], set] = useState([40, 0, 0]);
  const [source] = useState(() => new ScopeSource());
  page.show = (next, at = 0) => flushSync(() => set(([, , v]) => [next, at, v + 1]));
  const times = liveT.slice(0, n);
  const run = source.sync(
    [
      channel(
        "x",
        "m",
        times,
        times.map((s) => offset + Math.sin(3 * s)),
      ),
    ],
    true,
    false,
  );
  return <ResultsPlot key="live" results={[run]} span="tracking" window={1} data-version={version} />;
}

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "grid", gridTemplateColumns: "300px 300px", gap: 8 }}>
    {still.flatMap(({ name, x, y, run }) => [
      <div id={`figure-${name}`} data-plot={`figure ${name}`} key={`f${name}`} style={box}>
        <Plot2D
          series={[{ x, y, label: name }]}
          axes={{ ylabel: { text: "speed of the motor" }, legend: { location: "nw" } }}
          interactive={false}
        />
      </div>,
      <div id={`results-${name}`} data-plot={`results ${name}`} key={`r${name}`} style={box}>
        <ResultsPlot results={[run]} />
      </div>,
    ])}
    <div id="lanes" data-plot="lanes" style={box}>
      <Scope
        name="scope1"
        live={false}
        version={1}
        settings={{}}
        channels={[
          channel(
            "x",
            "m",
            t,
            t.map((i) => -123456.7 + i),
          ),
          channel(
            "y",
            "V",
            t,
            t.map((i) => i * 1e-6),
          ),
        ]}
      />
    </div>
    <div id="scatter" data-plot="scatter" style={{ ...box, position: "relative" }}>
      <Scatter points={t.map((i) => [100_000 + i / 10, -123456 + Math.sin(i / 9)] as const)} />
    </div>
    <div id="point" data-plot="point" style={box}>
      <Plot2D series={[{ x: [2], y: [3], label: "p", marker: "o" }]} />
    </div>
    <div id="live" data-plot="live" style={box}>
      <Live />
    </div>
  </div>,
);
