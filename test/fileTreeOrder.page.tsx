// The page fileTreeOrderBrowser.test.ts opens in Chromium, and the PR's screenshots: a Files tree in a host's own order
// (Malachite's contents), with ghost rows (lines that name no file) and a drop between rows (onReorder). What the tree
// tells its host lands in window.told; `?theme=dark` draws it dark.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { FileTree, type FileEntry } from "../src/files/index.ts";
import { Icon } from "../src/icons/Icon.tsx";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
const told: string[] = [];
Object.assign(window, { told });

const F = (path: string, depth: number, more: Partial<FileEntry> = {}): FileEntry => ({
  path,
  name: path.split("/").pop()!,
  depth,
  kind: "file",
  ...more,
});
// a ghost names a note: the note's icon, as Malachite draws it
const NOTE = (
  <span style={{ color: "var(--file-steel)", display: "inline-flex" }}>
    <Icon name="markdown" />
  </span>
);
const ROWS: FileEntry[] = [
  F("index.md", 0),
  F("stations", 0, { kind: "folder" }),
  F("stations/index.md", 1),
  F("stations/what-a-station-is.md", 1),
  F("stations/placing-blocks.md", 1),
  F("stations/wiring", 1, { ghost: true, warn: "renamed", glyph: NOTE }),
  F("stations/calibration", 1, { ghost: true, warn: "no such note", glyph: NOTE }),
  F("stations/wiring-a-station.md", 1, { badge: "other page" }),
  F("reference", 0, { kind: "folder" }),
  F("reference/keys.md", 1),
  F("todo.md", 0, { badge: "other page" }),
];

function Page() {
  const [active] = useState("stations/index.md");
  return (
    <div className="panel" style={{ width: 320, height: 380, margin: 16, display: "flex", flexDirection: "column" }}>
      <FileTree
        entries={ROWS}
        active={active}
        ariaLabel="Hub"
        actions={{
          onOpen: (e) => told.push(`open ${e.path}`),
          onMove: (e, to) => told.push(`move ${e.path} into ${to?.path ?? "/"}`),
          onReorder: (e, row, side) => told.push(`reorder ${e.path} ${side} ${row.path}`),
          onDelete: (e) => told.push(`delete ${e.path}`),
          onRename: (e) => told.push(`rename ${e.path}`),
        }}
        menu={(e) =>
          e?.ghost
            ? [
                { note: `[[${e.name}]] in stations/index.md names no note` },
                { id: "create", label: `Create ${e.name}.md here`, run: () => told.push(`create ${e.path}`) },
                { id: "pick", label: "Pick the note it meant…", run: () => told.push(`pick ${e.path}`) },
                { id: "remove", label: "Remove the line", run: () => told.push(`remove ${e.path}`) },
              ]
            : [{ id: "open", label: "Open", run: () => told.push(`menu open ${e?.path}`) }]
        }
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
