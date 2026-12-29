// A 3D plot's foot as an app builds it on the kit's classes, at a narrow plot's width and a wide one's.
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import "../../src/plot/plot.css";

const Foot = ({ width }: { width: number }) => (
  <div style={{ width, marginBottom: 16 }}>
    <div className="pb-plot2d-foot">
      <div style={{ display: "inline-flex", gap: 2 }}>
        <button type="button" className="pb-plot2d-btn">
          Persp
        </button>
        <button type="button" className="pb-plot2d-btn">
          Grid
        </button>
        <button type="button" className="pb-plot2d-btn">
          ⌂
        </button>
      </div>
      <div className="pb-plot2d-readout with-note">
        <span style={{ font: "var(--size-label) var(--font-mono)" }}>az -180° · el -90°</span>
        <span className="pb-plot2d-help-tag">?</span>
      </div>
    </div>
  </div>
);
createRoot(document.getElementById("root") as HTMLElement).render(
  <>
    <Foot width={220} />
    <Foot width={360} />
  </>,
);
