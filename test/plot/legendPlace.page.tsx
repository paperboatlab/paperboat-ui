// The page legendPlaceBrowser.test.ts drives: a preview Plot2D with two curves rising or falling corner to corner, so
// two corners are covered and two free. window.show(spec) gives it other numbers or a zoomed view, window.run(ups) a
// run of them, one each 100 ms, and answers the corners the legend took on the way; window.corner() is where it is.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

type Spec = { up: boolean; location?: string; zoomed?: boolean };
const page = window as unknown as {
  show: (spec: Spec) => void;
  run: (ups: boolean[]) => Promise<string[]>;
  corner: () => string;
};
page.corner = () => document.querySelector(".pb-plot2d-legend")!.classList[1];

const x = Array.from({ length: 101 }, (_, i) => i / 10);

function Page() {
  const [{ up, location, zoomed }, set] = useState<Spec>({ up: true });
  page.show = (spec) => flushSync(() => set(spec));
  page.run = async (ups) => {
    const taken = new Set<string>();
    for (const up of ups) {
      page.show({ up });
      await new Promise((r) => setTimeout(r, 100));
      taken.add(page.corner());
    }
    return [...taken];
  };
  const series = [0, 0.2].map((k, i) => ({ x: [...x], y: x.map((v) => (up ? v : 10 - v) + k), label: `c${i}` }));
  return (
    <div style={{ width: 600, height: 380, display: "grid" }}>
      <Plot2D
        series={series}
        axes={{ legend: { location } }}
        viewLimits={zoomed === undefined ? undefined : zoomed ? { x: [2, 8], y: [2, 8] } : { x: null, y: null }}
        interactive={false}
      />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
