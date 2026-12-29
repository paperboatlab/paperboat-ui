// Files dropped from outside into the tree: `npm run demo`, open demo/drop.html, and drag files or folders from a file
// manager onto it. Nothing leaves the page: the hub is in memory. ?slow writes a file slowly, so its progress and Stop
// show; ?readonly takes nothing; ?full refuses every file named big*, as a full disk would; ?lag lists what was added in
// two goes; ?model has a model kept in one file, which unfolds like a folder (`inFile`). The browser test drives
// this page (test/dropBrowser.test.ts) and reads what was written from window.written.
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Toasts, useToasts } from "../src/feedback/Toasts.tsx";
import { FileTree, useFileHistory, type FileEntry, type FileOps, type TreeDrops } from "../src/files/index.ts";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";

/** The hub's files, a folder's size null. */
const START: [string, number | null][] = [
  ["meshes", null],
  ["meshes/motor.stl", 48_000],
  ["notes", null],
  ["notes/swing-up.md", 900],
  ["pictures", null],
  ["README.md", 1_200],
];
if (q.has("model")) START.push(["models", null], ["models/Furuta.mo", 500], ["models/fit.jl", 300]);
const written: string[] = [];
const asked: string[] = [];
Object.assign(window, { written, asked });

const refuse = (message: string, reason?: string) => Object.assign(new Error(message), { reason });
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done, failed) => {
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), failed(new Error("stopped"))), { once: true });
  });

/** The rows in the tree's order: folders first, then by name, each folder's own under it. */
function rows(files: ReadonlyMap<string, number | null>): FileEntry[] {
  const out: FileEntry[] = [];
  const under = (dir: string, depth: number) => {
    const kids = [...files].filter(([p]) => p.slice(0, Math.max(0, p.lastIndexOf("/"))) === dir);
    kids.sort(([a, x], [b, y]) => Number(y === null) - Number(x === null) || a.localeCompare(b));
    for (const [path, size] of kids) {
      const name = path.slice(path.lastIndexOf("/") + 1);
      out.push({ path, name, depth, kind: size === null ? "folder" : "file" });
      if (size === null) under(path, depth + 1);
      else if (name.endsWith(".mo")) {
        out[out.length - 1] = { path, name, depth, kind: "folder", inFile: true };
        out.push({ path: `${path}#Parts`, name: "Parts", depth: depth + 1, kind: "file" });
      }
    }
  };
  under("", 0);
  return out;
}

function Page() {
  const [files, setFiles] = useState(() => new Map(START));
  const [store] = useState(() => ({ now: new Map(START), trash: new Map<string, [string, number | null][]>() }));
  const notes = useToasts();
  const show = () => setFiles(new Map(store.now));
  const within = (p: string, dir: string) => p === dir || p.startsWith(`${dir}/`);
  const ops: FileOps = {
    move: async () => {},
    async trash(path) {
      const id = `t${store.trash.size + 1}`;
      store.trash.set(
        id,
        [...store.now].filter(([p]) => within(p, path)),
      );
      for (const [p] of store.trash.get(id)!) store.now.delete(p);
      show();
      return { id, path };
    },
    async restore(id, to) {
      for (const [p, size] of store.trash.get(id) ?? []) store.now.set(p, size);
      store.trash.delete(id);
      show();
      return { path: to };
    },
  };
  const history = useFileHistory(ops, { show: notes.show });
  const drops = useMemo<TreeDrops>(
    () => ({
      history,
      async write(path, file, { signal, sent }) {
        asked.push(path);
        const name = path.slice(path.lastIndexOf("/") + 1);
        // as a Mac's disk, one name whatever its case
        if ([...store.now.keys()].some((p) => p.toLowerCase() === path.toLowerCase()))
          throw refuse(`${name} is there now`, "taken");
        if (file && q.has("full") && name.startsWith("big")) throw refuse("the disk is full");
        if (file && q.has("slow"))
          for (let step = 1; step <= 20; step++) {
            await wait(150, signal);
            sent((file.size * step) / 20);
          }
        store.now.set(path, file ? file.size : null);
        written.push(file ? `${path} ${file.size}` : `${path}/`);
      },
      added(paths) {
        if (!q.has("lag")) return show();
        // a listing that comes in two goes: the first of what was added, then the rest
        setFiles(new Map([...store.now].filter(([p]) => !paths.slice(1).includes(p))));
        setTimeout(show, 200);
      },
    }),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  return (
    <div
      style={{
        display: "flex",
        gap: 16,
        padding: 16,
        minHeight: "100vh",
        boxSizing: "border-box",
        background: "var(--surface-ground)",
        color: "var(--text)",
        font: "var(--size-sm) var(--font-sans)",
      }}
    >
      <div className="panel" style={{ width: 300, height: 460, display: "flex", flexDirection: "column" }}>
        <div className="files-head">
          <span className="nm">Furuta Lab</span>
        </div>
        <FileTree
          entries={rows(files)}
          rootName="Furuta Lab"
          ariaLabel="Files in Furuta Lab"
          onSelect={() => {}}
          actions={{ onUndo: () => void history.undo(), onRedo: () => void history.redo() }}
          drops={q.has("readonly") ? undefined : drops}
        />
      </div>
      <p id="elsewhere" style={{ flex: 1, color: "var(--text-muted)" }}>
        Drag files or folders from a file manager onto the tree. A drop here does nothing, and the page stays.
      </p>
      <Toasts toasts={notes.toasts} onDismiss={notes.dismiss} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
