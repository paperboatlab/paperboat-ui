// The one file workflow and the hub parts: `npm run demo`, then open demo/hub.html
// (?show=ask|open|save|nothub|unsaved|changed|path|gone, ?ws=folder|hub, ?hubonly, ?nohubs, ?shell, ?theme=dark; the
// well's forms: ?files makes the name Files and the glyph the menu's key, ?ws=hub&guest is a shared hub's page in a
// browser). A hub on a server is hubServer.tsx: ?people, ?people=guest.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { MenuBar } from "../src/menus/MenuBar.tsx";
import { useShortcuts } from "../src/commands/commands.ts";
import { useTheme, type Theme } from "../src/theme/theme.tsx";
import { ServerHub } from "./hubServer.tsx";
import type { FileEntry } from "../src/files/index.ts";
import {
  HubButton,
  HubHead,
  HubOverview,
  HubSettings,
  HubStats,
  HubWindow,
  OpenFile,
  OpenHubSettings,
  SaveFile,
  type Hub,
  type HubFileTypeCounts,
  type HubRecentModification,
  type HubSettingsValues,
  type RecentHubItem,
} from "../src/hub/index.ts";
import {
  AccessEnded,
  addRecent,
  AskOpen,
  baseName,
  ChangedOnDisk,
  eventStream,
  fileMenu,
  NotAHub,
  parseRecent,
  recentFor,
  recentMenu,
  ServerGone,
  Start,
  TypedPath,
  Unsaved,
  useOpening,
  WorkspaceWell,
  type RecentEntry,
  type Workspace,
} from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
if (q.has("shell"))
  (window as { paperboatShell?: unknown }).paperboatShell = {
    pickFile: async () => "/home/me/projects/tank-level/identify.jl",
    pickFolder: async () => "/home/me/projects/tank-level",
    pickSave: async () => null,
    reveal: (p: string) => alert(`reveal ${p}`),
  };
const HOME = "/home/me";
/** On this computer or a cloud: the ones with a Settings pane. */
const HUBS: Parameters<typeof HubSettings>[0]["hub"][] = [
  { id: "1", name: "tank-lab", place: "local", path: "~/hubs/tank-lab" },
  {
    id: "2",
    name: "pump-rig",
    place: "google-drive",
    path: "My Drive/Paperboat/pump-rig",
    sync: { state: "syncing", text: "syncing 3 files" },
  },
  { id: "3", name: "old-rig", place: "local", path: "~/hubs/old-rig", missing: true },
  // listed but not usable, with the folder there: no hub settings, and a hub.toml that can't be read
  { id: "4", name: "plain-folder", place: "local", path: "~/projects/plain-folder", missing: true, notHub: true },
  {
    id: "5",
    name: "broken-rig",
    place: "local",
    path: "~/hubs/broken-rig",
    missing: true,
    problem: "hub.toml: line 3: expected a key",
  },
];
const E = (path: string, kind: "file" | "folder" = "file", more: Partial<FileEntry> = {}): FileEntry => ({
  path,
  name: path.split("/").pop()!,
  depth: path.split("/").length - 1,
  kind,
  ...more,
});
const FILES = [
  E(".paperboat", "folder"),
  E(".paperboat/hub.toml"),
  E("notes", "folder"),
  E("notes/step.md"),
  E("notes/pump-limits.psf", "file", { parent: "stations/tank-rig.pst" }),
  E("stations", "folder"),
  E("stations/tank-rig.pst", "file", { badge: "0.2.0" }),
  E("stations/pendulum.pst", "file", { badge: "0.3.1" }),
  E("flows", "folder"),
  // a file that brings its time and size: Open says both
  E("flows/level-loop.psf", "file", { parent: "stations/tank-rig.pst", modifiedAt: Date.now() - 600_000, size: 2140 }),
  E("flows/step-test.psf", "file", {
    parent: "stations/tank-rig.pst",
    modifiedAt: "2026-12-15T17:34:00",
    size: 18_432,
  }),
  E("flows/swing-up.psf", "file", { parent: "stations/pendulum.pst" }),
  E("flows/old-sweep.psf", "file", { parent: null, warn: "pump-rig 0.1.0 not found" }),
];
const list = async () => FILES;
const NOW = Date.now() / 1000;
const DEMO_NOW = new Date("2026-12-21T16:00:00Z");
const OVERVIEW_COUNTS: HubFileTypeCounts = { notes: 24, models: 9, runs: 16, media: 7, others: 4 };
const PARTIAL_COUNTS: HubFileTypeCounts = { notes: 12, models: 0, runs: 5, media: 0, others: 0 };
const SINGLE_CATEGORY_COUNTS: HubFileTypeCounts = { notes: 0, models: 18, runs: 0, media: 0, others: 0 };
const EMPTY_COUNTS: HubFileTypeCounts = { notes: 0, models: 0, runs: 0, media: 0, others: 0 };
const OVERVIEW_RECENT: HubRecentModification[] = [
  { path: "notes/overview.md", modifiedAt: new Date("2026-12-21T15:42:00Z") },
  { path: "archive/2025/notes/overview.md", modifiedAt: new Date("2026-12-21T14:15:00Z") },
  {
    path: "very/long/nested/department/thermal-rig/simulations/pump-sweep/results-v14.pbr",
    modifiedAt: new Date("2026-12-20T18:30:00Z"),
    container: "results",
  },
  { path: "models/tank-rig.mo", modifiedAt: new Date("2026-12-19T11:20:00Z") },
  { path: "media/valve-diagram.png", modifiedAt: new Date("2026-12-18T09:05:00Z") },
  // another year says the year
  { path: "notes/year-review.md", modifiedAt: new Date("2025-12-18T10:00:00Z") },
];
// as an app may hand them over: oldest first, and one file twice. The card lists each file once at its latest
// change, the newest first.
const OVERVIEW_RECENT_RAW: HubRecentModification[] = [
  { path: "notes/overview.md", modifiedAt: new Date("2026-12-17T08:00:00Z") },
  ...[...OVERVIEW_RECENT].reverse(),
];
// a name longer than any slot the bar gives the pill: it ends in an ellipsis, the whole name stays in the tooltip
const LONG_NAME_HUB: Hub = {
  id: "l9",
  name: "thermal-rig-pump-characterisation-campaign-winter-2026-bravo",
  place: "local",
  path: "~/hubs/thermal-rig",
};
const REMOTE_HUBS: Hub[] = [
  {
    id: "r1",
    name: "lab-cluster",
    place: "remote",
    path: "hub.example.org:4100/tank-lab",
    address: "hub.example.org:4100",
    remoteStatus: "available",
  },
  {
    id: "r2",
    name: "rig-telemetry",
    place: "remote",
    path: "telemetry.internal.example.org:8443",
    address: "telemetry.internal.example.org:8443",
    remoteStatus: "connecting",
  },
  {
    id: "r3",
    name: "edge-node",
    place: "remote",
    path: "edge-node.example.org:4100",
    address: "edge-node.example.org:4100",
    remoteStatus: "unavailable",
  },
];
const RECENT_HUB_ITEMS: RecentHubItem[] = [
  { id: "1", name: "tank-lab", place: "local", path: "~/hubs/tank-lab", connectedAt: new Date("2026-12-21T15:30:00Z") },
  {
    id: "r1",
    name: "lab-cluster",
    place: "remote",
    address: "hub.example.org:4100",
    connectedAt: new Date("2026-12-20T10:15:00Z"),
  },
  {
    id: "2",
    name: "pump-rig",
    place: "google-drive",
    path: "My Drive/Paperboat/pump-rig",
    connectedAt: new Date("2026-12-18T08:00:00Z"),
  },
];
let RECENT = parseRecent(null);
for (const e of [
  R("hub", "/home/me/hubs/pump-rig", 3 * 86400),
  R("folder", "/home/me/projects/pendulum", 86400 + 60),
  R("file", "/home/me/hubs/tank-lab/flows/step-test.psf", 86400 + 30),
  R("hub", "/home/me/hubs/tank-lab", 5000),
  R("file", "/home/me/projects/tank-level/level-loop.psf", 7200),
  R("folder", "/home/me/projects/tank-level", 7100),
])
  RECENT = addRecent(RECENT, e);
/** What a shared hub's `overview` route answers, for its page's own window. */
const SHARED_DATA = {
  holds: { notes: 24, runs: 16, models: 9, files: 60, bytes: 2_600_000 },
  fileTypes: OVERVIEW_COUNTS,
  recent: OVERVIEW_RECENT,
};
function R(kind: RecentEntry["kind"], path: string, ago: number): RecentEntry {
  return { kind, path, at: NOW - ago, app: "simplicial", hub: kind === "hub" ? path : undefined };
}

const FOLDER: Workspace = { kind: "folder", root: "/home/me/projects/tank-level", name: "tank-level" };
const inHub = (h: Hub): Workspace => ({ kind: "hub", root: `/home/me/hubs/${h.name}`, name: h.name, hub: h.id });

function Demo() {
  const [theme] = useState<Theme>((q.get("theme") as Theme) || "light");
  useTheme(theme);
  const hubOnly = q.has("hubonly"),
    hubs = !q.has("nohubs");
  const [ws, setWs] = useState<Workspace | null>(
    q.get("ws") === "hub" ? inHub(HUBS[0]) : q.get("ws") === "folder" || hubOnly ? FOLDER : null,
  );
  const [file, setFile] = useState(!!ws);
  const guest = q.has("guest"),
    files = q.has("files") || guest;
  const [show, setShow] = useState(q.get("show") ?? "");
  const [vals, setVals] = useState<HubSettingsValues>({
    author: "lab",
    keep: "1y",
    ignore: ".paperboat/out/ *.tmp",
    sync: true,
  });
  const [said, say] = useState("");
  const hub = ws?.kind === "hub" ? HUBS.find((h) => h.id === ws.hub) : undefined;
  // ?slow=<ms>: an open takes that long (?fail: then fails), with what it does past 2 s and Cancel
  const opener = useOpening(),
    slow = Number(q.get("slow") ?? 0);
  const opened = (what: { name: string; path?: string; hub?: string }, then: () => void) => {
    let stop = () => {};
    opener
      .open(
        { ...what, onCancel: () => stop() },
        () =>
          new Promise<void>((ok, no) => {
            const t = setTimeout(() => (q.has("fail") ? no(new Error("can't read .paperboat/hub.toml")) : ok()), slow);
            const d = setTimeout(() => opener.detail("Indexing 4 812 files"), 2000);
            stop = () => {
              clearTimeout(t);
              clearTimeout(d);
              no(new Error("cancelled"));
            };
          }),
      )
      .then(then, (e) => say(String(e.message)));
  };
  const open = (e: RecentEntry) =>
    opened({ name: baseName(e.path), path: e.path }, () => {
      say(`open ${e.kind} ${e.path}`);
      if (e.kind !== "file") setWs(e.kind === "hub" ? inHub(HUBS[0]) : FOLDER);
      setFile(e.kind === "file");
    });
  // an app asks the Launcher for its Hubs window (hubsWindow); the demo has no Launcher
  const showHubs = () => say("the Launcher's Hubs window");
  const recent = recentMenu(recentFor(RECENT, "simplicial", { hubs }), open, () => say("clear recent"));
  const openFile = () => setShow(ws?.kind === "hub" ? "open" : hubs ? "ask" : "path");
  const commands = fileMenu({
    noun: "flow",
    workspace: ws,
    file,
    hubs,
    hubOnly,
    recent,
    onNew: () => {
      setFile(true);
      say("new flow");
    },
    onOpenFile: openFile,
    onOpenFolder: () => setShow(hubOnly ? "nothub" : "path"),
    onConnect: showHubs,
    onSave: () => say("save"),
    onSaveAs: () => setShow(ws?.kind === "hub" ? "save" : ""),
    onCloseFile: () => setShow("unsaved"),
    onCloseWorkspace: () => setShow("unsaved-ws"),
    onSettings: () => say("settings"),
  });
  useShortcuts(commands);
  return (
    <div
      className="frame"
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        color: "var(--text)",
        font: "13px var(--font-sans)",
      }}
    >
      <header style={{ display: "flex", alignItems: "center", gap: 16, padding: "0 12px", height: 52 }}>
        <b style={{ font: "600 17px var(--font-brand)" }}>Simplicial</b>
        <MenuBar commands={commands} menus={[{ id: "file", label: "File" }]} />
        {ws && (
          <WorkspaceWell
            workspace={guest ? { ...ws, root: ws.name } : ws}
            home={HOME}
            recent={recent}
            hubs={hubs && !guest ? HUBS : []}
            onOpenFolder={() => setShow("path")}
            onClose={guest ? undefined : () => setShow("unsaved-ws")}
            onFiles={files ? () => say("files") : undefined}
            opening={opener.opening}
            onSignOut={guest ? () => say("sign out") : undefined}
            hubData={guest ? async () => SHARED_DATA : undefined}
          />
        )}
        <span style={{ marginLeft: "auto", font: "12px var(--font-mono)", color: "var(--text-muted)" }}>{said}</span>
        {["overview", "open", "save", "ask", "nothub", "path", "ended", "taken out"].map((s) => (
          <button key={s} className="key sm" onClick={() => setShow(s)}>
            {s}
          </button>
        ))}
        <button className="key sm" onClick={replaceServer}>
          gone
        </button>
      </header>
      <main className="bay" style={{ flex: 1, margin: "0 12px 12px", display: "flex" }}>
        <div className="panel" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "auto" }}>
          {show === "overview" ? (
            <OverviewShowcase onSay={say} />
          ) : !ws ? (
            <Start
              app={hubOnly ? "Malachite" : "Simplicial"}
              noun="flow"
              nouns="flows and stations"
              hubs={hubs}
              hubOnly={hubOnly}
              recent={RECENT.recent}
              home={HOME}
              opening={opener.opening}
              onOpenFolder={() => setShow(hubOnly ? "nothub" : "path")}
              onOpenFile={openFile}
              onNew={() => say("new flow")}
              onConnect={showHubs}
              onNewHub={() => say("new hub")}
              onRecent={open}
              onDrop={() => say("dropped")}
            />
          ) : (
            <div style={{ padding: 24, width: "100%", maxWidth: 960, display: "grid", gap: 24 }}>
              <HubSettings
                hub={hub ?? HUBS[0]}
                values={vals}
                account="you@example.com"
                commands={q.has("cli")}
                onSet={(k, v) => {
                  setVals({ ...vals, [k]: v });
                  say(`hub config ${k} ${v}`);
                }}
                onRename={() => say("rename")}
                onMove={() => say("move")}
                onRemove={() => say("remove")}
              />
              <OverviewShowcase onSay={say} />
            </div>
          )}
        </div>
      </main>
      {show === "ask" && (
        <AskOpen
          what="a flow or a station"
          types={["psf", "pst"]}
          hubs={HUBS.length}
          onLocal={() => setShow("path")}
          onConnect={showHubs}
          onClose={() => setShow("")}
        />
      )}
      {show === "open" && (
        <OpenFile
          what="a flow or a station"
          types={["psf", "pst"]}
          hub={hub ?? HUBS[0]}
          list={list}
          byParent={{ label: "By station", orphans: "No station" }}
          describe={(e) => (
            <small>{e.name.endsWith(".psf") ? "Simplicial flow · 14 blocks" : "Simplicial station"}</small>
          )}
          onOpen={(p) => {
            setShow("");
            setFile(true);
            say(`opened ${p}`);
          }}
          onClose={() => setShow("")}
        />
      )}
      {show === "save" && (
        <SaveFile
          what="the flow"
          types={["psf", "pst"]}
          name="level-loop-v2"
          hub={hub ?? HUBS[0]}
          list={list}
          onSave={(p) => {
            setShow("");
            say(`saved ${p}`);
          }}
          onClose={() => setShow("")}
        />
      )}
      {show === "nothub" && (
        <NotAHub
          name="tank-level"
          onMake={() => {
            setWs(inHub(HUBS[0]));
            setShow("");
          }}
          onOpenHub={showHubs}
          onClose={() => setShow("")}
        />
      )}
      {(show === "unsaved" || show === "unsaved-ws") && (
        <Unsaved
          name="level-loop.psf"
          closing={show === "unsaved-ws" ? (ws?.kind === "hub" ? "the hub" : "the folder") : undefined}
          onSave={() => {
            say("saved");
            setFile(false);
            if (show === "unsaved-ws") setWs(null);
            setShow("");
          }}
          onDiscard={() => {
            setFile(false);
            if (show === "unsaved-ws") setWs(null);
            setShow("");
          }}
          onClose={() => setShow("")}
        />
      )}
      {show === "changed" && (
        <ChangedOnDisk
          name="level-loop.psf"
          onLoad={() => setShow("")}
          onKeep={() => setShow("")}
          onNotNow={() => setShow("")}
        >
          It was changed outside Simplicial while it has unsaved changes here. Load from disk drops yours; Keep mine
          saves yours over it. Not now saves neither: Simplicial asks again when you save.
        </ChangedOnDisk>
      )}
      {(show === "ended" || show === "taken out") && (
        <AccessEnded by={show === "taken out" ? "Alex" : undefined} onClose={() => setShow("")} />
      )}
      <ServerGone app={hubOnly ? "Malachite" : "Simplicial"} url={DEMO_EVENTS} />
      {show === "path" && (
        <TypedPath
          title="Open folder"
          onOpen={(p) => {
            setWs({ kind: "folder", root: p, name: p.split("/").pop()! });
            setShow("");
          }}
          onClose={() => setShow("")}
        />
      )}
    </div>
  );
}
// ServerGone: the page's stream (its socket here a stand-in) hears its server, then another on its port
const DEMO_EVENTS = "/demo-events";
function replaceServer() {
  const real = window.WebSocket;
  let socket: { onmessage: ((m: { data: string }) => void) | null } | undefined;
  (window as { WebSocket: unknown }).WebSocket = class {
    onmessage = null;
    constructor() {
      socket = this;
    }
    close() {}
  };
  eventStream(DEMO_EVENTS)(() => {});
  window.WebSocket = real;
  for (const id of ["one", "two"]) socket?.onmessage?.({ data: `data: ${JSON.stringify({ type: "server", id })}\n\n` });
}

function OverviewShowcase({ onSay }: { onSay: (msg: string) => void }) {
  const [managerOpen, setManagerOpen] = useState(false);
  const [hubWindow, setHubWindow] = useState(false);
  const pillRow = (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <HubButton
        hub={null}
        recentHubs={RECENT_HUB_ITEMS}
        managerOpen={managerOpen}
        now={DEMO_NOW}
        onClick={() => onSay("open hub manager")}
        onSelectRecent={(h) => onSay(`connect recent ${h.name}`)}
      />
      <HubButton
        hub={HUBS[0]}
        recentHubs={RECENT_HUB_ITEMS}
        managerOpen={managerOpen}
        now={DEMO_NOW}
        onClick={() => onSay("open hub manager")}
        onSelectRecent={(h) => onSay(`connect recent ${h.name}`)}
      />
      {[HUBS[2], HUBS[3], HUBS[4]].map((unusable) => (
        <HubButton
          key={unusable.id}
          hub={unusable}
          recentHubs={RECENT_HUB_ITEMS}
          managerOpen={managerOpen}
          now={DEMO_NOW}
          onClick={() => onSay(`open ${unusable.name}`)}
          onSelectRecent={(h) => onSay(`connect recent ${h.name}`)}
        />
      ))}
      {REMOTE_HUBS.map((rh) => (
        <HubButton
          key={rh.id}
          hub={rh}
          recentHubs={RECENT_HUB_ITEMS}
          managerOpen={managerOpen}
          now={DEMO_NOW}
          onClick={() => onSay(`pill ${rh.name}`)}
          onSelectRecent={(h) => onSay(`connect recent ${h.name}`)}
        />
      ))}
      <div style={{ width: 210, minWidth: 0 }}>
        <HubButton
          hub={REMOTE_HUBS[1]}
          recentHubs={RECENT_HUB_ITEMS}
          managerOpen={managerOpen}
          now={DEMO_NOW}
          onClick={() => onSay("narrow remote pill")}
        />
      </div>
      <div style={{ width: 210, minWidth: 0 }}>
        <HubButton
          hub={LONG_NAME_HUB}
          recentHubs={RECENT_HUB_ITEMS}
          managerOpen={managerOpen}
          now={DEMO_NOW}
          onClick={() => onSay("long name pill")}
        />
      </div>
    </div>
  );

  return (
    <div style={{ padding: 24, display: "grid", gap: 24, maxWidth: 980 }}>
      <section style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>Top-bar Hub pills</h3>
          <button type="button" className="key sm" onClick={() => setManagerOpen((v) => !v)}>
            {managerOpen ? "Manager open (peek suppressed)" : "Simulate manager open"}
          </button>
        </div>
        <div style={{ display: "grid", gap: 12 }}>
          <div
            className="theme-light"
            style={{
              padding: 14,
              borderRadius: "var(--radius-lg)",
              background: "var(--surface-panel)",
              border: "1px solid var(--line)",
            }}
          >
            {pillRow}
          </div>
          <div
            className="theme-dark"
            style={{
              padding: 14,
              borderRadius: "var(--radius-lg)",
              background: "var(--surface-panel)",
              border: "1px solid var(--line)",
            }}
          >
            {pillRow}
          </div>
        </div>
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>
          Populated · any order, one file twice · duplicate filenames · long paths
        </h3>
        <HubOverview
          counts={OVERVIEW_COUNTS}
          recent={OVERVIEW_RECENT_RAW}
          now={DEMO_NOW}
          onOpenFile={(f) => onSay(`open ${f.path}`)}
        />
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>A hub's head and counts</h3>
        <HubHead
          name="Furuta Lab"
          status={{ state: "live", label: "active" }}
          facts={["this computer", "~/Documents/Furuta Lab"]}
        >
          <button type="button" className="key sm" onClick={() => onSay("close hub")}>
            Close hub
          </button>
        </HubHead>
        <HubStats holds={{ notes: 12, runs: 4, models: 3, files: 41, bytes: 2_600_000 }} />
        <button type="button" className="key sm" style={{ justifySelf: "start" }} onClick={() => setHubWindow(true)}>
          A shared hub's window…
        </button>
        {hubWindow && (
          <HubWindow
            name="Furuta Lab"
            where="shared hub"
            load={async () => SHARED_DATA}
            onSignOut={() => onSay("sign out")}
            onClose={() => setHubWindow(false)}
          />
        )}
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>The open hub in an app's Settings</h3>
        <OpenHubSettings
          name="Furuta Lab"
          path="/home/you/Documents/paperboat/Furuta Lab"
          shown="~/Documents/paperboat/Furuta Lab"
          onSwitch={() => onSay("the Launcher's Hubs window")}
          onClose={() => onSay("close hub")}
          hints={{ name: "Simplicial's workspace: Open and Save as work in it", folder: "On this computer" }}
        />
        <OpenHubSettings
          name="pump-rig"
          path="/home/you/My Drive/Paperboat/a folder with a long name/that keeps its end/pump-rig"
          onClose={() => onSay("close hub")}
          closeOff="Only the host closes the hub"
        />
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>Partial-zero · single 100% category</h3>
        <HubOverview counts={PARTIAL_COUNTS} recent={OVERVIEW_RECENT.slice(0, 2)} now={DEMO_NOW} />
        <HubOverview counts={SINGLE_CATEGORY_COUNTS} recent={OVERVIEW_RECENT.slice(3, 4)} now={DEMO_NOW} />
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>Empty hub · Unavailable</h3>
        <HubOverview counts={EMPTY_COUNTS} recent={[]} now={DEMO_NOW} />
        <HubOverview
          state="unavailable"
          fileTypesError="Could not read hub index."
          recentError="Remote hub is unreachable."
        />
      </section>

      <section style={{ display: "grid", gap: 12 }}>
        <h3 style={{ margin: 0, font: "600 15px var(--font-display)" }}>Narrow width (420 px) · Light & Dark</h3>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
          <div
            className="theme-light"
            style={{
              width: 420,
              padding: 12,
              borderRadius: "var(--radius-lg)",
              background: "var(--surface-panel)",
              border: "1px solid var(--line)",
            }}
          >
            <HubOverview counts={OVERVIEW_COUNTS} recent={OVERVIEW_RECENT} now={DEMO_NOW} />
          </div>
          <div
            className="theme-dark"
            style={{
              width: 420,
              padding: 12,
              borderRadius: "var(--radius-lg)",
              background: "var(--surface-panel)",
              border: "1px solid var(--line)",
            }}
          >
            <HubOverview counts={OVERVIEW_COUNTS} recent={OVERVIEW_RECENT} now={DEMO_NOW} />
          </div>
        </div>
      </section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{q.has("people") ? <ServerHub guest={q.get("people") === "guest"} /> : <Demo />}</StrictMode>,
);
if (new URLSearchParams(location.search).get("show") === "gone") setTimeout(replaceServer, 100);
