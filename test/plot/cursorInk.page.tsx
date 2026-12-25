// The page cursorInkBrowser.test.ts drives: a Plot2D on the theme's paper and one that names a white background of its
// own, each with one curve.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

const x = Array.from({ length: 101 }, (_, i) => i / 10);
const series = [{ x, y: x.map((v) => Math.sin(v)), label: "sin" }];

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexDirection: "column" }}>
    {[undefined, "#ffffff"].map((background, i) => (
      <div key={background ?? "theme"} id={`plot${i}`} style={{ width: 600, height: 300, display: "grid" }}>
        <Plot2D series={series} axes={{ background }} />
      </div>
    ))}
  </div>,
);
