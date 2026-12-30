// JulixPlot figures drawn by FigureView: the test figures (test/fixtures/figures) and one with two linked axes. Reset
// views puts every axis back. ?theme=dark is dark, ?broken=1 adds a figure that can't be drawn, ?page=1 draws them as
// in a page that scrolls (the wheel and a finger are the page's, Ctrl and the wheel zoom), ?tile=1 on small cards.
import { type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { type FigureScene, readFigure, type SceneAxis2D } from "../src/figure/index.ts";
import { FigureBoundary, FigureView } from "../src/figure/view.ts";
import { useTheme } from "../src/theme/theme.tsx";
import bars from "../test/fixtures/figures/bars.json";
import fields from "../test/fixtures/figures/fields.json";
import lines from "../test/fixtures/figures/lines.json";
import surface from "../test/fixtures/figures/surface.json";

const q = new URLSearchParams(location.search);

const CSS = `
.demo { padding: 16px; display: flex; flex-wrap: wrap; gap: 16px; background: var(--surface-ground); color: var(--text); font: var(--size-sm) var(--font-sans); }
.demo header { flex-basis: 100%; }
.demo figure { margin: 0; }
.demo .box { width: 520px; height: 360px; display: flex; border: 1px solid var(--line); }
.demo.tile .box { width: 240px; height: 170px; }
`;

/** The first axis of a figure twice, side by side, its x linked. */
function linked(scene: FigureScene): FigureScene {
  const axis = scene.layout.items[0]!.block as SceneAxis2D;
  const at = (col: number) => ({
    row: 1,
    rowEnd: 2,
    col,
    colEnd: col + 1,
    block: { ...axis, index: col, linkX: 1, legends: [] },
  });
  const half = { kind: "fr" as const, value: 1 };
  return { ...scene, layout: { ...scene.layout, ncols: 2, cols: [half, half], items: [at(1), at(2)] } };
}

const figures: [string, FigureScene][] = [
  ["lines", readFigure(lines)],
  ["bars", readFigure(bars)],
  ["fields", readFigure(fields)],
  ["surface", readFigure(surface)],
  ["linked", linked(readFigure(lines))],
];
if (q.has("broken")) figures.push(["broken", { ...readFigure(lines), layout: null as never }]);

function Box({ name, children }: { name: string; children: ReactNode }) {
  return (
    <figure data-figure={name}>
      <div className="box">
        <FigureBoundary>{children}</FigureBoundary>
      </div>
      <figcaption>{name}</figcaption>
    </figure>
  );
}

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [resetSeq, setResetSeq] = useState(0);
  return (
    <div className={q.has("tile") ? "demo tile" : "demo"}>
      <style>{CSS}</style>
      <header>
        <button type="button" className="key sm" onClick={() => setResetSeq((n) => n + 1)}>
          Reset views
        </button>
      </header>
      {figures.map(([name, scene]) => (
        <Box key={name} name={name}>
          <FigureView
            figureKey={name}
            scene={scene}
            label={name}
            resetSeq={resetSeq}
            wheel={q.has("page") ? "ctrl" : "zoom"}
            tile={q.has("tile")}
          />
        </Box>
      ))}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
