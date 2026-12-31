// The page boardFigureBrowser.test.ts drives: a Board in Arrange with a figure that has a legend (axislegend) on a card
// of each size. ?theme=dark is dark.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Board, type BoardCard, type BoardLayout } from "../src/board/index.ts";
import { readFigure } from "../src/figure/index.ts";
import { FigureView } from "../src/figure/view.ts";
import { Instrument } from "../src/plot/Instrument.tsx";
import { useTheme } from "../src/theme/theme.tsx";
import lines from "./fixtures/figures/lines.json";

const scene = readFigure(lines);
const CARDS: Record<string, BoardCard> = Object.fromEntries(
  ["S", "M", "L", "XL", "narrow", "tall"].map((id) => [id, { name: id, resizable: true }]),
);
const LAYOUT: BoardLayout = {
  columns: 6,
  instruments: [
    { block: "S", at: [0, 0], size: "compact" },
    { block: "M", at: [1, 0], size: "normal" },
    { block: "L", at: [3, 0], size: "large" },
    { block: "XL", at: [0, 2], size: "xlarge" },
    // dragged by the corner to sizes of their own
    { block: "narrow", at: [3, 2], span: [1, 3] },
    { block: "tall", at: [4, 2], span: [2, 3] },
  ],
};

const CSS = `
body { margin: 0; background: var(--surface-ground); color: var(--text); font: var(--size-sm) var(--font-sans); }
#root { width: 1000px; height: 880px; display: flex; flex-direction: column; }
.instrument.board-figure > .screen { display: flex; }
.figstage { flex: 1; min-width: 0; min-height: 0; display: flex; overflow: hidden; }
`;

function Page() {
  useTheme(new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light");
  const [layout, setLayout] = useState<BoardLayout | undefined>(LAYOUT);
  return (
    <>
      <style>{CSS}</style>
      <Board
        cards={CARDS}
        layout={layout}
        onLayout={setLayout}
        arrange
        removable
        tab=""
        onTab={() => {}}
        face={(placed) => (
          <Instrument name={`Figure ${placed.block}`} detail="swing.jl" value="06:00" className="board-figure">
            <div className="figstage">
              <FigureView
                figureKey={placed.block}
                scene={scene}
                label={`Figure ${placed.block}`}
                tile={placed.size === "compact" || placed.size === "normal"}
              />
            </div>
          </Instrument>
        )}
      />
    </>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
