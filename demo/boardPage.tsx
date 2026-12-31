// A Board on a page of a fixed shape (Board's `page`): 12 by 8 cells on 1280 by 720, scaled as a whole into its box, with
// a canvas plot, a 3D part, a flow and a code cell on it. `npm run demo`, then serve demo/ and open boardPage.html (a
// browser starts no worker for a page opened as a file). ?at= makes the box that share of the page's size (0.6, 1, 1.5;
// without it the box is the window), ?theme=dark, ?bare (Arrange without its bar and size keys), ?live (every card's
// inside live, so a bare one is dragged by its edge). window.tried says what was done on it.
import { completeFromList } from "@codemirror/autocomplete";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/stage/stage.css";
import { ArrangeKey, Board, type BoardCard, type BoardLayout, type Placed } from "../src/board/index.ts";
import { FlowPreview } from "../src/canvas/FlowPreview.tsx";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor } from "../src/editor/index.ts";
import { Plot2D } from "../src/plot/Plot2D.tsx";
import { type Entity, meshFiles, SceneView } from "../src/stage/index.ts";
import { useTheme } from "../src/theme/theme.tsx";
import { meshSamples } from "../test/fixtures/meshSamples.ts";

const q = new URLSearchParams(location.search);
const theme = q.get("theme") === "dark" ? "dark" : "light";
const at = Number(q.get("at"));
const bare = q.has("bare"),
  live = q.has("live");
const PAGE = { columns: 12, rows: 8, width: 1280, height: 720 };

const CSS = `
html, body, #root { height: 100%; margin: 0; }
body { background: var(--surface-ground); color: var(--text); font: var(--size-sm) var(--font-sans); }
.try { position: relative; width: 100%; height: 100%; overflow: auto; }
.try-box { display: flex; flex-direction: column; height: 100%; }
.try .board-page { background: var(--surface-panel); }
.try-card { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--surface-panel); }
.try-card > * { flex: 1; min-height: 0; }
.try-keys { position: fixed; right: 8px; bottom: 8px; z-index: 10; }
`;

const x = Array.from({ length: 200 }, (_, i) => i / 20);
const y = x.map((t) => Math.exp(-0.25 * t) * Math.cos(2.8 * t));
const SERIES = [{ x, y, label: "pole.θ" }];

const samples: Record<string, Uint8Array<ArrayBuffer>> = meshSamples();
const MESHES = meshFiles({
  bring: (name) => samples[name] ?? null,
  worker: () => new Worker("out/mesh-worker.js"),
});
const PART: Record<string, Entity> = {
  arm: { id: "arm", shape: "mesh", src: "arm.stl", pos: [0, 0, 0], scale: [0.01, 0.01, 0.01], color: "#2b8a3e" },
};

const node = (id: string, type: string, px: number, py: number) => ({ id, type, pos: [px, py] as [number, number] });
const wire = (from: string, to: string, port = "u") => ({
  from: [from, "y"] as [string, string],
  to: [to, port] as [string, string],
});
const FLOW = {
  nodes: [node("push", "step", 0, 60), node("force", "sum", 140, 40), node("pendulum", "pendulum", 280, 40)],
  edges: [wire("push", "force"), wire("force", "pendulum")],
};

const SCRIPT = `using LinearAlgebra
m, M, l, g = 0.2, 1.0, 0.5, 9.81
A = [0 1 0 0; 0 0 -m*g/M 0; 0 0 0 1; 0 0 (M+m)*g/(M*l) 0]
B = [0, 1/M, 0, -1/(M*l)]
rank([B A*B A^2*B A^3*B])
`;
// its completion list opens at the caret: a popup of a part, on the page
const COMPLETIONS = [completeFromList(["LinearAlgebra", "rank", "eigvals"])];

type Card = BoardCard & { kind: "plot" | "part" | "flow" | "code" };
const CARDS: Record<string, Card> = {
  plot: { kind: "plot", resizable: true, live },
  part: { kind: "part", resizable: true, live },
  flow: { kind: "flow", resizable: true, live },
  code: { kind: "code", resizable: true, live },
};
const LAYOUT: BoardLayout = {
  columns: 12,
  instruments: [
    { block: "plot", at: [0, 0], span: [6, 4] },
    { block: "part", at: [6, 0], span: [6, 4] },
    { block: "flow", at: [0, 4], span: [6, 4] },
    { block: "code", at: [6, 4], span: [6, 4] },
  ],
};

declare global {
  interface Window {
    tried: { layout?: BoardLayout; picked?: string | null };
  }
}
window.tried = { layout: LAYOUT };

function face(_: Placed, card: Card) {
  return (
    <div className="try-card">
      {card.kind === "plot" ? (
        <Plot2D series={SERIES} interactive />
      ) : card.kind === "part" ? (
        <SceneView
          entities={PART}
          meshes={MESHES}
          view={{ mode: "3d", camera: { eye: [0.6, 0.9, 1.6], target: [0, 0, 0] } }}
          grid={false}
          onPick={(id) => {
            window.tried.picked = id;
          }}
        />
      ) : card.kind === "flow" ? (
        <FlowPreview graph={FLOW} maxHeight={340} />
      ) : (
        <Editor
          ariaLabel="balance.jl"
          language={languageFor("balance.jl")}
          settings={{ ...DEFAULT_EDITOR_SETTINGS, lint: false }}
          appTheme={theme}
          value={SCRIPT}
          completions={COMPLETIONS}
        />
      )}
    </div>
  );
}

function Try() {
  useTheme(theme);
  const [layout, setLayout] = useState<BoardLayout | undefined>(LAYOUT);
  const [arrange, setArrange] = useState(false);
  window.tried.layout = layout;
  return (
    <div className="try">
      <style>{CSS}</style>
      <div className="try-box" style={at ? { width: PAGE.width * at, height: PAGE.height * at } : undefined}>
        <Board
          cards={CARDS}
          layout={layout}
          onLayout={setLayout}
          face={face}
          arrange={arrange}
          bare={bare}
          tab=""
          onTab={() => undefined}
          page={PAGE}
        />
      </div>
      <div className="try-keys">
        <ArrangeKey on={arrange} onClick={() => setArrange((a) => !a)} />
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Try />);
