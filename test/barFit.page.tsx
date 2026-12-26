// The page barFitBrowser.test.ts opens in Chromium, and the PR's screenshots: a bar as Malachite builds it (the lockup,
// its mark a tile of the same size as AppMark wants an ES module; the menu bar, the hub's well with its Files key, New
// note as a split key, Check named by its title alone as Articula's, the runtimes, notifications and panels keys, the
// window keys), fitted to the window by useBarFit. `?fit=0` draws the same bar without it (the bar as it was),
// `?theme=dark`; `?scale=0.75` (or 1.25) the interface scale in a browser tab; `?folds=1`: an app's own folds first, as Simplicial's (no runtimes key, and 560 px its least width), the well shrinking (barFold 1), then a view
// switch to its pictures (data-bar-fold 2). `?shared=1`: a shared hub's page in a browser (no window keys), with a long
// hub name and only the sign-out in the well's menu. `?hub=local` (or another of HUBS): the hub pill in the well's place,
// folding first (barFold 1), as the Launcher has it; `&recent=1`: with recent hubs under it. window.ran names the last
// command run from a menu; `?console=1`: with a Console key of the app's own.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import {
  Icon,
  Key,
  MenuBar,
  Segmented,
  WindowKeys,
  Notifications,
  PanelsKey,
  RuntimesKey,
  SplitKey,
  applyScale,
  isScale,
  useBarFit,
  useTheme,
  type Command,
  type CommandMenu,
} from "../src/index.ts";
import { HubButton, type Hub } from "../src/hub/index.ts";
import { WorkspaceWell } from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
const shared = q.get("shared") === "1";
// a Paperboat window: WindowKeys draws its keys over the room it keeps at the bar's end
if (!shared) {
  (window as unknown as { paperboatWindow: unknown }).paperboatWindow = {
    platform: "linux",
    minimize() {},
    toggleMaximize() {},
    close() {},
    setZoom() {},
    onMaximized(fn: (m: boolean) => void) {
      fn(false);
      return () => {};
    },
  };
}
const fitOn = q.get("fit") !== "0";
// `?scale=0.75`: the interface scale as a browser tab shows it, a CSS zoom on <html>
const scale = Number(q.get("scale"));
if (isScale(scale)) applyScale(scale, document.documentElement, {});
const w = window as unknown as { ran: string };
const run = (id: string) => () => {
  w.ran = id;
};
const MENUS: CommandMenu[] = [
  { id: "file", label: "File" },
  { id: "edit", label: "Edit" },
  { id: "view", label: "View" },
  { id: "help", label: "Help" },
];
const COMMANDS: Command[] = [
  { id: "file.new", label: "New note", menu: "file", group: "new", shortcut: "Ctrl N", run: run("file.new") },
  { id: "file.save", label: "Save", menu: "file", group: "save", shortcut: "Ctrl S", run: run("file.save") },
  {
    id: "edit.undo",
    label: "Undo",
    menu: "edit",
    group: "undo",
    shortcut: "Ctrl Z",
    enabled: false,
    why: "Nothing to undo",
    run: run("edit.undo"),
  },
  { id: "view.files", label: "Files", menu: "view", group: "panels", checked: true, run: run("view.files") },
  { id: "help.about", label: "About Malachite", menu: "help", group: "about", run: run("help.about") },
];

const local: Hub = {
  id: "h1",
  name: "Furuta Lab Rotary Pendulum",
  place: "local",
  path: "/home/ada/Furuta Lab Rotary Pendulum",
};
const remote: Hub = {
  id: "h2",
  name: "Furuta Lab Rotary Pendulum",
  place: "remote",
  path: "https://hubs.example.org/h/furuta",
  address: "hubs.example.org",
};
const HUBS: Record<string, Hub | null> = {
  none: null,
  local,
  missing: { ...local, missing: true },
  available: { ...remote, remoteStatus: "available" },
  connecting: { ...remote, remoteStatus: "connecting" },
  unavailable: { ...remote, remoteStatus: "unavailable" },
  // the Launcher's own word for a hub that asks for a sign-in: a status with no mark
  signin: { ...remote, remoteStatus: "sign in" as Hub["remoteStatus"] },
};
const pill = q.get("hub");
const RECENT = [local, remote].map((h) => ({ ...h, connectedAt: "2026-12-20T09:00:00Z" }));

const hubName = shared ? "Furuta Lab, rotary inverted pendulum swing-up and balance" : "Lab notebook";

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const folds = q.get("folds") === "1";
  const fit = useBarFit(folds ? { least: 560 } : {});
  const [view, setView] = useState("one");
  const pic = (d: string) => (
    <svg className="bar-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  );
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
      <header className="bar" ref={fitOn ? fit : undefined}>
        <span className="lk">
          <span
            role="img"
            aria-label="Malachite"
            style={{ width: 26, height: 26, borderRadius: 7, background: "var(--accent)" }}
          />
          <span className="wm">Malachite</span>
        </span>
        <MenuBar commands={COMMANDS} menus={MENUS} />
        {pill ? (
          <HubButton hub={HUBS[pill]} recentHubs={q.get("recent") === "1" ? RECENT : []} barFold={1} />
        ) : (
          <WorkspaceWell
            workspace={{ kind: "hub", root: "/home/a/Lab notebook", name: hubName, hub: "h1" }}
            recent={[]}
            onOpenFolder={() => {}}
            onClose={shared ? undefined : () => {}}
            onSignOut={shared ? run("ws.signOut") : undefined}
            onFiles={() => {}}
            barFold={folds ? 1 : undefined}
          />
        )}
        <span className="bend">
          {folds && (
            <span data-bar-fold="2">
              <Segmented
                size="sm"
                label="View"
                value={view}
                onChange={setView}
                options={[
                  {
                    value: "one",
                    label: (
                      <>
                        {pic("M2 2h12v12H2z")}
                        <span className="bar-label">One page</span>
                      </>
                    ),
                    hint: "A page at a time",
                  },
                  {
                    value: "two",
                    label: (
                      <>
                        {pic("M1 2h6v12H1zM9 2h6v12H9z")}
                        <span className="bar-label">Two pages</span>
                      </>
                    ),
                    hint: "Two pages side by side",
                  },
                ]}
              />
            </span>
          )}
          <SplitKey
            kind="primary"
            icon="new-file"
            menu="New note"
            aria-label="New note"
            data-tip-keys="Ctrl N"
            onClick={run("new")}
            items={[{ id: "blank", label: "Blank note", shortcut: "Ctrl N", run: run("new") }]}
          >
            <span className="bar-label">New note</span>
          </SplitKey>
          <Key size="sm" kind="quiet" icon="check" title="Check the model (Ctrl Shift C)" onClick={run("check")}>
            <span className="bar-label">Check</span>
          </Key>
          {!folds && <RuntimesKey runtimes={[]} />}
          {q.get("console") === "1" && (
            // an app's own key, drawn round, as Articula's and Simplicial's Console
            <button type="button" className="key round" aria-label="Console (Ctrl `)" title="Console (Ctrl `)">
              <Icon name="a-console" />
            </button>
          )}
          <Notifications log={[]} seenAt={0} markSeen={() => {}} clearLog={() => {}} />
          <PanelsKey
            layout={{ main: [0, 0, 10, 10] }}
            onToggle={() => {}}
            panels={[{ id: "l", label: "Files", keys: "Ctrl B", shown: true }]}
          />
          {!shared && <WindowKeys />}
        </span>
      </header>
      <main className="bay" style={{ margin: "0 var(--gutter) var(--gutter)" }} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
