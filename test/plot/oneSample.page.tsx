// The page oneSampleBrowser.test.ts drives: a curve of one sample on a Plot2D, as a series (at t = 0, and elsewhere) and
// as a figure's lines layer, and on a Board's Graph. window.inked(which) is whether a plot drew at its frame's middle;
// window.views holds the limits each Plot2D last told.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { GraphInstrument } from "../../src/plot/InstrumentFaces.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

const page = window as unknown as { views: Record<string, number[]>; inked: (which: string) => boolean };
page.views = {};
page.inked = (which) => {
  const canvas = document.querySelector<HTMLCanvasElement>(`${which} canvas`)!;
  const at = canvas.getBoundingClientRect();
  const over = document.querySelector(`${which} .u-over`)!.getBoundingClientRect();
  const pixel = (fx: number, fy: number) =>
    canvas
      .getContext("2d")!
      .getImageData(
        Math.round((over.x - at.x + over.width * fx) * devicePixelRatio),
        Math.round((over.y - at.y + over.height * fy) * devicePixelRatio),
        1,
        1,
      )
      .data.join();
  // the middle beside a place with nothing drawn (no grid)
  return pixel(0.5, 0.5) !== pixel(0.3, 0.3);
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
    <div id="layer" style={box}>
      <Plot2D series={[]} layers={[{ kind: "lines", x: [3], y: [2] }]} />
    </div>
  </>,
);
