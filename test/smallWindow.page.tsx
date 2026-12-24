// The page smallWindowBrowser.test.ts opens in Chromium in a window 480 px wide and 400 px high, and the pull request's
// pictures: the menus and popovers that hang from a bar, a row, a tab, a key at the foot and the pointer, as the apps
// open them, each with as many entries as an app gives it. `?bar=0`: the bar isn't fitted, so its menus are titles;
// `?own=0`: the tree's own menu in place of the app's; `?runtimes=0`: none runs; `?scale=1.25`; `?theme=dark`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { TabMenu } from "../src/editor/index.ts";
import { FileTree, type FileEntry } from "../src/files/index.ts";
import { HubButton } from "../src/hub/index.ts";
import {
  ActionMenu,
  applyScale,
  isScale,
  MenuBar,
  MenuKey,
  Notifications,
  PanelsKey,
  RuntimesKey,
  Select,
  ThemePicker,
  useBarFit,
  useTheme,
  type Command,
  type MenuEntry,
  type Runtime,
} from "../src/index.ts";
import { WorkspaceWell } from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
const scale = Number(q.get("scale"));
if (isScale(scale)) applyScale(scale, document.documentElement, {});
document.documentElement.style.overflow = "hidden"; // as in an app: the page itself never scrolls
const none = () => {};

const LABELS =
  "Open,Open to the side,Open in another window,Rename…,Duplicate…,Move to…,Set icon…,Copy path,Copy link,Export…,Reveal folder,Compare with…,History,Move to trash".split(
    ",",
  );
const entries = (n: number): MenuEntry[] => LABELS.slice(-n).map((label) => ({ id: label, label, run: none }));
const RECENT: MenuEntry[] = Array.from({ length: 9 }, (_, i) => ({
  id: `r${i}`,
  label: `swing-up-${i + 1}.psf`,
  meta: "~/hubs/furuta-lab",
  run: none,
}));
const FILE: Command[] = LABELS.map((label, i) => ({
  id: `file.${i}`,
  label: i === 1 ? "Open recent" : label,
  menu: "file",
  group: String(Math.floor(i / 5)),
  run: none,
  ...(i === 1 || i === 12 ? { sub: RECENT } : {}),
}));
const COMMANDS: Command[] = [
  ...FILE,
  { id: "edit.undo", label: "Undo", menu: "edit", group: "undo", shortcut: "Ctrl Z", run: none },
  { id: "view.files", label: "Files", menu: "view", group: "panels", checked: true, run: none },
];
const RUNTIMES: Runtime[] = ["Julia", "Python", "OpenModelica", "C++", "Octave", "R"].map((label) => ({
  id: label,
  name: label,
  lang: label.toLowerCase(),
  state: "idle" as const,
  via: "podman",
}));
const FILES: FileEntry[] = Array.from({ length: 11 }, (_, i) => ({
  path: `step-${i + 1}.jl`,
  name: `step-${i + 1}.jl`,
  depth: 0,
  kind: i ? "file" : "folder",
}));
const NOTES = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1,
  title: `Run ${i + 1} finished`,
  detail: "swing-up.psf",
  at: Date.now() - i * 60_000,
}));

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const fit = useBarFit({});
  const [tab, setTab] = useState<{ x: number; y: number } | null>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [solver, setSolver] = useState("s1");
  const [late, setLate] = useState(2); // the foot key's entries: the rest come once it is open (`?late=1`)
  return (
    <div
      className="win frame"
      style={{
        height: "calc(100vh / var(--page-zoom, 1))",
        display: "grid",
        gridTemplateRows: "var(--bar-height) minmax(0, 1fr) auto",
        font: "13px var(--font-sans)",
      }}
    >
      <header className="bar" ref={q.get("bar") === "0" ? undefined : fit}>
        <MenuBar
          commands={COMMANDS}
          menus={["File", "Edit", "View"].map((label) => ({ id: label.toLowerCase(), label }))}
        />
        <WorkspaceWell
          workspace={{ kind: "folder", root: "/home/me/projects/tank-level", name: "tank-level" }}
          recent={[]}
          onOpenFolder={none}
          onClose={none}
        />
        <span className="bend">
          <RuntimesKey runtimes={q.get("runtimes") === "0" ? [] : RUNTIMES} />
          <Notifications log={NOTES} seenAt={0} markSeen={none} clearLog={none} />
          <PanelsKey
            layout={{ main: [0, 0, 10, 10] }}
            onToggle={none}
            panels={["Files", "Plots", "Console", "Variables"].map((label) => ({ id: label, label, shown: true }))}
          />
          <ThemePicker theme="light" onChange={none} />
        </span>
      </header>
      <main style={{ minHeight: 0, display: "flex" }}>
        <div className="panel side" style={{ width: 200, display: "flex", flexDirection: "column" }}>
          <FileTree
            entries={FILES}
            ariaLabel="Files"
            actions={{
              onOpen: none,
              onRename: none,
              onDelete: none,
              onNewFile: none,
              onNewFolder: none,
              onDuplicate: none,
              onCopyPath: none,
              onSetIcon: none,
            }}
            menu={q.get("own") === "0" ? undefined : () => entries(12)}
          />
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <HubButton
            hub={{ id: "h1", name: "Furuta Lab", place: "local", path: "~/hubs/furuta-lab" }}
            recentHubs={Array.from({ length: 6 }, (_, i) => ({
              id: `h${i}`,
              name: `Pump study ${i}`,
              place: "local",
              path: `~/hubs/${i}`,
            }))}
          />
          <button
            type="button"
            id="tab"
            onContextMenu={(e) => {
              e.preventDefault();
              setTab({ x: e.clientX, y: e.clientY });
            }}
          >
            step-1.jl
          </button>
          <div
            id="canvas"
            style={{ flex: 1 }}
            onContextMenu={(e) => {
              e.preventDefault();
              setAt({ x: e.clientX, y: e.clientY });
            }}
          />
        </div>
      </main>
      <footer style={{ display: "flex", gap: 8, padding: 8 }}>
        <Select
          label="Solver"
          value={solver}
          onChange={(v) => setSolver(String(v))}
          options={Array.from({ length: 20 }, (_, i) => ({ value: `s${i}`, label: `Solver ${i}` }))}
        />
        <MenuKey
          menu="More"
          icon="kebab-vertical"
          label="More"
          round
          align="end"
          items={entries(q.get("late") ? late : 14)}
          onClick={() => setTimeout(() => setLate(14), 150)}
        />
      </footer>
      {tab && <TabMenu path="step-1.jl" x={tab.x} y={tab.y} items={entries(12)} onClose={() => setTab(null)} />}
      <ActionMenu open={!!at} point={at} entries={entries(14)} onClose={() => setAt(null)} title="Canvas" />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
