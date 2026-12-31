// The page tileBrowser.test.ts drives: a figure on a small card (Plot2D `tile`) at a size (tileShow), and on a Board's
// card with its keys (tileCard).
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../src/tokens.css";
import "../../src/ui.css";
import { Board } from "../../src/board/Board.tsx";
import { Key } from "../../src/controls/Key.tsx";
import { Plot2D } from "../../src/plot/Plot2D.tsx";

declare global {
  interface Window {
    tileShow: (title: string, width: number, height: number) => void;
    tileCard: (title: string) => void;
    tileApp: (width: number, height: number) => void;
  }
}

const x = Array.from({ length: 101 }, (_, i) => i / 15);
const box = document.getElementById("root")!;
const root = createRoot(box);
let mounts = 0;

const figure = (title: string) => (
  <Plot2D
    key={++mounts}
    tile
    series={[
      { x, y: x.map((v) => (v > 1.3 && v < 4.5 ? 1 : 0)), label: "theta" },
      { x, y: x.map((v) => 0.2 * Math.sin(v * 4)), label: "alpha" },
    ]}
    axes={{
      title: { text: title },
      xlabel: { text: "t (s)" },
      ylabel: { text: "rad" },
      ylim: [-0.6, 1.7],
      yticks: [-0.5, 0, 0.5, 1, 1.5],
    }}
  />
);

window.tileShow = (title, width, height) => {
  box.style.cssText = `display:flex;width:${width}px;height:${height}px`;
  flushSync(() => root.render(figure(title)));
};

window.tileCard = (title) => {
  box.style.cssText = "display:flex;flex-direction:column;width:900px;height:240px";
  flushSync(() =>
    root.render(
      <Board
        key={++mounts}
        cards={{ f: {} }}
        layout={undefined}
        onLayout={() => undefined}
        face={() => (
          <div className="instrument">
            <div className="screen" style={{ display: "flex", flex: 1, minHeight: 0 }}>
              {figure(title)}
            </div>
          </div>
        )}
        tools={() => (
          <>
            <Key round size="sm" icon="pin" label="Pin" onClick={() => undefined} />
            <Key round size="sm" icon="kebab-vertical" label="More" onClick={() => undefined} />
          </>
        )}
        arrange={false}
        tab=""
        onTab={() => undefined}
        removable
      />,
    ),
  );
};

// an app's own small card round a figure that is no `tile` (a note's plot on a slide): it says its x axis' name under it
window.tileApp = (width, height) => {
  box.style.cssText = `display:flex;width:${width}px;height:${height}px`;
  flushSync(() =>
    root.render(
      <div key={++mounts} className="pb-tile" style={{ display: "flex", flex: 1, minWidth: 0 }}>
        <Plot2D series={[{ x, y: x.map((v) => Math.cos(v)), label: "angle" }]} axes={{ xlabel: { text: "t (s)" } }} />
      </div>,
    ),
  );
};
