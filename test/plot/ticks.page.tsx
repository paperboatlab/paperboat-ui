// The page ticksBrowser.test.ts drives, with values where four figures can't tell ticks apart: a Plot2D, a ResultsPlot,
// the Scope with one unit and in lanes, a Scatter, a heat figure and a colour bar, and a live plot that window.show(n)
// grows. window.repeats() lists the labels a canvas's last drawing (or the DOM) wrote at two places along one axis, and
// window.touching() the x labels drawn into each other.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Colorbar } from "../../src/plot/Colorbar.tsx";
import { HeatFigure } from "../../src/plot/HeatFigure.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { Scatter } from "../../src/plot/Scatter.tsx";
import { Scope } from "../../src/plot/scope/index.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";

const page = window as unknown as {
  show: (n: number) => void;
  repeats: () => string[];
  touching: () => string[];
  written: () => number;
  clear: () => void;
  errors: string[];
};
page.errors = [];
window.addEventListener("error", (e) => page.errors.push(`${e.message} ${e.error?.stack ?? ""}`));

// each label with the line it is on (a y axis: its x; an x axis: its y) and its place along it
let log: { canvas: HTMLCanvasElement; line: string; text: string; at: number; half: number }[] = [];
const fillText = CanvasRenderingContext2D.prototype.fillText;
const clearRect = CanvasRenderingContext2D.prototype.clearRect;
CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
  log = log.filter((t) => t.canvas !== this.canvas);
  clearRect.call(this, x, y, w, h);
};
CanvasRenderingContext2D.prototype.fillText = function (text, x, y, max) {
  const plot = this.canvas.closest("[data-plot]")?.getAttribute("data-plot") ?? "?";
  if (/\d/.test(text)) {
    const up = this.textAlign === "right" || this.textAlign === "end";
    const line = `${plot} ${up ? `y ${Math.round(x)}` : `x ${Math.round(y)}`}`;
    log.push({ canvas: this.canvas, line, text, at: up ? y : x, half: up ? 0 : this.measureText(text).width / 2 });
  }
  fillText.call(this, text, x, y, max);
};
// a label written twice along one axis, at two places
const twice = (all: { line: string; text: string; at: number }[]) => {
  const places = new Map<string, number>();
  const out = new Set<string>();
  for (const { line, text, at } of all) {
    const key = `${line}: ${text}`;
    const before = places.get(key);
    if (before !== undefined && Math.abs(before - at) > 2) out.add(key);
    places.set(key, at);
  }
  return [...out];
};
page.repeats = () => {
  const dom = [
    ...document.querySelectorAll("#heat .pb-heatfigure-ytick, #heat .pb-heatfigure-ctick, #bar .pb-colorbar-tick"),
  ].map((el) => ({
    line: `${el.parentElement!.className} ${el.className}`,
    text: el.textContent!,
    at: el.getBoundingClientRect().y,
  }));
  return twice([...log, ...dom]);
};
page.touching = () => {
  const canvas = log.flatMap((a) =>
    log
      .filter((b) => a.half && b.canvas === a.canvas && b.line === a.line && b.at > a.at)
      .filter((b) => b.at - b.half < a.at + a.half + 2)
      .map((b) => `${a.line}: ${a.text} | ${b.text}`),
  );
  const heat = [...document.querySelectorAll(".pb-heatfigure")].flatMap((figure) => {
    const shown = [...figure.querySelectorAll(".pb-heatfigure-xtick")].filter((el) => el.getClientRects().length);
    return shown
      .slice(1)
      .filter((el, i) => el.getBoundingClientRect().left < shown[i].getBoundingClientRect().right + 2)
      .map((el) => `${figure.parentElement!.id} x: ${el.textContent}`);
  });
  return [...canvas, ...heat];
};
page.written = () => log.length;
page.clear = () => {
  log = [];
};

const t = Array.from({ length: 101 }, (_, i) => i / 10);
const v = t.map((s) => -123456 + 0.4 * Math.sin(s));
const late = t.map((s) => 100_000 + s);
const channel = (id: string, unit: string, times: number[], values: number[]) => ({
  id,
  label: id,
  unit,
  buf: { times, values },
});
const run = new ScopeSource().sync([channel("x", "Pa", late, v)], false, false);
const box = { width: 460, height: 260, display: "grid" };

const liveT = Array.from({ length: 1200 }, (_, i) => i / 20);
function Live() {
  const [[n, version], set] = useState([40, 0]);
  const [source] = useState(() => new ScopeSource());
  page.show = (next) => flushSync(() => set(([, k]) => [next, k + 1]));
  const times = liveT.slice(0, n);
  const values = times.map((s) => 101_325 + 0.3 * Math.sin(3 * s));
  const live = source.sync([channel("p", "Pa", times, values)], true, false);
  return <ResultsPlot results={[live]} span="tracking" window={2} data-version={version} />;
}

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "grid", gridTemplateColumns: "460px 460px", gap: 8 }}>
    <div id="figure" data-plot="figure" style={box}>
      <Plot2D series={[{ x: late, y: v, label: "p" }]} />
    </div>
    <div id="results" data-plot="results" style={box}>
      <ResultsPlot results={[run]} />
    </div>
    <div id="one" data-plot="one" style={box}>
      <Scope name="one" live={false} version={1} settings={{}} channels={[channel("a", "Pa", late, v)]} />
    </div>
    <div id="lanes" data-plot="lanes" style={box}>
      <Scope
        name="lanes"
        live={false}
        version={1}
        settings={{}}
        channels={[
          channel("a", "Pa", t, v),
          channel(
            "b",
            "V",
            t,
            t.map((s) => 3.0512 + 0.0002 * Math.sin(s)),
          ),
        ]}
      />
    </div>
    <div id="scatter" data-plot="scatter" style={{ ...box, position: "relative" }}>
      <Scatter points={t.map((_, i) => [late[i], v[i]] as const)} />
    </div>
    <div id="narrow" data-plot="narrow" style={{ ...box, width: 300, position: "relative" }}>
      <Scatter points={t.map((_, i) => [late[i], v[i]] as const)} />
    </div>
    <div id="heat" style={{ ...box, height: 240 }}>
      <HeatFigure
        values={[
          [101_325, 101_325.0004],
          [101_325.0008, 101_325.001],
        ]}
        colorbar
      />
    </div>
    <div id="narrowheat" style={{ ...box, width: 300, height: 240 }}>
      <HeatFigure
        values={[
          [101_325, 101_325.0004],
          [101_325.0008, 101_325.001],
        ]}
        colorbar
      />
    </div>
    <div id="bar" style={{ height: 200, padding: 20 }}>
      <Colorbar range={[101_325, 101_325.001]} />
    </div>
    <div id="live" data-plot="live" style={box}>
      <Live />
    </div>
  </div>,
);
