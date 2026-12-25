// The page newNumbersBrowser.test.ts drives: a plot that is given new numbers (#live) beside one that is built anew
// with them (#twin), so the two can be told apart by their pixels. window.live(spec) renders the first again,
// window.twin(spec) builds the second and window.twinView(view) then zooms it; a spec's arrays are new at every call. window.draws counts how often the live
// plot's canvas was cleared, window.view is the view it last told.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D, type PlotViewLimits } from "../../src/plot/Plot2D.tsx";
import type { Plot2DLayer } from "../../src/plot/layers2d.ts";

/** Curves over 0..`to`, `amp` high; `gap` leaves out the sample at x = 4. Layers of the same, or a heatmap. */
type Spec = {
  curves?: number;
  to?: number;
  amp?: number;
  gap?: boolean;
  layer?: "lines" | "heatmap";
  view?: PlotViewLimits;
};
const page = window as unknown as {
  live: (spec: Spec) => void;
  twin: (spec: Spec) => void;
  twinView: (view: PlotViewLimits) => void;
  view: number[];
  draws: number;
};
page.draws = 0;
const clear = CanvasRenderingContext2D.prototype.clearRect;
CanvasRenderingContext2D.prototype.clearRect = function (...args) {
  if (this.canvas.closest("#live")) page.draws++;
  clear.apply(this, args);
};

function figure({ curves = 2, to = 10, amp = 1, gap, layer }: Spec) {
  const x = Array.from({ length: to * 2 + 1 }, (_, i) => i / 2).filter((v) => !gap || v !== 4);
  const wave = (k: number) => x.map((v) => (amp * (Math.round(Math.sin(v / 2 + k) * 100) + k * 50)) / 100);
  const layers: Plot2DLayer[] =
    layer === "lines"
      ? [{ kind: "lines", x: [...x], y: wave(3), label: "layer" }]
      : layer === "heatmap"
        ? [
            {
              kind: "heatmap",
              xe: [0, 5, 10],
              ye: [0, 1, 2],
              nx: 2,
              ny: 2,
              z: [0, amp, 2 * amp, 3 * amp].map((v) => v % 7),
              colormap: "viridis",
              colorrange: [0, 6],
            },
          ]
        : [];
  return {
    series:
      layer === "heatmap" ? [] : Array.from({ length: curves }, (_, k) => ({ x: [...x], y: wave(k), label: `c${k}` })),
    layers,
  };
}

const box = { width: 600, height: 300, display: "grid" };
function Page() {
  const [live, setLive] = useState<Spec>({});
  const [twin, setTwin] = useState<{ spec: Spec; built: number }>({ spec: {}, built: 0 });
  page.live = (spec) => flushSync(() => setLive(spec));
  page.twin = (spec) => flushSync(() => setTwin((t) => ({ spec, built: t.built + 1 })));
  page.twinView = (view) => flushSync(() => setTwin((t) => ({ ...t, spec: { ...t.spec, view } })));
  return (
    <>
      <div id="live" style={box}>
        <Plot2D {...figure(live)} viewLimits={live.view} onViewChange={(v) => (page.view = [...v.limits])} />
      </div>
      <div id="twin" style={box}>
        <Plot2D key={twin.built} {...figure(twin.spec)} viewLimits={twin.spec.view} />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
