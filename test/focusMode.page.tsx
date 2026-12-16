// The page focusModeBrowser.test.ts opens in Chromium, and the PR's screenshots: a frame as Julix builds it (the bar
// and its View menu, the rail, Files at the left, the Workspace card at the right, and in the bay the script with the
// Figure beside it in a Split and the Console below), at sizes that aren't the defaults and with the Workspace
// collapsed to its slim bar. The script is the kit's Editor with `?keys=standard|vim|helix`, its app keys binding Ctrl
// Shift F, Ctrl Shift Enter (Malachite's Run all cells), Ctrl Enter and Shift Enter as an app might, and its registry Find (Ctrl F)
// and a command still bound to Ctrl Shift F (window.swallowed lists what reached them). `?theme=dark`. `?workspace` opens the Workspace. `?tabs=8` puts
// that many open tabs above the Split, so the strip scrolls (the fifth shows).
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { DEFAULT_EDITOR_SETTINGS, Editor, EditorTabs, languageFor } from "../src/editor/index.ts";
import {
  focusCommand,
  MenuBar,
  Panel,
  Rail,
  Split,
  useFocusMode,
  useShortcuts,
  useTheme,
  type Command,
} from "../src/index.ts";

const q = new URLSearchParams(location.search);
const keys = (q.get("keys") ?? "standard") as "standard" | "vim" | "helix";
const dark = q.get("theme") === "dark";
const w = window as unknown as { swallowed: string[]; focusOn: boolean };
w.swallowed = [];
const text =
  '# fit the tank\'s level to a first-order step\nusing JulixPlot\n\nτ, k = 4.2, 0.8\nt = 0:0.1:20\ny = k .* (1 .- exp.(-t ./ τ))\n\nfigure()\nplot(t, y; label = "level")\n';
const tabCount = Number(q.get("tabs") ?? 0);
const openTabs = Array.from({ length: tabCount }, (_, i) => ({ id: `notes/script-number-${i + 1}.jl` }));
type Side = "l" | "f" | "b" | "r";

function Page() {
  useTheme(dark ? "dark" : "light");
  const [hidden, setHidden] = useState<Record<Side, boolean>>({ l: false, f: false, b: false, r: !q.has("workspace") });
  const focus = useFocusMode({
    hidden,
    onHidden: (h) => setHidden(h as Record<Side, boolean>),
    remember: "page.focus",
  });
  w.focusOn = focus.on;
  const [wide, setWide] = useState(false);
  const [figW, setFigW] = useState(333);
  const toggle = (s: Side, h?: boolean) => setHidden((x) => ({ ...x, [s]: h ?? !x[s] }));
  const commands: Command[] = [
    {
      id: "view.files",
      label: "Files",
      menu: "view",
      group: "panels",
      shortcut: "Ctrl B",
      chord: { key: "b", ctrl: true },
      checked: !hidden.l,
      run: () => toggle("l"),
    },
    {
      id: "view.console",
      label: "Console",
      menu: "view",
      group: "panels",
      shortcut: "Ctrl J",
      chord: { key: "j", ctrl: true },
      checked: !hidden.b,
      run: () => toggle("b"),
    },
    focusCommand({ on: focus.on, onToggle: focus.toggle }),
    {
      id: "edit.find",
      label: "Find",
      menu: "edit",
      group: "find",
      shortcut: "Ctrl F",
      chord: { key: "f", ctrl: true },
      run: () => w.swallowed.push("command: Find"),
    },
    {
      id: "model.flat",
      label: "Flat model",
      menu: "model",
      group: "model",
      shortcut: "Ctrl Shift F",
      chord: { key: "f", ctrl: true, shift: true },
      run: () => w.swallowed.push("command: Flat model"),
    },
  ];
  useShortcuts(commands);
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
        {
          ".con { height: 151px; } #script { flex: 1; display: flex; flex-direction: column; } #script .pb-editor { flex: 1; min-height: 0; } #script .pb-editor .cm-editor { height: 100%; } .fig { padding: 12px; color: var(--text-muted); }"
        }
      </style>
      <header className="bar">
        <span className="lk">
          <span className="wm">Julix</span>
        </span>
        <MenuBar commands={commands} menus={[{ id: "view", label: "View" }]} />
      </header>
      <main style={{ display: "flex", gap: "var(--gutter)", minHeight: 0, padding: "0 var(--gutter) var(--gutter) 0" }}>
        <Rail
          label="Pages"
          page="script"
          onPage={() => {}}
          wide={wide}
          onWide={setWide}
          pages={[
            { id: "script", label: "Script", icon: "file-code" },
            { id: "runs", label: "Runs", icon: "play" },
          ]}
        />
        <Panel name="Files" side="left" width={231} hidden={hidden.l} onHidden={(h) => toggle("l", h)} icon="folder">
          <p className="fig">
            fit.jl
            <br />
            data.csv
          </p>
          <input aria-label="Filter files" />
        </Panel>
        <div className="bay" style={{ flex: 1, display: "flex", flexDirection: "column", gap: "var(--gutter)" }}>
          {tabCount > 0 && <EditorTabs tabs={openTabs} current={openTabs[4].id} onShow={() => {}} onClose={() => {}} />}
          <Split
            sized="end"
            size={hidden.f ? 38 : figW}
            defaultSize={300}
            min={200}
            otherMin={240}
            onSize={setFigW}
            onHidden={() => toggle("f", true)}
            label="Figure width"
          >
            <section id="script" className="panel" aria-label="Script" data-focus>
              <Editor
                ariaLabel="Script"
                language={languageFor("fit.jl")}
                settings={{ ...DEFAULT_EDITOR_SETTINGS, keymap: keys }}
                appTheme={dark ? "dark" : "light"}
                value={text}
                keys={[
                  {
                    key: "Mod-Shift-f",
                    run: () => {
                      w.swallowed.push("Ctrl Shift F");
                      return true;
                    },
                  },
                  {
                    key: "Mod-Shift-Enter",
                    run: () => {
                      w.swallowed.push("Ctrl Shift Enter");
                      return true;
                    },
                  },
                  {
                    key: "Mod-Enter",
                    run: () => {
                      w.swallowed.push("Ctrl Enter");
                      return true;
                    },
                  },
                  {
                    key: "Shift-Enter",
                    run: () => {
                      w.swallowed.push("Shift Enter");
                      return true;
                    },
                  },
                ]}
              />
            </section>
            <Panel
              name="Figure 1"
              side="right"
              width={figW}
              hidden={hidden.f}
              onHidden={(h) => toggle("f", h)}
              icon="file-media"
            >
              <p className="fig">level against time</p>
            </Panel>
          </Split>
          <Panel name="Console" side="bottom" hidden={hidden.b} onHidden={(h) => toggle("b", h)} className="con">
            <p className="fig">julia&gt; include("fit.jl")</p>
            <input aria-label="Expression" />
          </Panel>
        </div>
        <Panel
          name="Workspace"
          side="right"
          width={300}
          hidden={hidden.r}
          onHidden={(h) => toggle("r", h)}
          icon="a-variables"
        >
          <p className="fig">τ = 4.2</p>
          <input aria-label="Filter variables" />
        </Panel>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
