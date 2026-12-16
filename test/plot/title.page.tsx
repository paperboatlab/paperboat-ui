// The page titleBrowser.test.ts drives: a Plot2D with maths in both y axis titles, one with its title on the right,
// and a heat figure.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { HeatFigure } from "../../src/plot/HeatFigure.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

const x = [0, 1, 2, 3];
const box = { width: 320, height: 240, display: "flex" };

createRoot(document.getElementById("root") as HTMLElement).render(
  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, background: "var(--surface)" }}>
    <div id="two" style={box}>
      <Plot2D
        series={[
          { x, y: [0, 1, 0, 1], label: "a" },
          { x, y: [5, 3, 4, 2], label: "b", secondaryY: true },
        ]}
        axes={{ ylabel: { text: "angle \\theta_1 (rad)" }, ylabel2: { text: "speed \\omega_1 (rad/s)" } }}
      />
    </div>
    <div id="right" style={box}>
      <Plot2D series={[{ x, y: [0, 1, 0, 1], label: "a" }]} axes={{ ylabel: { text: "x_1" }, ySide: "right" }} />
    </div>
    <div id="heat" style={box}>
      <HeatFigure
        values={[
          [1, 2],
          [3, 4],
        ]}
        ylabel={{ text: "q_2" }}
      />
    </div>
  </div>,
);
