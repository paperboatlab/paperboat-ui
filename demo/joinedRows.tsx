// Files with joined rows (paperboat-ui#476), a host that does what the tree asks: drop on a name, drag a name away,
// drop files from outside, New folder in a folder, and the rows come apart and join again. The demo's "Joined folders"
// panel and the browser test's page (test/fileTreeJoined.page.tsx) both draw it.
import { useRef, useState } from "react";
import { FileTree, type FileEntry, type FileTreeHandle } from "../src/files/index.ts";

const E = (path: string, kind: "file" | "folder" = "file"): FileEntry => ({
  path,
  name: path.slice(path.lastIndexOf("/") + 1),
  depth: path.split("/").length - 1,
  kind,
});

export const JOINED_ROWS: FileEntry[] = [
  E("projects", "folder"),
  E("projects/pump-rig", "folder"),
  E("projects/pump-rig/curve.csv"),
  E("reports", "folder"),
  E("reports/2026", "folder"),
  E("reports/2026/quarter-four", "folder"),
  E("reports/2026/quarter-four/summary.md"),
  E("thermocouple-calibration", "folder"),
  E("thermocouple-calibration/overnight-raw-measurements", "folder"),
  E("thermocouple-calibration/overnight-raw-measurements/log.csv"),
  E("notes.md"),
  E("todo.md"),
];

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));
/** Entries in tree order: each folder's folders first, then its files, by name. */
function inOrder(entries: readonly FileEntry[]): FileEntry[] {
  const under = (dir: string): FileEntry[] =>
    entries
      .filter((e) => parentOf(e.path) === dir)
      .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1))
      .flatMap((e) => [{ ...e, depth: e.path.split("/").length - 1 }, ...under(e.path)]);
  return under("");
}

export function DemoJoinedRows({
  width = 240,
  height = 480,
  keep = "demo-joined-rows",
  told,
}: {
  width?: number | string;
  height?: number;
  keep?: string;
  told?: (said: string) => void;
}) {
  const tree = useRef<FileTreeHandle>(null);
  const [rows, setRows] = useState(JOINED_ROWS);
  const [said, setSaid] = useState("Drop on a name; ← → between names");
  const say = (s: string) => {
    setSaid(s);
    told?.(s);
  };
  const add = (path: string, kind: "file" | "folder") =>
    setRows((r) => (r.some((e) => e.path === path) ? r : inOrder([...r, E(path, kind)])));
  const move = (entry: FileEntry, target?: FileEntry) => {
    const to = target ? `${target.path}/${entry.name}` : entry.name;
    setRows((r) =>
      inOrder(
        r.map((e) =>
          e.path === entry.path || e.path.startsWith(`${entry.path}/`)
            ? { ...e, path: to + e.path.slice(entry.path.length) }
            : e,
        ),
      ),
    );
    tree.current?.moved(entry.path, to);
    say(`Moved ${entry.path} to ${to}`);
  };
  const newIn = (folder: FileEntry | undefined, kind: "file" | "folder") => {
    const path = `${folder ? `${folder.path}/` : ""}${kind === "folder" ? "new-folder" : "new-file.md"}`;
    add(path, kind);
    say(`New ${kind}: ${path}`);
  };
  return (
    <div className="files-panel joined-demo" style={{ width, height, flex: "none" }}>
      <div className="files-head">
        <span className="nm">thermal-lab</span>
      </div>
      <FileTree
        ref={tree}
        entries={rows}
        keep={keep}
        rootName="thermal-lab"
        ariaLabel="Files in thermal-lab"
        closed={false}
        onSelect={() => {}}
        actions={{
          onMove: move,
          onDropFiles: (files, folder) => {
            for (const f of files) add(`${folder ? `${folder.path}/` : ""}${f.name}`, "file");
            say(`Added ${files.map((f) => f.name).join(", ")} to ${folder?.path ?? "the root"}`);
          },
          onNewFile: (folder) => newIn(folder, "file"),
          onNewFolder: (folder) => newIn(folder, "folder"),
          onRename: (e) => say(`Rename ${e.path}`),
          onDelete: (e) => say(`Move ${e.path} to trash`),
        }}
      />
      <p className="files-foot">{said}</p>
    </div>
  );
}
