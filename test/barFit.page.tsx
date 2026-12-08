// The page barFitBrowser.test.ts opens in Chromium, and the PR's screenshots: a bar as Malachite builds it (the lockup,
// its mark a tile of the same size as AppMark wants an ES module; the menu bar, the hub's well with its Files key, New
// note as a split key, Check named by its title alone as Articula's, the runtimes, notifications and panels keys, the
// window keys), fitted to the window by useBarFit. `?fit=0` draws the same bar without it (the bar as it was),
// `?theme=dark`; `?steps=tight`: an app's own step first, the well shrinking (as Simplicial's). window.ran names the last
// command run from a menu.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key, MenuBar, WindowKeys, Notifications, PanelsKey, RuntimesKey, SplitKey, useBarFit, useTheme, type Command, type CommandMenu } from "../src/index.ts";
import { WorkspaceWell } from "../src/workspace/index.ts";

const q = new URLSearchParams(location.search);
// a Paperboat window: WindowKeys draws its keys over the room it keeps at the bar's end
(window as unknown as { paperboatWindow: unknown }).paperboatWindow = { platform: "linux", minimize() {}, toggleMaximize() {}, close() {}, setZoom() {}, onMaximized(fn: (m: boolean) => void) { fn(false); return () => {}; } };
const fitOn = q.get("fit") !== "0";
const w = window as unknown as { ran: string };
const run = (id: string) => () => { w.ran = id; };
const MENUS: CommandMenu[] = [{ id: "file", label: "File" }, { id: "edit", label: "Edit" }, { id: "view", label: "View" }, { id: "help", label: "Help" }];
const COMMANDS: Command[] = [
  { id: "file.new", label: "New note", menu: "file", group: "new", shortcut: "Ctrl N", run: run("file.new") },
  { id: "file.save", label: "Save", menu: "file", group: "save", shortcut: "Ctrl S", run: run("file.save") },
  { id: "edit.undo", label: "Undo", menu: "edit", group: "undo", shortcut: "Ctrl Z", enabled: false, why: "Nothing to undo", run: run("edit.undo") },
  { id: "view.files", label: "Files", menu: "view", group: "panels", checked: true, run: run("view.files") },
  { id: "help.about", label: "About Malachite", menu: "help", group: "about", run: run("help.about") },
];

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const steps = q.get("steps");
  const fit = useBarFit(steps ? steps.split(",") : []);
  return (
    <div className="win frame" style={{ height: "100vh", display: "grid", gridTemplateRows: "var(--bar-height) minmax(0, 1fr)", color: "var(--text)", font: "13px var(--font-sans)" }}>
      <style>{'.win > .bar[data-fit~="tight"] > .ws-well-wrap { flex: 0 1 auto; min-width: 72px; } .win > .bar[data-fit~="tight"] .ws-well { min-width: 0; flex: 1 1 0; }'}</style>
      <header className="bar" ref={fitOn ? fit : undefined}>
        <span className="lk"><span role="img" aria-label="Malachite" style={{ width: 26, height: 26, borderRadius: 7, background: "var(--accent)" }} /><span className="wm">Malachite</span></span>
        <MenuBar commands={COMMANDS} menus={MENUS} />
        <WorkspaceWell workspace={{ kind: "hub", root: "/home/a/Lab notebook", name: "Lab notebook", hub: "h1" }} recent={[]}
          onOpenFolder={() => {}} onClose={() => {}} onFiles={() => {}} />
        <span className="bend">
          <SplitKey kind="primary" icon="new-file" menu="New note" aria-label="New note" data-tip-keys="Ctrl N" onClick={run("new")}
            items={[{ id: "blank", label: "Blank note", shortcut: "Ctrl N", run: run("new") }]}><span className="bar-label">New note</span></SplitKey>
          <Key size="sm" kind="quiet" icon="check" title="Check the model (Ctrl Shift C)" onClick={run("check")}><span className="bar-label">Check</span></Key>
          <RuntimesKey runtimes={[]} />
          <Notifications log={[]} seenAt={0} markSeen={() => {}} clearLog={() => {}} />
          <PanelsKey layout={{ main: [0, 0, 10, 10] }} onToggle={() => {}} panels={[{ id: "l", label: "Files", keys: "Ctrl B", shown: true }]} />
          <WindowKeys />
        </span>
      </header>
      <main className="bay" style={{ margin: "0 var(--gutter) var(--gutter)" }} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
