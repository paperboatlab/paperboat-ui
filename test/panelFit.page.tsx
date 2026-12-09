// The page panelFitBrowser.test.ts opens in Chromium, and the PR's screenshots: a frame as Julix builds it (the bar,
// the rail, Files at the left, the Workspace card at the right, and in the bay the script with the Figure beside it in
// a Split and the Console below), its side panels fitted to the window by usePanelFit: the script keeps 320 px.
// Boxes are border-box, as in every app. `?fit=0` draws the same frame without it (the layout as it was), `?theme=dark`. window.fit reports what it folded.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Panel, Rail, Split, usePanelFit, useTheme } from "../src/index.ts";
import { useCanvasHotkeys } from "../src/canvas/canvasHotkeys.ts";

const q = new URLSearchParams(location.search);
const fitOn = q.get("fit") !== "0";
const w = window as unknown as {
  fit: { folded: string[]; overlay: string | null };
  user: Record<string, boolean>;
  escapes: number;
  setFig: (n: number) => void;
  show: (s: string) => void;
};
w.escapes = 0;
type Side = "l" | "f" | "b" | "r";
const FILES = 250,
  WORKSPACE = 300,
  MAIN = 320;
// what the row takes besides the main view and the side panels: the rail (52, `rail`; below 860 px a tab bar under
// the row, as Malachite lays it, and a gutter takes its place at the left), the gutter after it, the gutters between
// the cards and at the right (3 × 14), the bay's edges (2) and padding (2 × 14), and the Split's gutter (14)
const fixed = 14 + 3 * 14 + 2 + 2 * 14 + 14;

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [user, setUser] = useState<Record<Side, boolean>>({ l: false, f: false, b: false, r: false });
  const [figW, setFigW] = useState(320);
  // `?canvas=1`: a canvas on screen, its keys on the window (Simplicial's flow, Articula's diagram); its Esc counted
  useCanvasHotkeys(
    {
      onEscape: () => {
        w.escapes++;
      },
    },
    q.get("canvas") === "1",
  );
  w.setFig = setFigW;
  const fit = usePanelFit({
    hidden: user,
    onHidden: (h) => setUser(h as Record<Side, boolean>),
    panels: { r: WORKSPACE, l: FILES, f: figW },
    main: MAIN,
    fixed,
    rail: 52,
  });
  const hidden = fitOn ? (fit.hidden as Record<Side, boolean>) : user;
  const set = (s: Side, h: boolean) => (fitOn ? fit.set(s, h) : setUser((x) => ({ ...x, [s]: h })));
  // a side panel's props: the fit's (`panel`), or the user's state alone
  const panel = (s: Side) =>
    fitOn ? fit.panel(s) : { hidden: user[s], overlay: false, onFold: () => {}, onHidden: (h: boolean) => set(s, h) };
  w.user = user;
  w.show = (s) => fit.set(s, false);
  w.fit = { folded: fitOn ? [...fit.folded].sort() : [], overlay: fitOn ? fit.overlay : null };
  return (
    <div
      className="win frame"
      style={{
        height: "100vh",
        display: "grid",
        gridTemplateRows: "var(--bar-height) minmax(0, 1fr)",
        color: "var(--text)",
        font: "13px var(--font-sans)",
      }}
    >
      <style>
        {"*, *::before, *::after { box-sizing: border-box; } .con { height: 151px; } .fig { padding: 12px; color: var(--text-muted); } main { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; } " +
          "@media (max-width: 860px) { main { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-rows: minmax(0, 1fr) auto; padding-left: var(--gutter) !important; } main > .rail { grid-row: 2; grid-column: 1 / -1; } }"}
      </style>
      <header className="bar">
        <span className="lk">
          <span className="wm">Julix</span>
        </span>
      </header>
      <main style={{ gap: "var(--gutter)", minHeight: 0, padding: "0 var(--gutter) var(--gutter) 0" }}>
        <Rail
          label="Pages"
          page="script"
          onPage={() => {}}
          wide={false}
          onWide={() => {}}
          pages={[
            { id: "script", label: "Script", icon: "file-code" },
            { id: "runs", label: "Runs", icon: "play" },
          ]}
        />
        <Panel name="Files" side="left" width={FILES} {...panel("l")} icon="folder">
          <p className="fig">
            fit.jl
            <br />
            data.csv
          </p>
        </Panel>
        <div className="bay" style={{ flex: 1, display: "flex", flexDirection: "column", gap: "var(--gutter)" }}>
          <Split
            sized="end"
            size={hidden.f ? 38 : figW}
            defaultSize={320}
            min={200}
            otherMin={MAIN}
            onSize={setFigW}
            onHidden={() => set("f", true)}
            label="Figure width"
          >
            <section id="script" className="panel" aria-label="Script" data-focus>
              <p className="fig">τ, k = 4.2, 0.8</p>
              <button id="sbtn" type="button">
                fit
              </button>
            </section>
            <Panel name="Figure 1" side="right" width={figW} {...panel("f")} icon="file-media">
              <p className="fig">level against time</p>
            </Panel>
          </Split>
          <Panel name="Console" side="bottom" hidden={hidden.b} onHidden={(h) => set("b", h)} className="con">
            <p className="fig">julia&gt; include("fit.jl")</p>
          </Panel>
        </div>
        <Panel name="Workspace" side="right" width={WORKSPACE} {...panel("r")} icon="a-variables">
          <p className="fig">τ = 4.2</p>
        </Panel>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
