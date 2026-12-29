// The ported parts on one page, light and dark: `npm run demo`, then open demo/parts.html (?toolkits: the package
// window as a guest of a shared hub sees it).
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { MenuBar } from "../src/menus/MenuBar.tsx";
import { MessageList } from "../src/feedback/Messages.tsx";
import { DebugDock, Dock } from "../src/runtimes/Dock.tsx";
import { Key } from "../src/controls/Key.tsx";
import { CommandLine } from "../src/controls/CommandLine.tsx";
import { Banner } from "../src/feedback/Banner.tsx";
import { Icon } from "../src/icons/Icon.tsx";
import { MenuKey, type MenuEntry } from "../src/menus/Menu.tsx";
import { Search, type SearchItem } from "../src/commands/Search.tsx";
import {
  Notch,
  NotchChip,
  NotchError,
  NotchRider,
  NotchSep,
  NotchTime,
  NotchWell,
  useTicker,
  type NotchWellState,
} from "../src/runtimes/Notch.tsx";
import type { NotchPeek } from "../src/runtimes/notchModel.ts";
import {
  FileRail,
  FileTree,
  GoneBanner,
  TrashDialog,
  editUndoLabels,
  fileStepMenu,
  trashMenuItem,
  useFileHistory,
  type FileEntry,
  type FileOps,
  type FileTreeHandle,
  type TrashItem,
} from "../src/files/index.ts";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { HostOnly, PackagePanel, PackageWindow } from "../src/packages/index.ts";
import { ImageInstrument, Instrument, Plot2D, Scope } from "../src/plot/index.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import { GeneralSettings, Settings } from "../src/settings/Settings.tsx";
import { parseSettings } from "../src/workspace/settings.ts";
import { VariableGroup, VariableList, VariableRow } from "../src/values/VariableList.tsx";
import { typeLine, valueText } from "../src/values/variables.ts";
import type { Variable } from "../src/canvas/types.ts";
import type { Command } from "../src/commands/commands.ts";

/** The run notch's parts (paperboat-ui#157): the key at rest as data, a clock that ticks while it runs, a hairline, the
 *  time with its muted unit, a quiet mono text key, and what a narrow room drops (the chip, then the keys' words). With
 *  ?failed, a failure in its place (NotchError, paperboat-ui#225): it keeps 16 characters until the last drop, tight.
 *  With ?theirs, somebody else's run: their disc on the key at rest and riding the line (NotchRider). With
 *  ?well=ready|away|busy|holds, a run that goes to a board: its well in the time's place (NotchWell), its name
 *  dropped after the keys' words. */
function RunNotch({ running, runs, onRun }: { running: boolean; runs: number; onRun: () => void }) {
  const now = useTicker(running);
  const [since, setSince] = useState(0);
  if (running && !since) setSince(now);
  if (!running && since) setSince(0);
  const t = running ? Math.min(6, (now - since) / 1000) : 0;
  const owner = q.has("theirs") ? { name: "Ada", color: 2, label: "Ada’s run" } : undefined;
  const peek: NotchPeek = running
    ? { ring: t / 6, progress: t / 6, text: t.toFixed(1), unit: "s", owner }
    : { icon: "play", progress: 0, text: "Run", owner };
  return (
    <Notch
      label="Run controls"
      openOn={runs}
      avoid={[".canvas-tools"]}
      peek={peek}
      drops={q.has("well") ? ["chip", "words", "names", "tight"] : ["chip", "words", "tight"]}
    >
      <style>
        {'.notch-content[data-drop~="chip"] .demo-chip, .notch-content[data-drop~="words"] .demo-word { display: none; }' +
          ' .notch-content[data-drop~="names"] .pb-notch-well-name { display: none; }' +
          " .demo-line { position: relative; display: block; width: 120px; height: 3px; background: var(--line); }" +
          " .demo-line > i { display: block; height: 100%; background: var(--accent); }"}
      </style>
      <Key kind="primary" icon={running ? "debug-stop" : "play"} aria-label={running ? "Stop" : "Run"} onClick={onRun}>
        <span className="demo-word">{running ? "Stop" : "Run"}</span>
      </Key>
      {q.has("well") ? (
        <DemoWell state={q.get("well") as NotchWellState} />
      ) : q.has("failed") ? (
        <>
          <NotchSep />
          <NotchError title="UndefVarError: `g` not defined in Main" onClick={() => {}}>
            line 12: UndefVarError: `g` not defined in Main
          </NotchError>
        </>
      ) : (
        <>
          <NotchSep />
          <NotchTime value={t.toFixed(1)} unit="/ 6 s" />
          <NotchRider owner={owner} at={t / 6}>
            <span className="demo-line">
              <i style={{ width: `${(t / 6) * 100}%` }} />
            </span>
          </NotchRider>
        </>
      )}
      {!q.has("well") && <NotchSep className="demo-chip" />}
      <NotchChip className="demo-chip" title="Run settings: the solver and the clock step">
        RK45 · dt 0.01 s
      </NotchChip>
      <NotchSep />
      {/* ⋯ floats out of the notch: a disabled item's reason is whole, however little room the notch has (articula#209) */}
      <MenuKey
        kind="quiet"
        round
        icon="kebab-vertical"
        label="More"
        menu="Station and check"
        items={MORE}
        side="above"
        align="end"
        gap={12}
      />
    </Notch>
  );
}

/** What a board's well says in each state, and its key. */
const WELL: Record<NotchWellState, [says: string, key: string]> = {
  ready: ["Ready", "Upload"],
  away: ["Not plugged in", "Upload"],
  busy: ["Building", "Upload"],
  holds: ["Uploaded 20:31", "End it"],
};

function DemoWell({ state }: { state: NotchWellState }) {
  const [says, key] = WELL[state];
  return (
    <NotchWell
      art={
        <svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="currentColor" aria-hidden="true">
          <rect x="3.5" y="2.5" width="17" height="11" rx="1.5" />
          <path d="M1.5 5H6v3.5H1.5zM10 3v2M13 3v2M16 3v2M10 10h7" />
        </svg>
      }
      name="Uno R3"
      title="Arduino Uno R3 on ttyACM0. Opens the target in Run settings"
      onOpen={() => {}}
      state={state}
      says={says}
      progress={state === "busy" ? 0.58 : undefined}
    >
      <Key size="sm" disabled={state === "away" || state === "busy"}>
        {key}
      </Key>
    </NotchWell>
  );
}

const q = new URLSearchParams(location.search);
const FILES: FileEntry[] = [
  { path: "src", name: "src", depth: 0, kind: "folder" },
  { path: "src/pendulum.jl", name: "pendulum.jl", depth: 1, kind: "file", badge: "M" },
  { path: "src/fit.py", name: "fit.py", depth: 1, kind: "file" },
  { path: "data", name: "data", depth: 0, kind: "folder" },
  { path: "data/measured.csv", name: "measured.csv", depth: 1, kind: "file", badge: "U" },
  { path: "data/phase.png", name: "phase.png", depth: 1, kind: "file" },
  { path: "Tank.mo", name: "Tank.mo", depth: 0, kind: "file" },
  { path: "Project.toml", name: "Project.toml", depth: 0, kind: "file" },
  { path: "settings.json", name: "settings.json", depth: 0, kind: "file" },
  { path: "README.md", name: "README.md", depth: 0, kind: "file" },
];
/** Undo in Files (paperboat-ui#205): the tree over a folder in memory. Del moves to the trash with no question, a drag
 *  moves; each says so in a toast with Undo, and Ctrl Z or Ctrl Shift Z in the tree take it back or again (the
 *  mockup's parts 2 and 4). `conflict` (`?conflict`, part 6): after a drag a newcomer takes the old name, so its undo
 *  is refused and nothing changes; a file trashed again after an undo has changed since, so the toast warns. */
function useDemoFiles(show: (n: Parameters<ReturnType<typeof useToasts>["show"]>[0]) => void, conflict = false) {
  const [entries, setEntries] = useState(FILES);
  // Edit › Undo follows the focus (part 3): redrawn when the focus moves
  const [, refocus] = useState(0);
  useEffect(() => {
    const f = () => queueMicrotask(() => refocus((n) => n + 1));
    window.addEventListener("focusin", f);
    return () => window.removeEventListener("focusin", f);
  }, []);
  const [trash] = useState(() => new Map<string, FileEntry[]>());
  const err = (message: string, reason: string) => Object.assign(new Error(message), { reason });
  const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
  const under = (p: string, dir: string) => p === dir || p.startsWith(`${dir}/`);
  // the rows of a path and what is inside it, put at `to` (a folder's depth follows), kept in tree order
  const place = (rows: FileEntry[], from: string, to: string) =>
    rows.map((e) => ({
      ...e,
      path: to + e.path.slice(from.length),
      name: e.path === from ? nameOf(to) : e.name,
      depth: e.depth - (from.split("/").length - to.split("/").length),
    }));
  const sorted = (rows: FileEntry[]) => [...rows].sort((a, b) => a.path.localeCompare(b.path));
  const ops: FileOps = {
    async move(from, to) {
      if (!entries.some((e) => e.path === from)) throw err(`${from} isn't there now`, "missing");
      if (entries.some((e) => e.path === to)) throw err(`${to} is there now`, "taken");
      setEntries((all) =>
        sorted([
          ...all.filter((e) => !under(e.path, from)),
          ...place(
            all.filter((e) => under(e.path, from)),
            from,
            to,
          ),
        ]),
      );
    },
    async trash(path, expect) {
      const id = `t${trash.size + 1}${Date.now()}`;
      trash.set(
        id,
        entries.filter((e) => under(e.path, path)),
      );
      setEntries((all) => all.filter((e) => !under(e.path, path)));
      return { id, path, changed: conflict && expect !== undefined };
    },
    async restore(id, to) {
      const rows = trash.get(id);
      if (!rows) throw err("it isn't in the trash any more", "trash-gone");
      trash.delete(id);
      setEntries((all) => sorted([...all, ...place(rows, rows[0].path, to)]));
      return { path: to, expect: "restored" };
    },
  };
  const files = useFileHistory(ops, { show });
  const actions = {
    onDelete: (e: FileEntry) => {
      void ops.trash(e.path).then((r) => show(files.toast(files.record({ kind: "trash", items: [r] }))));
    },
    onMove: (src: FileEntry, target?: FileEntry) => {
      const to = target ? `${target.path}/${src.name}` : src.name;
      void ops.move(src.path, to).then(() => {
        show(files.toast(files.record({ kind: "move", items: [{ from: src.path, to }] })));
        if (conflict) setEntries((all) => sorted([...all, { ...src, badge: "A" }])); // a newcomer with the old name
      });
    },
    onUndo: () => {
      void files.undo();
    },
    onRedo: () => {
      void files.redo();
    },
  };
  return { entries, actions, files };
}
/** Edit › Undo and Redo, named as the focus says (part 3): the file step in Files, typing in an editor. */
function editCommands(files: ReturnType<typeof useFileHistory>): Command[] {
  const l = editUndoLabels(files);
  return [
    {
      id: "undo",
      label: l.undo,
      menu: "edit",
      group: "undo",
      shortcut: "Ctrl Z",
      ...(l.files && !files.canUndo ? { enabled: false, why: "nothing to undo in Files" } : {}),
      run: () => {
        if (l.files) void files.undo();
      },
    },
    {
      id: "redo",
      label: l.redo,
      menu: "edit",
      group: "undo",
      shortcut: "Ctrl Shift Z",
      ...(l.files && !files.canRedo ? { enabled: false, why: "nothing to redo in Files" } : {}),
      run: () => {
        if (l.files) void files.redo();
      },
    },
  ];
}

/** The line over a file that is gone (paperboat-ui#826): parts.html?gone. In the trash (a Restore that can't work
 *  says why), deleted, and a shared hub's page before it has joined, which has no text to save. */
function DemoGone() {
  const [why, setWhy] = useState("");
  const none = () => {};
  return (
    <div style={{ display: "grid", gap: 8, minHeight: 0, overflow: "auto" }}>
      <GoneBanner
        onRestore={() => setWhy("Could not restore it. Use Save as.")}
        onSaveAs={none}
        onDownload={none}
        why={why}
      />
      <GoneBanner onSaveAs={none} onDownload={none} />
      <GoneBanner />
    </div>
  );
}

/** A command for a terminal (CommandLine): with what stands before it, a long one that wraps, and in a line whose
 *  Copy is among its keys: parts.html?command. */
function DemoCommand() {
  return (
    <div style={{ display: "grid", gap: 8, maxWidth: 520 }}>
      <CommandLine lead="In a terminal" command="paperboat pack stations/furuta-rig" />
      <CommandLine command="paperboat pack stations/furuta-rig --board nucleo-f446re --port /dev/ttyACM0 --output dist/furuta-rig-0.1.0.pst" />
      <Banner icon="error" keys={<Key size="sm">Copy</Key>}>
        This computer can't open the board's port.
        <CommandLine command="sudo usermod -aG dialout $USER" copy={false} />
      </Banner>
    </div>
  );
}

/** The trash (paperboat-ui#205), as Julix or Articula opens it from Files › ⋯ › Trash (n)… (TrashDialog, paperboat-ui#220):
 *  parts.html?trash. */
const TRASHED: TrashItem[] = [
  { id: "1", path: "data/data.csv", kind: "file", time: new Date(Date.now() - 20_000).toISOString(), actor: "Julix" },
  {
    id: "2",
    path: "src/old-fit.jl",
    kind: "file",
    time: new Date(Date.now() - 2 * 3600_000).toISOString(),
    actor: "Julix",
  },
  { id: "3", path: "draft.md", kind: "file", time: "2026-12-03T09:00:00Z", actor: "Malachite" },
];
function DemoTrash({
  list,
  setList,
  onClose,
}: {
  list: TrashItem[];
  setList: (f: (l: TrashItem[]) => TrashItem[]) => void;
  onClose: () => void;
}) {
  const drop = (t: TrashItem) => setList((l) => l.filter((x) => x.id !== t.id));
  return (
    <TrashDialog
      list={list}
      where="~/fitting"
      keep={30 * 86400_000}
      onRestore={drop}
      onDelete={drop}
      onEmpty={() => setList(() => [])}
      onClose={onClose}
    />
  );
}

const t = Array.from({ length: 401 }, (_, i) => i * 0.05);
// The Scope in lanes, one per unit: a cart-pole's angle (rad) and force (N).
const th = t.map((s) => 0.2 * Math.exp(-1.3 * s) * Math.cos(3.6 * s));
/** A frame as a run sends one, an image's data URL: a puck on the table, for the Image face. */
const PUCK = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#1e3a5f"/><rect x="6" y="6" width="308" height="168" fill="none" stroke="#cbd5e1" stroke-width="4"/><circle cx="196" cy="74" r="14" fill="#ef4444"/><path d="M196 56v36M178 74h36" stroke="#22c55e" stroke-width="2"/></svg>')}`;
const SCOPE = [
  { id: "a", label: "cart.θ", unit: "rad", buf: { times: t, values: th } },
  { id: "b", label: "sat.y", unit: "N", buf: { times: t, values: th.map((v) => Math.max(-20, Math.min(20, 90 * v))) } },
];
const VARS: Variable[] = [
  { name: "kp_theta", type: "number", value: 40, group: "pid", tunable: true },
  { name: "kd_theta", type: "number", expr: "kp_theta / 5", group: "pid" },
  { name: "damping", type: "number", value: 0.4, unit: "N·s/rad", group: "plant" },
  { name: "mode", type: "enum", value: "swing", options: ["swing", "hold"], group: "plant" },
  { name: "K", type: "matrix", value: "1 0; 0 1", source: "mx", group: "Julix" },
];
const COMMANDS: Command[] = [
  { id: "new", label: "New file", menu: "file", group: "a", shortcut: "Ctrl N", run: () => {} },
  { id: "open", label: "Open…", menu: "file", group: "a", shortcut: "Ctrl O", run: () => {} },
  {
    id: "save",
    label: "Save",
    menu: "file",
    group: "b",
    shortcut: "Ctrl S",
    enabled: false,
    why: "Nothing changed",
    run: () => {},
  },
  { id: "light", label: "Light", menu: "view", group: "theme", checked: false, run: () => {} },
  { id: "dark", label: "Dark", menu: "view", group: "theme", checked: false, run: () => {} },
  { id: "system", label: "System", menu: "view", group: "theme", checked: true, run: () => {} },
];

const WHY = "add a public parameter or an input/output first";
const MORE: MenuEntry[] = [
  { id: "export", label: "Export station…", disabled: true, why: WHY, run: () => {} },
  { id: "start", label: "Start in Simplicial", disabled: true, why: WHY, run: () => {} },
  "-",
  { id: "check", label: "Check model", shortcut: "Ctrl Shift C", run: () => {} },
];
/** Quick add's rows (articula#208): a class's long package path ends in "…" inside the box. */
const PARTS: SearchItem[] = [
  "Modelica.Electrical.Analog.Basic.Resistor",
  "Modelica.Thermal.HeatTransfer.Components.ConvectiveResistor",
  "Modelica.Electrical.Spice3.Semiconductors.ModelcardRESISTOR",
  "Modelica.Electrical.QuasiStatic.SinglePhase.Basic.Resistor",
].map((n) => {
  const dot = n.lastIndexOf(".");
  return { id: n, label: n.slice(dot + 1), detail: n.slice(0, dot), group: "Parts", run: () => {} };
});

/** Settings › General (?settings, or View › Settings…). */
function DemoToolkits({ onClose }: { onClose: () => void }) {
  return (
    <PackageWindow title="Toolkits" tags={["engine 0.14.1"]} onClose={onClose}>
      <HostOnly why="Only the host can install or remove toolkits, or restart the station." off>
        <PackagePanel
          noun="toolkit"
          busy=""
          runtime={{ title: "Simplicial engine", tag: "0.14.1", hint: "Toolkits build against this engine." }}
          environment={{ packages: [{ name: "control", version: "0.3.1" }], remove: () => {} }}
          registry={{ title: "GitHub", items: [], add: () => {} }}
        />
      </HostOnly>
    </PackageWindow>
  );
}

function DemoSettings({ theme, onClose }: { theme: Theme; onClose: () => void }) {
  const [settings, setSettings] = useState(() => parseSettings({ theme }));
  const set = (key: string, value: unknown) => setSettings((s) => parseSettings({ ...s, [key]: value }));
  return (
    <Settings
      app="Demo"
      onClose={onClose}
      pages={[
        {
          id: "general",
          label: "General",
          icon: "settings-gear",
          body: <GeneralSettings settings={settings} set={set} />,
        },
      ]}
    />
  );
}

const OUTDATED = {
  background: "var(--outdated-bg)",
  color: "var(--outdated-ink)",
  boxShadow: "none",
  fontFamily: "var(--font-mono)",
};

function Parts() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const [active, setActive] = useState("src/pendulum.jl");
  const { toasts, show, dismiss } = useToasts();
  const demoFiles = useDemoFiles(show, q.get("conflict") !== null);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(true);
  const [runs, setRuns] = useState(0);
  const [openVar, setOpenVar] = useState<string | null>("kd_theta");
  const [adding, setAdding] = useState(q.get("add") !== null);
  const [chosen, setChosen] = useState(0);
  const tree = useRef<FileTreeHandle>(null);
  const [trashed, setTrashed] = useState(TRASHED);
  const [trashOpen, setTrashOpen] = useState(q.has("trash"));
  const [settingsOpen, setSettingsOpen] = useState(q.has("settings"));
  const [toolkitsOpen, setToolkitsOpen] = useState(q.has("toolkits"));
  // the filter (Important files only): ?filter opens with it on, to see the mark on ⋯ and the chip
  const [important, setImportant] = useState(q.has("filter"));
  const shownFiles = important
    ? demoFiles.entries.filter((e) => e.kind === "folder" || /\.(jl|md)$/.test(e.path))
    : demoFiles.entries;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "260px 1fr",
        gridTemplateRows: "44px 1fr",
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
          flexDirection: "row",
          alignItems: "center",
          padding: "0 6px",
          overflow: "visible",
          zIndex: 5,
        }}
      >
        <MenuBar
          commands={[
            ...COMMANDS,
            ...editCommands(demoFiles.files),
            { id: "settings", label: "Settings…", menu: "file", group: "c", run: () => setSettingsOpen(true) },
          ]}
          menus={[
            { id: "file", label: "File" },
            { id: "edit", label: "Edit" },
            { id: "view", label: "View" },
          ]}
          groupTitles={{ theme: "Theme" }}
        />
        {/* an app's own pair in the workspace well's shape, its second part in the outdated roles (the Launcher's) */}
        <span className="well-pair" style={{ marginLeft: "auto" }}>
          <button type="button" className="well-part">
            release
          </button>
          <button type="button" className="well-part" style={OUTDATED}>
            0.12.1 <Icon name="refresh" />
          </button>
        </span>
      </header>
      <div className="panel">
        {settingsOpen && <DemoSettings theme={theme} onClose={() => setSettingsOpen(false)} />}
        {toolkitsOpen && <DemoToolkits onClose={() => setToolkitsOpen(false)} />}
        {trashOpen && <DemoTrash list={trashed} setList={setTrashed} onClose={() => setTrashOpen(false)} />}
        <FileRail
          label="Files"
          tabs={["files", "outline"]}
          tab="files"
          name="pendulum"
          actions={[
            { id: "new-file", label: "New file", shortcut: "Ctrl N", run: () => show({ title: "New file" }) },
            { id: "new-folder", label: "New folder", run: () => show({ title: "New folder" }) },
            ...fileStepMenu(demoFiles.files),
            "-",
            trashMenuItem(trashed.length, () => setTrashOpen(true)),
          ]}
          filter={{ label: "Important files only", on: important, toggle: () => setImportant((on) => !on) }}
          collapseAll={() => tree.current?.collapseAll()}
          foot={
            <span>
              {chosen ? `${chosen} chosen` : `${shownFiles.filter((e) => e.kind === "file").length} files`} · Del, drag,
              Ctrl Z, Shift or Ctrl click
            </span>
          }
          tree={
            <FileTree
              ref={tree}
              entries={shownFiles}
              active={active}
              actions={{ onOpen: (e) => setActive(e.path), ...demoFiles.actions }}
              onSelect={(c) => setChosen(c.length)}
              ariaLabel="Files"
            />
          }
        />
      </div>
      <div style={{ display: "grid", gridTemplateRows: "1fr 170px 230px 300px", gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ padding: 12, position: "relative" }}>
          {q.has("command") ? (
            <DemoCommand />
          ) : q.has("gone") ? (
            <DemoGone />
          ) : (
            <>
              <Dock
                canRun
                running={running}
                status={running ? "running" : undefined}
                statusText="running 3.2 / 10 s"
                onRun={() => setRunning(true)}
                onCancel={() => setRunning(false)}
              />
              <Plot2D
                title="θ, simulated and measured"
                series={[
                  { x: t, y: t.map((s) => 0.6 * Math.exp(-0.15 * s) * Math.cos(2.08 * s)), label: "θ simulated" },
                  { x: t, y: t.map((s) => 0.6 * Math.exp(-0.17 * s) * Math.cos(2.11 * s + 0.03)), label: "θ measured" },
                ]}
                axes={{ xlabel: "t [s]", ylabel: "θ [rad]", grid: true } as never}
              />
            </>
          )}
        </div>
        {/* the notch: the frame (its surface round the bay) rising through the bay's edge; hover, Tab to it or Ctrl . */}
        <div
          style={{
            display: "flex",
            minHeight: 0,
            padding: "0 0 14px",
            background: "var(--surface-panel)",
            borderRadius: 12,
          }}
        >
          <div className="bay" style={{ flex: 1, display: "flex", position: "relative" }}>
            <div className="panel" style={{ flex: 1, padding: 12, position: "relative" }}>
              <span
                className="canvas-tools"
                style={{ position: "absolute", left: 12, bottom: 12, display: "flex", gap: 4 }}
              >
                <Key size="sm">−</Key>
                <Key size="sm">+</Key>
                <Key size="sm" onClick={() => setAdding(true)}>
                  Add a part… /
                </Key>
              </span>
              {adding && (
                <Search
                  items={PARTS}
                  at={{ x: 420, y: 160 }}
                  limit={12}
                  action="add"
                  placeholder="Add a part…"
                  onClose={() => setAdding(false)}
                />
              )}
            </div>
            <RunNotch
              running={running}
              runs={runs}
              onRun={() => {
                setRunning(!running);
                if (!running) setRuns(runs + 1);
              }}
            />
          </div>
        </div>
        <div className="panel" style={{ padding: 12, position: "relative" }}>
          <DebugDock
            paused={paused}
            where="fit.jl:12 · in solve"
            onContinue={() => setPaused(false)}
            onPause={() => setPaused(true)}
            onStepOver={() => {}}
            onStepInto={() => {}}
            onStepOut={() => {}}
            onStop={() => setPaused(true)}
          />
          <MessageList
            messages={[
              { level: "error", text: "Variable g not found in scope Tank.", file: "Tank.mo", line: 12, column: 5 },
              {
                level: "warning",
                text: "Parameter c has no value, and is fixed during initialization (fixed=true), using available start value (start=0.3).",
                file: "Tank.mo",
                line: 4,
              },
              { level: "info", text: "Check of Tank completed successfully." },
            ]}
            selected={null}
          />
        </div>
        <div
          className="panel"
          style={{ padding: 12, display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 260px", gap: 12 }}
        >
          <Scope name="scope" channels={SCOPE} version={0} live={false} settings={{}} />
          <Instrument name="x" detail="cart position" value="0.470 m">
            <span
              style={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                font: "30px var(--font-mono)",
              }}
            >
              0.47
            </span>
          </Instrument>
          <Instrument name="θ" detail="pole" value="–" idle hint="No run yet · Run (Ctrl R)" />
          <ImageInstrument name="view-result" detail="centroid-1.image" src={PUCK} />
          <VariableList>
            {["pid", "plant", "Julix"].map((g) => (
              <VariableGroup key={g} title={g}>
                {VARS.filter((v) => v.group === g).map((v) => (
                  <VariableRow
                    key={v.name}
                    name={v.name}
                    type={typeLine(v)}
                    value={valueText(v.expr ? 8 : v.value, v.type)}
                    live={v.source === "mx"}
                    open={openVar === v.name}
                    onOpen={() => setOpenVar(openVar === v.name ? null : v.name)}
                    error={v.name === "mode" ? "unknown option" : undefined}
                  >
                    <small style={{ color: "var(--text-muted)" }}>1 use: pid.kd</small>
                  </VariableRow>
                ))}
              </VariableGroup>
            ))}
          </VariableList>
        </div>
      </div>
      <Toasts toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Parts />
  </StrictMode>,
);
