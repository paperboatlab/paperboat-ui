// The page frameBrowser.test.ts drives: a Plot2D whose last curve is dashed, its curves well under the top of its
// axes, so the frame's top edge is by itself.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

const x = [0, 1, 2, 3, 4];
createRoot(document.getElementById("root")!).render(
  <div style={{ width: 500, height: 300, display: "grid" }}>
    <Plot2D
      series={[
        { x, y: [0, 1, 0, 1, 0] },
        { x, y: [1, 1, 1, 1, 1], lineStyle: "dashed" },
      ]}
      axes={{ ylim: [0, 2] }}
    />
  </div>,
);
