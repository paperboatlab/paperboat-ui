// The page figureRowBrowser.test.ts drives: a Plot2D at a size, for its row of legend keys at every width
// (figureSweep), its keys' marks and its pinned point (show).
import { remeasure, rowFault } from "./rowSweep.ts";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

declare global {
  interface Window {
    figureSweep: (counts: number[], from: number, to: number, step: number) => string[];
    figureShow: (what: "marks" | "entries" | "pin", width: number, height: number) => void;
    /** A figure of `n` curves with `title` over it, `width` wide. */
    figureTitle: (title: string, n: number, width: number) => void;
  }
}

const LONG = "Step response of the closed loop with the tuned controller";
const x = Array.from({ length: 41 }, (_, i) => i / 4);
const y = x.map((v) => Math.sin(v));

const box = document.getElementById("root")!;
const errors: string[] = [];
const root = createRoot(box, { onUncaughtError: (e) => errors.push(String(e).slice(0, 90)) });
const sized = (width: number, height: number) =>
  (box.style.cssText = `display:flex;width:${width}px;height:${height}px`);
let mounts = 0;
const render = (node: React.ReactNode) => flushSync(() => root.render(node));

window.figureSweep = (counts, from, to, step) => {
  const found: string[] = [];
  for (const n of counts) {
    sized(900, 320);
    render(
      <Plot2D
        key={++mounts}
        title={n % 2 ? LONG : "Figure"}
        series={Array.from({ length: n }, (_, k) => ({
          x,
          y: y.map((v) => v + k),
          label: `curve ${k + 1}`,
          // lines, marked lines and dots: their keys are not all one width
          ...(k % 3 === 1 ? { marker: "square" } : {}),
          ...(k % 3 === 2 ? { mode: "scatter" as const } : {}),
        }))}
        wheel="ctrl"
      />,
    );
    for (let width = from + (n % step); width <= to; width += step) {
      box.style.width = `${width}px`;
      remeasure();
      const fault = errors.shift() ?? rowFault(box, n);
      if (fault) found.push(`${n} curves at ${width}: ${fault}`);
      if (found.length > 4) return found;
    }
  }
  return found;
};

window.figureTitle = (title, n, width) => {
  sized(width, 360);
  render(
    <Plot2D
      key={++mounts}
      title={title}
      series={Array.from({ length: n }, (_, k) => ({ x, y: y.map((v) => v + k), label: `curve ${k + 1}` }))}
    />,
  );
};

window.figureShow = (what, width, height) => {
  sized(width, height);
  const one = "#3366cc";
  render(
    what === "entries" ? (
      <Plot2D
        key={++mounts}
        series={[{ x, y }]}
        axes={{
          legend: {
            entries: [
              { label: "fit", line: { color: one } },
              { label: "band", patch: { color: one, strokecolor: one } },
            ],
          },
        }}
      />
    ) : (
      <Plot2D
        key={++mounts}
        title="Figure"
        series={[
          { x, y, label: "model", color: one },
          { x, y: y.map((v) => v + 0.2), label: "measured", color: one, mode: "scatter" },
          { x, y: y.map((v) => v - 0.2), label: "sampled", color: one, marker: "square" },
        ]}
      />
    ),
  );
};
