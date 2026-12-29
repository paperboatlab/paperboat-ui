// A page with every component, light and dark: `npm run demo`, then open demo/index.html.
import { StrictMode, useRef, useState } from "react";
import { sessionRuntime, type Runtime } from "../src/runtimes/runtimes.ts";
import { useRuntimesPeek } from "../src/runtimes/runtimesPeek.ts";
import { ImageEditor } from "../src/media/index.ts";
import type { Ask } from "../src/dialogs/AskDialog.tsx";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import {
  DocStates,
  Editor,
  EditorTabs,
  DEFAULT_EDITOR_SETTINGS,
  DEFAULT_EDITOR_THEME,
  EDITOR_THEMES,
  afterClose,
  keepTab,
  languageFor,
  openTab,
  orderTabs,
  tabMenu,
  type EditorSettings,
  type TabStrip,
} from "../src/editor/index.ts";
import { FileTree, type FileEntry } from "../src/files/index.ts";
import { DemoDeepFolders } from "./deepFolders.tsx";
import { DemoJoinedRows } from "./joinedRows.tsx";
import {
  About,
  AppMark,
  AskDialog,
  ChoiceList,
  Dialog,
  DocsScope,
  Icon,
  Key,
  Menu,
  MenuKey,
  Notifications,
  Panel,
  PanelsKey,
  Pill,
  Popover,
  Rail,
  RemoveKey,
  RuntimesKey,
  Search,
  Segmented,
  Slider,
  Spinner,
  SplitKey,
  Switch,
  Tabs,
  Tag,
  ThemePicker,
  Toasts,
  helpUrl,
  useTheme,
  useToasts,
  type Theme,
} from "../src/index.ts";

const RUNTIMES: Runtime[] = [
  {
    id: "jl",
    name: "Julia 1.11.6",
    lang: "julia@1.11.6",
    state: "busy",
    via: "podman",
    up: 2520,
    memory: 1.2e9,
    cpu: 87,
    now: "cell [4] in step-response-5cm · 0.6 s",
    note: "used by 5 cells in 3 notes",
    onInterrupt: () => {},
    onRestart: () => {},
    onStop: () => {},
  },
  {
    id: "py",
    name: "Python 3.12",
    lang: "python",
    state: "idle",
    via: "podman",
    up: 5400,
    idle: 240,
    memory: 310e6,
    note: "used by 1 cell in pump-check",
    onRestart: () => {},
    onStop: () => {},
  },
  {
    id: "omc",
    name: "OpenModelica 1.27",
    lang: "openmodelica",
    state: "off",
    note: "needed by Tank.mo",
    onStart: () => {},
  },
];

// A peek fed as Julix and Malachite feed theirs: paperboatd asked when it opens (here a fake that answers in 0.6 s),
// each session a row by sessionRuntime; Restart asks again.
const fakeDaemon = () =>
  new Promise<{
    sessions: { id: string; backend: string; uptime_s: number; idle_s: number; stats: { memory_bytes: number } }[];
  }>((ok) =>
    setTimeout(
      () =>
        ok({
          sessions: [
            {
              id: "s1",
              backend: "podman",
              uptime_s: 600 + Math.round(performance.now() / 1000),
              idle_s: 12,
              stats: { memory_bytes: 420e6 },
            },
          ],
        }),
      600,
    ),
  );
function PeekedRuntimes() {
  const { peek, error, act, onOpenChange } = useRuntimesPeek(fakeDaemon);
  const rows = peek?.sessions.map((s) =>
    sessionRuntime(s, {
      name: "Julia 1.11.6",
      lang: "julia",
      busy: false,
      onRestart: () => act(() => new Promise((ok) => setTimeout(ok, 300))),
    }),
  );
  return (
    <RuntimesKey scope="this folder" runtimes={rows} count={1} error={error || undefined} onOpenChange={onOpenChange} />
  );
}

const JL = `using DifferentialEquations
using JulixPlot

# a damped pendulum: θ'' = -(g/L) sin θ - c θ'
const g, L, c = 9.81, 2.2, 0.3

function pendulum!(du, u, p, t)
    θ, ω = u
    du[1] = ω
    du[2] = -(g / L) * sin(θ) - c * ω  # "drag"
end
`;

// Undo history: the editor below switches files and each keeps its history (one DocStates for the window)
const STATES = new DocStates();
const TEXTS: Record<string, string> = {
  "pendulum.jl": JL,
  "fit.jl": "function fit(d)\n    w = d.y ./ maximum(d.y)\nend\n",
};

// enough tabs to overflow the strip; the shown one sits far right so it has to scroll into view
const FILES = [
  "Project.toml",
  "pendulum.jl",
  "fit.jl",
  "sweep.jl",
  "plots.jl",
  "measured.csv",
  "notes.md",
  "src/model.jl",
  "src/solve.jl",
  "test/runtests.jl",
  "data/params.json",
  "README.md",
];

function DemoTabs() {
  const [files, setFiles] = useState(FILES);
  const [current, setCurrent] = useState<string | null>(
    new URLSearchParams(location.search).get("tab") ?? "test/runtests.jl",
  );
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set(["Project.toml"]));
  const dirty = (p: string) => p === "sweep.jl" || p === "test/runtests.jl";
  const close = (paths: string[]) => {
    const next = afterClose(files, current, paths);
    setFiles(next.tabs);
    setCurrent(next.current);
  };
  const pin = (p: string, on: boolean) => {
    const s = new Set(pinned);
    if (on) s.add(p);
    else s.delete(p);
    setPinned(s);
    setFiles(orderTabs(files, s));
  };
  return (
    <EditorTabs
      tabs={files.map((id) => ({ id, dirty: dirty(id), pinned: pinned.has(id) }))}
      current={current}
      onShow={setCurrent}
      onClose={(p) => close([p])}
      onUnpin={(p) => pin(p, false)}
      menu={(p) => tabMenu(p, { tabs: files, pinned, dirty }, { close, pin, reveal: () => {} })}
    >
      <Key size="sm" kind="quiet" icon="play">
        Run file
      </Key>
    </EditorTabs>
  );
}

// Preview tabs: a click in Files shows the file in the one italic tab, the next click takes its place; a double click
// (the file or the tab), an edit, Pin, Keep open or Enter on the shown preview keeps it. Each file keeps its undo (STATES).
const LOOK: FileEntry[] = [
  { path: "src", name: "src", depth: 0, kind: "folder" },
  ...["main.jl", "model.jl", "data.jl", "solve.jl", "plots.jl"].map(
    (name): FileEntry => ({ path: `src/${name}`, name, depth: 1, kind: "file" }),
  ),
];
for (const e of LOOK)
  if (e.kind === "file" && !TEXTS[e.path])
    TEXTS[e.path] = `# ${e.name}\nfunction step(x, u; k = 0.8)\n    x .+ k .* u\nend\n`;

// Files in contents order (Malachite's hub): the host's order, a dashed row where a line names no file (its menu on a
// press), and a drop between rows (onReorder) moving the row in that order.
const NOTE_GLYPH = (
  <span style={{ color: "var(--file-steel)", display: "inline-flex" }}>
    <Icon name="markdown" />
  </span>
);
const GUIDE: FileEntry[] = [
  { path: "index.md", name: "index.md", depth: 0, kind: "file" },
  { path: "stations", name: "stations", depth: 0, kind: "folder" },
  { path: "stations/index.md", name: "index.md", depth: 1, kind: "file" },
  { path: "stations/what-a-station-is.md", name: "what-a-station-is.md", depth: 1, kind: "file" },
  { path: "stations/placing-blocks.md", name: "placing-blocks.md", depth: 1, kind: "file" },
  { path: "stations/wiring", name: "wiring", depth: 1, kind: "file", ghost: true, warn: "renamed", glyph: NOTE_GLYPH },
  {
    path: "stations/calibration",
    name: "calibration",
    depth: 1,
    kind: "file",
    ghost: true,
    warn: "no such note",
    glyph: NOTE_GLYPH,
  },
  { path: "stations/wiring-a-station.md", name: "wiring-a-station.md", depth: 1, kind: "file", badge: "other page" },
  { path: "stations/rig.jl", name: "rig.jl", depth: 1, kind: "file" },
  { path: "todo.md", name: "todo.md", depth: 0, kind: "file", badge: "other page" },
];

function DemoContentsOrder() {
  const [rows, setRows] = useState(GUIDE);
  const [said, setSaid] = useState("Drag a note between rows; press a dashed row");
  return (
    <div style={{ display: "flex", flexDirection: "column", height: 300 }}>
      <FileTree
        entries={rows}
        active="stations/index.md"
        ariaLabel="Guide"
        actions={{
          onOpen: (e) => setSaid(`Opened ${e.path}`),
          onMove: (e, to) => setSaid(`Moved ${e.name} to ${to?.path ?? "the top"}/`),
          onReorder: (source, row, side) => {
            // within the row's folder only: the demo's order is a flat list per folder
            if (source.depth !== row.depth || source.path.split("/")[0] !== row.path.split("/")[0]) return;
            const rest = rows.filter((r) => r.path !== source.path);
            const at = rest.findIndex((r) => r.path === row.path) + (side === "after" ? 1 : 0);
            setRows([...rest.slice(0, at), source, ...rest.slice(at)]);
            setSaid(`Moved ${source.name} ${side} ${row.name}`);
          },
        }}
        menu={(e) =>
          e?.ghost
            ? [
                { note: `[[${e.name}]] in stations/index.md names no note` },
                {
                  id: "fix",
                  label: e.warn === "renamed" ? "Change the line" : `Create ${e.name}.md here`,
                  run: () => setSaid("A fix: the host edits its line"),
                },
                { id: "pick", label: "Pick the note it meant…", run: () => setSaid("Pick: the host's picker") },
                {
                  id: "remove",
                  label: "Remove the line",
                  run: () => setRows((r) => r.filter((x) => x.path !== e.path)),
                },
              ]
            : [{ id: "open", label: "Open", run: () => setSaid(`Opened ${e?.path ?? ""}`) }]
        }
      />
      <p className="files-foot">{said}</p>
    </div>
  );
}

function DemoPreview({ settings, appTheme }: { settings: EditorSettings; appTheme: "light" | "dark" }) {
  const [strip, setStrip] = useState<TabStrip>({
    tabs: ["src/main.jl", "src/plots.jl", "src/model.jl"],
    current: "src/model.jl",
    preview: "src/model.jl",
  });
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set(["src/main.jl"]));
  const open = (p: string, keep = false) => setStrip((s) => openTab(s, p, { keep, pinned, limit: 12 }));
  const keep = (p: string) => setStrip((s) => keepTab(s, p));
  const close = (paths: string[]) =>
    setStrip((s) => ({
      ...afterClose(s.tabs, s.current, paths),
      preview: s.preview && paths.includes(s.preview) ? null : s.preview,
    }));
  const pin = (p: string, on: boolean) => {
    const n = new Set(pinned);
    if (on) n.add(p);
    else n.delete(p);
    setPinned(n);
    setStrip((s) => ({ ...s, tabs: orderTabs(s.tabs, n) }));
  };
  const { current } = strip;
  return (
    <div style={{ display: "flex", height: 260 }}>
      <div style={{ width: 170, borderRight: "1px solid var(--line)", overflow: "auto" }}>
        <FileTree
          entries={LOOK}
          active={current ?? undefined}
          ariaLabel="Files"
          actions={{ onOpen: (e, how) => open(e.path, how?.keep) }}
        />
      </div>
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <EditorTabs
          label="Open scripts"
          tabs={strip.tabs.map((id) => ({ id, pinned: pinned.has(id), preview: id === strip.preview }))}
          current={current}
          onShow={(p) => setStrip((s) => ({ ...s, current: p }))}
          onClose={(p) => close([p])}
          onKeep={keep}
          onUnpin={(p) => pin(p, false)}
          menu={(p) =>
            tabMenu(p, { tabs: strip.tabs, pinned, preview: strip.preview }, { close, keep, pin, reveal: () => {} })
          }
        />
        {current && (
          <div style={{ flex: 1, minHeight: 0 }}>
            <Editor
              key={current}
              path={current}
              states={STATES}
              value={TEXTS[current]}
              ariaLabel={current}
              language={languageFor(current)}
              settings={settings}
              appTheme={appTheme}
              onChange={(t) => {
                TEXTS[current] = t;
                keep(current);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function Demo() {
  const [theme, setTheme] = useState<Theme>((new URLSearchParams(location.search).get("theme") as Theme) || "light");
  const [page, setPage] = useState("runtimes");
  const [wide, setWide] = useState(new URLSearchParams(location.search).has("wide"));
  const [seg, setSeg] = useState<"all" | "kernels" | "stations">("all");
  const [tab, setTab] = useState<"overview" | "packages" | "logs">("packages");
  const [on, setOn] = useState(true);
  const [speed, setSpeed] = useState(0.3);
  const [left, setLeft] = useState(new URLSearchParams(location.search).has("hide"));
  const [dialog, setDialog] = useState(new URLSearchParams(location.search).has("dialog"));
  const [editing, setEditing] = useState(new URLSearchParams(location.search).has("full"));
  const [about, setAbout] = useState(new URLSearchParams(location.search).get("about"));
  const [menu, setMenu] = useState(new URLSearchParams(location.search).has("menu"));
  const [pop, setPop] = useState(new URLSearchParams(location.search).has("popover"));
  const popKey = useRef<HTMLSpanElement>(null);
  const [search, setSearch] = useState(new URLSearchParams(location.search).has("search"));
  const [quick, setQuick] = useState(new URLSearchParams(location.search).has("quick"));
  const notes = useToasts();
  const { toasts, show, dismiss } = notes;
  const rename = (): Ask => ({
    title: "Rename",
    label: "Path in the folder",
    value: "src/pendulum.jl",
    ok: "Rename",
    run: (to) => notes.show({ title: `Renamed to ${to}` }),
  });
  const trash = (): Ask => ({
    title: "Move pendulum.jl to the trash?",
    note: "It goes to .julix/trash in the folder, so it can come back.",
    ok: "Move to trash",
    danger: true,
    run: () => {},
  });
  // a live note: where the answer goes, said again as it is typed
  const named = (): Ask => ({
    title: "New note from Run log",
    label: "Name",
    ok: "Make the note",
    note: (v) =>
      `In runs/ as ${
        v
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, "-")
          .replace(/^-+|-+$/g, "") || "untitled"
      }.md. Its properties and body come from labnotes' Run log; it gets its own id.`,
    run: (n) => notes.show({ title: `Made ${n}` }),
  });
  const [ask, setAsk] = useState<Ask | null>(
    () =>
      (({ rename, trash, named }) as Record<string, () => Ask>)[
        new URLSearchParams(location.search).get("ask") ?? ""
      ]?.() ?? null,
  );
  const [edTheme, setEdTheme] = useState(new URLSearchParams(location.search).get("ed") || DEFAULT_EDITOR_THEME);
  const [edKeys, setEdKeys] = useState<EditorSettings["keymap"]>("standard");
  const [edFile, setEdFile] = useState<"pendulum.jl" | "fit.jl">("pendulum.jl");
  const [saveKeys] = useState(() => [
    {
      key: "Mod-s",
      preventDefault: true,
      run: () => {
        notes.show({ title: "Saved pendulum.jl" });
        return true;
      },
    },
  ]);
  const shown = useTheme(theme);
  const [choices, setChoices] = useState(new URLSearchParams(location.search).get("choices"));
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "auto 1fr",
        gridTemplateRows: "48px 1fr",
        gap: 10,
        padding: 10,
        height: "100vh",
        boxSizing: "border-box",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "13px var(--font-sans)",
      }}
    >
      <header
        className="panel"
        style={{
          gridColumn: "1 / -1",
          overflow: "visible",
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          padding: "0 10px",
        }}
      >
        <AppMark app="paperboat" size={26} idle label="Paperboat" />
        <b style={{ font: "600 17px var(--font-brand)" }}>Paperboat</b>
        <span className="demo-keys" style={{ marginLeft: 24, display: "flex", gap: 18, alignItems: "center" }}>
          <RuntimesKey runtimes={[]} scope="this folder" />
          <RuntimesKey count={1} live scope="this folder" />
          <RuntimesKey
            failed
            scope="this workspace"
            error="omc exited (code 139): the next call starts a new session"
            runtimes={[
              {
                id: "omc",
                name: "OpenModelica 1.24.0",
                lang: "omc",
                state: "failed",
                via: "session",
                note: "Tank.mo stopped at t = 4.2 s",
              },
            ]}
          />
          <RuntimesKey scope="this hub" count={2} />
          <PeekedRuntimes />
          <button type="button" className="key" aria-label="Console: 3 errors" title="Console: 3 errors">
            <Icon name="a-console" />
            Console<b className="badge bad">3</b>
          </button>
        </span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center" }}>
          <Key icon="search" size="sm" shortcut="Ctrl K" onClick={() => setSearch(true)}>
            Search
          </Key>
          <RuntimesKey
            runtimes={RUNTIMES}
            scope="tank-lab"
            footer={(close) => (
              <>
                <span>Each cell and block names its runtime.</span>
                <Key size="sm" kind="quiet" icon="a-runtimes" onClick={close}>
                  Launcher › Runtimes
                </Key>
              </>
            )}
          />
          <PanelsKey
            panels={[{ id: "l", label: "Runtimes", keys: "Ctrl B", shown: !left }]}
            layout={{ l: [4, 4, 16, 36], m: [22, 4, 38, 36] }}
            onToggle={() => setLeft((h) => !h)}
          />
          <Notifications {...notes} />
          <ThemePicker theme={theme} onChange={setTheme} />
        </span>
      </header>
      <Rail
        label="Pages"
        wide={wide}
        onWide={setWide}
        page={page}
        onPage={setPage}
        pages={[
          { id: "apps", label: "Apps", icon: "a-apps", keys: "Alt+1" },
          { id: "stations", label: "Stations", icon: "a-stations", keys: "Alt+2", count: 12 },
          { id: "toolkits", label: "Toolkits", icon: "a-toolkits", keys: "Alt+3", count: "live" },
          { id: "runtimes", label: "Runtimes", icon: "a-runtimes", keys: "Alt+4", count: "2!" },
          { id: "console", label: "Console", icon: "a-console", keys: "Alt+5" },
        ]}
        foot={[{ id: "settings", label: "Settings", icon: "a-settings" }]}
      />
      <main style={{ display: "flex", gap: 10, minHeight: 0 }}>
        <Panel
          name="Runtimes"
          count="3 in the catalog"
          side="left"
          hidden={left}
          onHidden={setLeft}
          icon="a-runtimes"
          width={260}
        >
          <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <Pill state="live" label="2 running" className="app-malachite" />
            <Pill state="working" label="pulling 3 of 5" labels={["pulling 5 of 5"]} />
            <Pill state="idle" label="idle" />
            <Pill state="failed" label="failed · exit 1" />
            <Pill state="progress" label="42 %" progress={0.42} />
            <span>
              <Tag>sandboxed</Tag>{" "}
              <Tag ask>
                <Icon name="shield" />+ camera
              </Tag>
            </span>
          </div>
        </Panel>
        <Panel name="pendulum.jl" count="Julia · Ink">
          <DemoTabs />
          <div style={{ padding: "8px 12px" }}>
            <Segmented
              label="Editor theme"
              value={edTheme}
              onChange={setEdTheme}
              options={EDITOR_THEMES.map((t) => ({ value: t.id, label: t.label }))}
            />{" "}
            <Segmented
              label="Editor keys"
              value={edKeys}
              onChange={setEdKeys}
              options={[
                { value: "standard", label: "Standard" },
                { value: "vim", label: "Vim" },
                { value: "helix", label: "Helix" },
              ]}
            />{" "}
            <Segmented
              label="File (each keeps its undo)"
              value={edFile}
              onChange={setEdFile}
              options={[
                { value: "pendulum.jl", label: "pendulum.jl" },
                { value: "fit.jl", label: "fit.jl" },
              ]}
            />
          </div>
          <div style={{ height: 250, borderTop: "1px solid var(--line)" }}>
            <Editor
              key={edFile}
              path={edFile}
              states={STATES}
              onChange={(t) => {
                TEXTS[edFile] = t;
              }}
              ariaLabel={edFile}
              language={languageFor(edFile)}
              settings={{ ...DEFAULT_EDITOR_SETTINGS, theme: edTheme, keymap: edKeys }}
              appTheme={shown}
              keys={saveKeys}
              base={JL.replace("0.3", "0.25").replace("using DifferentialEquations\n", "")}
              value={TEXTS[edFile]}
            />
          </div>
          <div style={{ height: 120, borderTop: "1px solid var(--line)" }}>
            <Editor
              key={"toml"}
              ariaLabel="Project.toml"
              language={languageFor("Project.toml")}
              settings={{ ...DEFAULT_EDITOR_SETTINGS, theme: edTheme, keymap: edKeys }}
              appTheme={shown}
              value={'name = "pendulum"\nversion = \n[deps]\nJulixPlot = "6f2a"\n'}
            />
          </div>
          <div style={{ height: 120, borderTop: "1px solid var(--line)" }}>
            {/* read-only (an opened example): the keys above move and select in it, the ones that edit say why not */}
            <Editor
              key={`readonly-${edKeys}`}
              ariaLabel="Project.toml, read-only"
              language={languageFor("Project.toml")}
              settings={{ ...DEFAULT_EDITOR_SETTINGS, theme: edTheme, keymap: edKeys }}
              appTheme={shown}
              readOnly
              value={'name = "pendulum"\nversion = "0.1.0"\n[deps]\nJulixPlot = "6f2a"\n'}
            />
          </div>
        </Panel>
        <Panel name="Preview tabs" count="click: look · double-click or type: keep">
          <DemoPreview settings={{ ...DEFAULT_EDITOR_SETTINGS, theme: edTheme, keymap: edKeys }} appTheme={shown} />
        </Panel>
        <Panel name="Files in contents order" count="ghost rows · drop between rows">
          <DemoContentsOrder />
        </Panel>
        <Panel name="Deep folders" count="the band · ← and Backspace go up · a folder's emoji">
          <div style={{ padding: 8 }}>
            <DemoDeepFolders />
          </div>
        </Panel>
        <Panel name="Joined folders" count="each name a target · ← → between names">
          <div style={{ padding: 8 }}>
            <DemoJoinedRows />
          </div>
        </Panel>
        <Panel name="Julia 1.11.6" count="podman · ready">
          <Tabs
            label="Runtime"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "overview", label: "Overview" },
              { value: "packages", label: "Packages", count: 4 },
              { value: "logs", label: "Logs" },
            ]}
          />
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Key kind="primary" icon="add">
                Add package
              </Key>
              <Key icon="cloud-download">Pull</Key>
              <Key busy>Pulling</Key>
              <Key kind="quiet" icon="output">
                Logs
              </Key>
              <Key kind="danger">Prune</Key>
              <MenuKey
                round
                icon="kebab-vertical"
                label="More"
                menu="Runtime: more"
                items={[
                  { id: "a", label: "Restart", icon: "debug-restart", shortcut: "Ctrl R", run: () => {} },
                  {
                    id: "b",
                    label: "Interrupt",
                    icon: "debug-pause",
                    disabled: true,
                    why: "Nothing is running",
                    run: () => {},
                  },
                  "-",
                  { note: "Kernel 3f2a" },
                ]}
              />
              <MenuKey
                size="sm"
                kind="quiet"
                menu="Show"
                align="end"
                items={[
                  { id: "a", label: "Kernels", checked: true, run: () => {} },
                  { id: "b", label: "Stations", checked: false, run: () => {} },
                ]}
              >
                Show <Icon name="chevron-down" />
              </MenuKey>
              {/* SplitKey: New note's press makes a blank note; its caret has the other ways */}
              <SplitKey
                kind="primary"
                icon="new-file"
                menu="New note"
                onClick={() => show({ title: "A blank note" })}
                items={[
                  { id: "blank", label: "Blank note", shortcut: "Ctrl N", run: () => show({ title: "A blank note" }) },
                  {
                    id: "template",
                    label: "From a template…",
                    meta: "5 templates",
                    run: () => show({ title: "From a template…" }),
                  },
                ]}
              >
                New note
              </SplitKey>
              <SplitKey
                size="sm"
                menu="Run"
                icon="play"
                onClick={() => {}}
                items={[
                  { id: "all", label: "Run all", run: () => {} },
                  { id: "here", label: "Run from here", disabled: true, why: "no cell chosen", run: () => {} },
                ]}
              >
                Run
              </SplitKey>
              <span ref={popKey} style={{ display: "inline-flex" }}>
                <Key kind="quiet" icon="settings-gear" aria-expanded={pop} onClick={() => setPop((p) => !p)}>
                  Popover
                </Key>
              </span>
              {pop && (
                <Popover anchor={popKey} label="Run options" side="above" align="end" onClose={() => setPop(false)}>
                  <div style={{ display: "grid", gap: 8, justifyItems: "start" }}>
                    <Key size="sm" kind="quiet" icon="debug-restart" aria-pressed>
                      Loop the replay
                    </Key>
                    <Key size="sm" kind="quiet">
                      Run settings…
                    </Key>
                  </div>
                </Popover>
              )}
              <Key size="sm" icon="debug-pause">
                Interrupt
              </Key>
              <RemoveKey label="Remove Example" onClick={() => {}} />
            </div>
            <Segmented
              label="Show"
              value={seg}
              onChange={setSeg}
              options={[
                { value: "all", label: "All" },
                { value: "kernels", label: "Kernels" },
                { value: "stations", label: "Stations" },
              ]}
            />
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Switch label="Allow network" checked={on} onChange={setOn} /> Allow network
            </label>
            <div style={{ display: "flex", gap: 24, width: 480 }}>
              <div style={{ flex: 1 }}>
                <Slider label="Speed" ends={["slower", "faster"]} value={speed} onChange={setSpeed} />
              </div>
              <div style={{ flex: 1 }}>
                <Slider label="Read-only" ends={["less", "more"]} value={speed} onChange={setSpeed} readOnly />
              </div>
            </div>
            <label className="well" style={{ width: 280 }}>
              <input defaultValue="Example@0.5" />
              <em>package</em>
            </label>
            {/* a data table (ui.css .table): a selected row, a value in mono; .dense in a card */}
            <table className="table" style={{ border: "1px solid var(--line)", borderRadius: "var(--radius-md)" }}>
              <thead>
                <tr>
                  <th>Package</th>
                  <th>Version</th>
                  <th>Size</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["Example", "0.5.1", "12 MB"],
                  ["JulixPlot", "0.3.0", "48 MB", true],
                  ["DifferentialEquations", "7.15.0", "310 MB"],
                ].map(([n, v, z, sel]) => (
                  <tr key={n as string} aria-selected={sel ? true : undefined}>
                    <td>
                      <b>{n}</b>
                    </td>
                    <td className="mono">{v}</td>
                    <td className="mono">{z}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="table dense mono" style={{ width: 240 }}>
              <thead>
                <tr>
                  <th>t</th>
                  <th>θ</th>
                  <th>ω</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["0.00", "0.600", "0.000"],
                  ["0.05", "0.596", "−0.177"],
                  ["0.10", "0.584", "−0.351"],
                ].map((r) => (
                  <tr key={r[0]}>
                    {r.map((v, i) => (
                      <td key={i}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <Spinner /> <Spinner size={22} />
              {(["paperboat", "simplicial", "articula", "julix", "malachite"] as const).map((a) => (
                <AppMark key={a} app={a} size={40} label={a} />
              ))}
            </div>
            {/* theme scopes (tokens.css .theme-light / .theme-dark): a light and a dark tile side by side, whatever the page's theme */}
            <div style={{ display: "flex", gap: 8 }}>
              {(["theme-light", "theme-dark"] as const).map((t) => (
                <div
                  key={t}
                  className={t}
                  style={{
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                    padding: 8,
                    background: "var(--surface-panel)",
                    border: "1px solid var(--line)",
                    borderRadius: "var(--radius-md)",
                  }}
                >
                  <Key kind="primary" size="sm" icon="play">
                    Run
                  </Key>
                  <Key size="sm">Share</Key>
                  <small style={{ color: "var(--text-muted)" }}>.{t}</small>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Key onClick={() => setDialog(true)}>Open dialog</Key>
              <Key onClick={() => setQuick(true)}>Quick add on a wire</Key>
              <Key onClick={() => setEditing(true)}>Full-window dialog</Key>
              <Key onClick={() => setAsk(rename())}>Rename…</Key>
              <Key onClick={() => setAsk(trash())}>Move to trash…</Key>
              <Key onClick={() => setAsk(named())}>New note from a template…</Key>
              <Key onClick={() => setChoices("stack")}>Tick rows…</Key>
              <Key onClick={() => setChoices("pick")}>Pick a row…</Key>
              <Key onClick={() => setAbout("articula")}>About</Key>
              <Key
                onClick={() =>
                  show({ title: "Pulled julia", detail: "ghcr.io/paperboatlab/julia · 412 MB", state: "done" })
                }
              >
                Toast
              </Key>
              <Key onClick={() => notes.fail(new Error("no network"), "Pull failed")}>Failed toast</Key>
              <Key onClick={() => notes.fail(new Error("the name is taken"))}>Kit toast with Learn more</Key>
              <Key
                onClick={() =>
                  show({
                    title: "This folder is an example",
                    detail: "Copy it to change it",
                    state: "failed",
                    help: helpUrl("julix", "next", "julix.msg.example-locked"),
                  })
                }
              >
                Toast with Learn more
              </Key>
              <Key onClick={() => notes.copy("~/lab/tank-rig/level-loop.psf", "Path")}>Copy path</Key>
              <Key
                onClick={() =>
                  show({
                    title: "Opened level-loop on tank-rig",
                    detail: "found at stations/tank-rig.pst; Save keeps the new place",
                    state: "done",
                    actions: [
                      { label: "Save", run: () => show({ title: "Saved", detail: "level-loop.psf", state: "done" }) },
                    ],
                  })
                }
              >
                Toast with a key
              </Key>
              <Key
                onClick={() =>
                  show({
                    title: "tank-rig is 0.3.0; level-loop was made on 0.2.0",
                    detail: "2 of its changes don't fit the new version",
                    state: "warning",
                    actions: [{ label: "Review", primary: true, run: () => {} }],
                  })
                }
              >
                Warning
              </Key>
              <Key
                onClick={() => {
                  const id = show({ title: "Pulling python", detail: "ghcr.io/paperboatlab/python", state: "working" });
                  setTimeout(
                    () =>
                      show({
                        id,
                        title: "Pulled python",
                        detail: "ghcr.io/paperboatlab/python · 288 MB",
                        state: "done",
                      }),
                    2500,
                  );
                }}
              >
                Working → done
              </Key>
            </div>
            {menu && (
              <div style={{ position: "relative" }}>
                <Menu
                  label="More"
                  onClose={() => setMenu(false)}
                  items={[
                    { id: "a", label: "Restart", icon: "debug-restart", shortcut: "Ctrl R", run: () => {} },
                    {
                      id: "b",
                      label: "Interrupt",
                      icon: "debug-pause",
                      disabled: true,
                      why: "Nothing is running",
                      run: () => {},
                    },
                    "-",
                    { note: "Kernel 3f2a" },
                  ]}
                />
              </div>
            )}
          </div>
        </Panel>
      </main>
      {dialog && (
        <Dialog
          type="question"
          title="Remove Example?"
          tags={["julia"]}
          onClose={() => setDialog(false)}
          actions={
            <>
              <Key onClick={() => setDialog(false)}>Keep</Key>
              <Key kind="confirm-danger">Remove</Key>
            </>
          }
        >
          <p>The project's environment drops it; the packages volume keeps a copy until the next prune.</p>
        </Dialog>
      )}
      {search && (
        <Search
          scopes={["All", "Commands", "Runtimes"]}
          onClose={() => setSearch(false)}
          items={[
            {
              id: "rl",
              label: "runtime list",
              group: "Runtimes",
              icon: "a-runtimes",
              detail: "runtimes",
              scope: "Runtimes",
              run: () => {},
            },
            {
              id: "rp",
              label: "runtime pull",
              group: "Runtimes",
              icon: "cloud-download",
              detail: "<runtime>",
              scope: "Runtimes",
              run: () => {},
            },
            {
              id: "pa",
              label: "package add",
              group: "Packages",
              icon: "add",
              detail: "<runtime> <package>",
              scope: "Commands",
              run: () => {},
            },
            {
              id: "run",
              label: "run",
              group: "Stations",
              icon: "play",
              detail: "<station>",
              scope: "Commands",
              shortcut: "F5",
              disabled: true,
              why: "Needs Simplicial, which isn't installed yet",
              run: () => {},
            },
          ]}
        />
      )}
      {quick && (
        <Search
          at={{ x: 560, y: 200 }}
          placeholder="Insert into R1.n - L1.p…"
          action="insert"
          limit={4}
          onClose={() => setQuick(false)}
          items={["Resistor", "Capacitor", "Inductor", "Ground", "ConstantVoltage", "Diode"].map((label) => ({
            id: label,
            label,
            group: "Parts",
            detail: label === "Ground" ? "Modelica.Electrical.Analog.Basic" : "Modelica.Electrical.Analog",
            run: () => {},
          }))}
          footer={(it) =>
            it &&
            (it.label === "Ground" ? (
              <span className="refused">Ground has one connector: it can't sit in a wire</span>
            ) : (
              `R1.n - ${it.label.toLowerCase()}1.p, ${it.label.toLowerCase()}1.n - L1.p`
            ))
          }
        />
      )}
      {editing && (
        <Dialog
          type="workbench"
          title="icon.png"
          icon={<Icon name="file-media" />}
          aside="Save writes over the file; the original goes to the trash."
          onClose={() => setEditing(false)}
        >
          <ImageEditor
            src="marks/paperboat/icon.png"
            name="icon.png"
            onCancel={() => setEditing(false)}
            onSave={() => setEditing(false)}
          />
        </Dialog>
      )}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
      {choices && <DemoChoices look={choices} onClose={() => setChoices(null)} />}
      <Toasts toasts={toasts} onDismiss={dismiss} />
      {about && (
        <About
          app={about as "articula"}
          role="Acausal physical modelling on OpenModelica"
          version="0.1.0"
          paperboat="0.1.0-alpha.3"
          info="omc 1.24.0 · protocol articula/0 · commit 9938032"
          repo={`paperboatlab/${about}`}
          credits={[
            ["OpenModelica (omc)", "compiles and simulates models", "OSMC-PL / GPL-3.0", "https://openmodelica.org"],
            ["three.js", "the 3D view", "MIT", "https://threejs.org"],
          ]}
          onClose={() => setAbout(null)}
        />
      )}
    </div>
  );
}

// as an app does: the kit's own toasts (Copy path, a failure with the kit's words) link Learn more to the app's docs
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DocsScope docs={{ app: "julix", version: "next" }}>
      <Demo />
    </DocsScope>
  </StrictMode>,
);

/** ChoiceList (paperboat-ui#223) in a Dialog with a foot: ?choices=stack (rows to tick, a note under one), ?choices=pick
 *  (one chosen from groups, with a find well; double-click picks). */
function DemoChoices({ look, onClose }: { look: string; onClose: () => void }) {
  const [ticked, setTicked] = useState(["control", "labnotes"]);
  const [find, setFind] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const flip = (k: string) => setTicked((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  if (look === "pick") {
    const all = [
      { key: "labnotes/run", head: "Run log", sub: "run-log.md", icon: "file" as const, group: "labnotes" },
      { key: "labnotes/fit", head: "Fit report", sub: "fit-report.md", icon: "file" as const, group: "labnotes" },
      { key: "mytools/day", head: "Lab day", sub: "lab-day.md", icon: "file" as const, group: "mytools" },
    ].filter((r) => !find || r.head.toLowerCase().includes(find.toLowerCase()));
    const on = all.find((r) => r.key === chosen) ?? all[0];
    return (
      <Dialog
        type="finder"
        title="New note from a template"
        onClose={onClose}
        foot="3 templates from 2 packages"
        actions={
          <>
            <Key onClick={onClose}>Cancel</Key>
            <Key kind="primary" disabled={!on} onClick={onClose}>
              Next…
            </Key>
          </>
        }
      >
        <ChoiceList
          label="Templates"
          look="pick"
          groupIcon="package"
          rows={all}
          chosen={on?.key ?? null}
          onChoose={setChosen}
          onPick={onClose}
          find={{ value: find, onChange: setFind, label: "Find a template", autoFocus: true, onEnter: onClose }}
        />
      </Dialog>
    );
  }
  return (
    <Dialog
      type="question"
      title="Pump study has its own packages"
      wait
      onClose={onClose}
      foot="Unverified: made by its author"
      actions={
        <>
          <Key onClick={onClose}>Open without them</Key>
          <Key kind="primary" onClick={onClose}>
            Install and open
          </Key>
        </>
      }
    >
      <p>It asks for these, from its own folder. Install the ones you want; the hub opens either way.</p>
      <ChoiceList
        label="Its packages"
        multiple
        rows={[
          {
            key: "control",
            head: "control 0.3.1",
            sub: "a toolkit: blocks lqr, kalman · unverified",
            note: "Native code: it runs as you on this computer.",
          },
          { key: "labnotes", head: "labnotes 1.0.0", sub: "templates · unverified" },
        ]}
        chosen={ticked}
        onChoose={flip}
      />
    </Dialog>
  );
}
