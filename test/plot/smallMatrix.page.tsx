// The page smallMatrixBrowser.test.ts drives: Displays of a Board's S and M cards with a matrix, at widths a Board has.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { DisplayInstrument } from "../../src/plot/InstrumentFaces.tsx";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";
const EYE = "4 × 4 matrix: 1, 0, 0, 0; 0, 1, 0, 0; 0, 0, 1, 0; 0, 0, 0, 1";
const shown: [string, string, number, string?][] = [
  ["K", "2 × 2 matrix: 1, 0; 0.5, 1", 120],
  ["A", EYE, 120],
  ["narrow", EYE, 84],
  ["gains", "1 × 4 matrix: -31.6228, -37.1549, -100.4567, -20.5", 120],
  ["wider", "1 × 4 matrix: -31.6228, -37.1549, -100.4567, -20.5", 260, "normal"],
  ["large", "9 × 9 matrix: 1, 2, 3, 4, 5, 6, 7, 8, …; 1, 2, 3, 4, 5, 6, 7, 8, …; …", 120],
];
createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexWrap: "wrap", gap: 12, padding: 12 }}>
    {shown.map(([name, latest, width, size = "compact"]) => (
      <div key={name} id={name} style={{ width, height: 116 }}>
        <DisplayInstrument name={name} detail="lqr.k" latest={latest} size={size} />
      </div>
    ))}
  </div>,
);
