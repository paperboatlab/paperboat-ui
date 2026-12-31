// The page gapsBrowser.test.ts drives: a value that is not there (NaN) on a Plot2D's series, on its lines layer, on a
// curve that turns back, in numbers that arrive later, and on a Board's Graph and a Sparkline. window.inked(which, x, y)
// is whether a curve's colour is at a place of the plot's own coordinates.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { GraphInstrument } from "../../src/plot/InstrumentFaces.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import { Sparkline } from "../../src/plot/Sparkline.tsx";

const page = window as unknown as {
  inked: (which: string, x: number, y: number) => boolean;
  arrive: () => void;
};
/** Whether a curve's colour (a saturated one; frame, ticks and grid are grey) is within 3 px of (x, y), for a plot
 * whose axes show x 0 to 8 and y 0 to 2. */
page.inked = (which, x, y) => {
  const canvas = document.querySelector<HTMLCanvasElement>(`${which} canvas`)!;
  const at = canvas.getBoundingClientRect();
  const over = document.querySelector(`${which} .u-over`)!.getBoundingClientRect();
  const px = Math.round((over.x - at.x + (over.width * x) / 8) * devicePixelRatio);
  const py = Math.round((over.y - at.y + over.height * (1 - y / 2)) * devicePixelRatio);
  const { data } = canvas.getContext("2d")!.getImageData(px - 3, py - 3, 7, 7);
  for (let i = 0; i < data.length; i += 4)
    if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 60) return true;
  return false;
};
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
document.documentElement.dataset.app = "julix";

const box = { width: 460, height: 200, display: "grid" };
const axes = { xlim: [0, 8] as [number, number], ylim: [0, 2] as [number, number], legend: { show: false } };
const N = Number.NaN;
const x = [0, 1, 2, 3, 4, 5, 6, 7, 8];
// a line, a gap, one point alone, a gap, a line
const y = [1, 1, N, N, 1, N, N, 1, 1];

function Later() {
  const [values, setValues] = useState([1, 1, 1, 1, 1, 1, 1, 1, 1]);
  page.arrive = () => setValues(y);
  return <Plot2D series={[{ x, y: values, label: "later" }]} axes={axes} />;
}

createRoot(document.getElementById("root")!).render(
  <>
    <div id="series" style={box}>
      <Plot2D series={[{ x, y, label: "series" }]} axes={axes} />
    </div>
    <div id="layer" style={box}>
      <Plot2D series={[]} layers={[{ kind: "lines", x, y }]} axes={axes} />
    </div>
    {/* out along y = 0.5 and back along y = 1.5: the gap between is no line down the right side */}
    <div id="back" style={box}>
      <Plot2D series={[{ x: [0, 8, N, 8, 0], y: [0.5, 0.5, N, 1.5, 1.5], label: "back" }]} axes={axes} />
    </div>
    <div id="later" style={box}>
      <Later />
    </div>
    <div id="graph" style={{ width: 300, height: 180 }}>
      <GraphInstrument name="w" channels={[{ id: "w", label: "w", unit: "", buf: { times: x, values: y } }]} />
    </div>
    <div id="spark">
      <Sparkline values={y} />
    </div>
  </>,
);
