// The page oneSampleBrowser.test.ts drives: a curve of one sample on a Plot2D, as a series (at t = 0, and elsewhere) and
// as a figure's lines layer, and on a Board's Graph. window.inked(which) is whether a curve's colour is at a plot's middle;
// window.views holds the limits each Plot2D last told.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { GraphInstrument } from "../../src/plot/InstrumentFaces.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

const page = window as unknown as {
  views: Record<string, number[]>;
  inked: (which: string, down?: number) => boolean;
};
page.views = {};
/** Whether a curve's colour (a saturated one; frame, ticks and grid are grey) is in the middle of the frame's width,
 * `down` it: 0 its head, 1 its foot. */
page.inked = (which, down = 0.5) => {
  const canvas = document.querySelector<HTMLCanvasElement>(`${which} canvas`)!;
  const at = canvas.getBoundingClientRect();
  const over = document.querySelector(`${which} .u-over`)!.getBoundingClientRect();
  const [r, g, b] = canvas
    .getContext("2d")!
    .getImageData(
      Math.round((over.x - at.x + over.width / 2) * devicePixelRatio),
      Math.round((over.y - at.y + over.height * down) * devicePixelRatio),
      1,
      1,
    ).data;
  return Math.max(r, g, b) - Math.min(r, g, b) > 60;
};
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
document.documentElement.dataset.app = "julix";

const box = { width: 460, height: 240, display: "grid" };
const told = (id: string) => (w: { limits: readonly number[] }) => (page.views[id] = [...w.limits]);

createRoot(document.getElementById("root")!).render(
  <>
    <div style={{ width: 300, height: 180 }}>
      <GraphInstrument
        name="one1"
        channels={[{ id: "w", label: "motor.w", unit: "", buf: { times: [0], values: [1.5] } }]}
      />
    </div>
    <div id="start" style={box}>
      <Plot2D series={[{ x: [0], y: [1.5], label: "motor.w" }]} onViewChange={told("start")} />
    </div>
    <div id="later" style={box}>
      <Plot2D series={[{ x: [20], y: [1.5], label: "motor.w" }]} onViewChange={told("later")} />
    </div>
    {/* several points in one place, as Malachite hands a CSV's columns (rows -3,0 and -3,0, and two columns) */}
    <div id="same" style={box}>
      <Plot2D
        series={[{ x: [-3, -3], y: [0, 0], label: "y" }]}
        axes={{ interpreter: "none", xlabel: { text: "x" }, legend: { show: false } }}
        onViewChange={told("same")}
      />
    </div>
    <div id="columns" style={box}>
      <Plot2D
        series={[
          { x: [-3, -3], y: [0, 0], label: "y" },
          { x: [-3, -3], y: [1, 1], label: "z" },
        ]}
      />
    </div>
    <div id="layer" style={box}>
      <Plot2D series={[]} layers={[{ kind: "lines", x: [3], y: [2] }]} />
    </div>
  </>,
);
