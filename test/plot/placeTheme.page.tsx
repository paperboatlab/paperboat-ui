// The page placeThemeBrowser.test.ts drives: a Plot2D and a ResultsPlot in each of two boxes, #one and #two, whose theme
// window.scope(id, class) sets ("theme-light", "theme-dark" or none). window.inks(id) gives, for each plot of a box, the
// colours its canvas's last drawing wrote numbers in and drew lines with; window.theme(class) those of that theme.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { ResultsPlot } from "../../src/plot/ResultsPlot.tsx";
import { ScopeSource } from "../../src/plot/scope/source.ts";
import { token } from "../../src/theme/drawTokens.ts";

type Drawn = { numbers: Set<string>; lines: Set<string> };
const drawn = new WeakMap<HTMLCanvasElement, Drawn>();
const of = (canvas: HTMLCanvasElement) => {
  let d = drawn.get(canvas);
  if (!d) drawn.set(canvas, (d = { numbers: new Set(), lines: new Set() }));
  return d;
};
const proto = CanvasRenderingContext2D.prototype;
const { clearRect, fillText, stroke } = proto;
proto.clearRect = function (...args) {
  drawn.delete(this.canvas);
  clearRect.apply(this, args);
};
proto.fillText = function (...args) {
  if (/^[-−]?[\d.]+$/.test(args[0])) of(this.canvas).numbers.add(String(this.fillStyle));
  fillText.apply(this, args);
};
proto.stroke = function (...args: unknown[]) {
  of(this.canvas).lines.add(String(this.strokeStyle));
  stroke.apply(this, args as [Path2D]);
};

const page = window as unknown as {
  scope: (id: string, theme: string) => void;
  inks: (id: string) => { paper: string; numbers: string[]; lines: string[] }[];
  theme: (theme: string) => { paper: string; muted: string; series: string };
};
page.scope = (id, theme) => {
  document.getElementById(id)!.className = theme;
};
page.inks = (id) =>
  [...document.querySelectorAll<HTMLElement>(`#${id} > div`)].map((box) => {
    const d = of(box.querySelector<HTMLCanvasElement>(".uplot canvas")!);
    const figure = box.querySelector<HTMLElement>(".pb-plot2d");
    return { paper: figure?.style.background ?? "", numbers: [...d.numbers], lines: [...d.lines] };
  });
page.theme = (theme) => {
  const probe = document.body.appendChild(Object.assign(document.createElement("div"), { className: theme }));
  const paper = Object.assign(document.createElement("div"), {
    style: `background: ${token("--surface-raised", "", probe)}`,
  });
  const said = {
    paper: paper.style.background,
    muted: token("--text-muted", "", probe).toLowerCase(),
    series: token("--series-1", "", probe).toLowerCase(),
  };
  probe.remove();
  return said;
};

// a dark window, as an app sets it
document.documentElement.dataset.theme = "dark";

const t = Array.from({ length: 101 }, (_, i) => i / 20);
const x = t.map((s) => Math.cos(2 * s));
const run = new ScopeSource().sync([{ id: "x", label: "x", unit: "m", buf: { times: t, values: x } }], false, false);
const size = { width: 500, height: 200, display: "grid" };
const plots = (
  <>
    <div style={size}>
      <Plot2D series={[{ x: t, y: x, label: "x" }]} />
    </div>
    <div style={size}>
      <ResultsPlot results={[run]} />
    </div>
  </>
);

createRoot(document.getElementById("root")!).render(
  <>
    <div id="one" className="theme-light">
      {plots}
    </div>
    <div id="two">{plots}</div>
  </>,
);
