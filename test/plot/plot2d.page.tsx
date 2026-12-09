// The page plot2d.test.ts drives: a Plot2D with two curves on the left axis (one with square markers), one on the
// right, a labelled line layer and a legend; every onViewChange lands in window.views, window.pixels() hashes what the
// canvas drew, and an error the page throws lands in window.errors (the test opens Chromium with file access, so its
// message is kept).
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";
import type { PlotViewState } from "../../src/plot/Plot2D.tsx";

declare global {
  interface Window {
    views: PlotViewState[];
    pixels: () => string;
    errors: string[];
  }
}
window.views = [];
window.errors = [];
window.addEventListener("error", (e) => window.errors.push(`${e.message} ${e.error?.stack ?? ""}`));
window.pixels = () => {
  const c = document.querySelector<HTMLCanvasElement>(".pb-plot2d canvas")!;
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let h = 2166136261;
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619);
  return `${c.width}x${c.height}:${(h >>> 0).toString(16)}`;
};

const t = Array.from({ length: 201 }, (_, i) => i / 20);
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 640, height: 400, display: "flex" }}>
    <Plot2D
      title="A response"
      series={[
        { x: t, y: t.map((s) => Math.sin(s)), label: "sin", lineStyle: "dashed" },
        { x: t, y: t.map((s) => Math.cos(s)), label: "cos", marker: "square", markerSize: 4 },
        { x: t, y: t.map((s) => 10 * s), label: "ramp", secondaryY: true },
      ]}
      layers={[{ kind: "lines", x: [0, 10], y: [0.5, 0.5], label: "level", color: "#888888" }]}
      axes={{
        xlabel: { text: "t [s]" },
        ylabel: { text: "y" },
        ylabel2: { text: "r" },
        grid: true,
        legend: { show: true, location: "southeast" },
      }}
      onViewChange={(v) => window.views.push(v)}
    />
  </div>,
);
