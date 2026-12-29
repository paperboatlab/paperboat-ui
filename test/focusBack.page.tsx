// The page focusBackBrowser.test.ts opens in Chromium: a small app with one of each window of the kit, and the ways to
// open one: the bar's menus, a key, a key's menu, a right-click, Ctrl K, a key the answer takes away. The main view
// holds a note to type in (`?note=0`: none, as a canvas). `?theme=dark`.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { FileTree, type FileEntry } from "../src/files/index.ts";
import {
  ActionMenu,
  AskDialog,
  ColorKey,
  ConsoleWindow,
  Dialog,
  Key,
  MenuBar,
  MenuKey,
  Notifications,
  PanelsKey,
  Search,
  ThemePicker,
  useShortcuts,
  useTheme,
  type Ask,
  type Command,
} from "../src/index.ts";
import { useLightbox } from "../src/reader/index.ts";

const q = new URLSearchParams(location.search);
const none = () => {};
const c = document.createElement("canvas");
Object.assign(c, { width: 640, height: 400 });
c.getContext("2d")!.fillRect(0, 0, 640, 400);
const PICTURE = c.toDataURL();
const FILES: FileEntry[] = ["models", "balance.psf", "swing-up.psf"].map((path, i) => ({
  path,
  name: path,
  depth: 0,
  kind: i ? "file" : "folder",
}));

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [save, setSave] = useState(false);
  const [search, setSearch] = useState(false);
  const [console_, setConsole] = useState(false);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [runs, setRuns] = useState(["run-1.pbr"]);
  const [picture, setPicture] = useState(1); // drawn anew, as a live note's is
  const view = useRef<HTMLDivElement>(null);
  const lightbox = useLightbox(view);
  const rename = (name = "balance.psf") =>
    setAsk({ title: `Rename ${name}`, label: "Name", value: name, ok: "Rename", run: none });
  const remove = () => setAsk({ title: "Delete run-1.pbr?", ok: "Delete", danger: true, run: () => setRuns([]) });
  const commands: Command[] = [
    {
      id: "file.rename",
      label: "Rename…",
      menu: "file",
      group: "a",
      shortcut: "F2",
      chord: { key: "F2" },
      run: () => rename(),
    },
    // the list of places comes from the server first
    { id: "file.open", label: "Open folder…", menu: "file", group: "a", run: () => void setTimeout(rename, 150) },
    { id: "file.save", label: "Save results…", menu: "file", group: "a", run: () => setSave(true) },
    {
      id: "view.search",
      label: "Search…",
      menu: "view",
      group: "a",
      shortcut: "Ctrl K",
      chord: { key: "k", ctrl: true },
      run: () => setSearch(true),
    },
  ];
  useShortcuts(commands);
  useEffect(() => {
    Object.assign(window, {
      redraw: () => setPicture((n) => n + 1),
      /** What a control is called: its text without the keys on it. */
      nameOf: (e: HTMLElement) => {
        const own = e.getAttribute("aria-label") || (e as HTMLImageElement).alt || e.dataset.path;
        const text = e.cloneNode(true) as HTMLElement;
        for (const k of text.querySelectorAll("kbd")) k.remove();
        return own || text.textContent?.trim();
      },
    });
  }, []);
  return (
    <div className="win frame" style={{ height: "100vh", display: "grid", gridTemplateRows: "auto 1fr" }}>
      <header className="bar">
        <MenuBar commands={commands} menus={["File", "View"].map((label) => ({ id: label.toLowerCase(), label }))} />
        <span className="bend">
          <Notifications log={[{ id: 1, title: "Saved", at: 0 }]} seenAt={1} markSeen={none} clearLog={none} />
          <PanelsKey
            layout={{ main: [0, 0, 10, 10] }}
            panels={[{ id: "files", label: "Files", shown: true }]}
            onToggle={none}
          />
          <ThemePicker theme="light" onChange={none} />
        </span>
      </header>
      <div style={{ display: "flex", gap: 10, padding: "0 10px 10px", minHeight: 0 }}>
        <div className="panel side" style={{ width: 200 }}>
          <FileTree
            entries={FILES}
            ariaLabel="Files"
            actions={{ onOpen: none, onRename: (e) => rename(e.name), onSetIcon: none }}
          />
        </div>
        <main
          className="bay"
          ref={view}
          data-focus
          aria-label="Main view"
          style={{ flex: 1, padding: 20 }}
          onContextMenu={(e) => {
            e.preventDefault();
            setAt({ x: e.clientX, y: e.clientY });
          }}
        >
          {q.get("note") !== "0" && (
            // biome-ignore lint/a11y/useSemanticElements: a note's editing surface, as the apps' editors make it
            <div
              role="textbox"
              tabIndex={0}
              aria-label="Note"
              contentEditable
              suppressContentEditableWarning
              style={{ minHeight: 80, padding: 8 }}
            >
              The pendulum starts hanging down.
            </div>
          )}
          <img key={picture} src={PICTURE} alt="The rig" width={160} tabIndex={0} />
          <p style={{ display: "flex", gap: 8 }}>
            <Key onClick={() => rename()}>Rename</Key>
            <Key onClick={() => setConsole(true)}>Console</Key>
            <MenuKey
              menu="More"
              label="More"
              items={[{ id: "rename", label: "Rename…", run: () => rename() }]}
              icon="kebab-vertical"
              round
            />
            <ColorKey label="Colour" value="#5a8fc7" onChange={none} />
          </p>
          {runs.map((r) => (
            <p key={r}>
              {r} <Key onClick={remove}>Delete</Key>
            </p>
          ))}
          {console_ && (
            <ConsoleWindow logs={[{ level: "info", text: "Saved balance.psf" }]} onClose={() => setConsole(false)} />
          )}
        </main>
      </div>
      {save && (
        <Dialog
          type="form"
          title="Save results"
          onClose={() => setSave(false)}
          actions={
            <>
              <Key
                kind="primary"
                onClick={() => {
                  setSave(false);
                  setAsk({ title: "Replace balance.pbr?", ok: "Replace", safe: true, run: none });
                }}
              >
                Save
              </Key>
              <Key onClick={() => setSave(false)}>Cancel</Key>
            </>
          }
        >
          <p>balance.pbr, in runs/</p>
        </Dialog>
      )}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
      {search && (
        <Search
          items={commands.map(({ id, label, run }) => ({ id, label, run, group: "Commands" }))}
          onClose={() => setSearch(false)}
        />
      )}
      <ActionMenu
        open={!!at}
        point={at}
        entries={[{ id: "rename", label: "Rename…", run: () => rename() }]}
        onClose={() => setAt(null)}
      />
      {lightbox}
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
