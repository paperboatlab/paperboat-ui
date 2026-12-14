// Deep folders in a 240 px side panel (paperboat-ui#358, #359): a hub eight levels deep, with the band, the narrow
// indent and its guide lines, names cut in the middle, compact folders, Collapse all and a folder's own emoji. The
// demo's Files panel and the browser test's page (test/fileTreeDeep.page.tsx) both draw it.
import { useRef, useState } from "react";
import { FileTree, FilesHeadKeys, folderIconItems, type FileEntry, type FileTreeHandle } from "../src/files/index.ts";

// [depth, name, folder]
const RAW: [number, string, boolean?][] = [
  [0, "Literature", true],
  [1, "heat-transfer-handbook-notes.md"],
  [1, "counterflow-papers.md"],
  [0, "projects", true],
  [1, "heat-exchanger-redesign", true],
  [2, "2026-q4-experiments", true],
  [3, "counterflow-configuration", true],
  [4, "batch-07-overnight-runs", true],
  [5, "raw-measurements", true],
  [6, "thermocouple-array-north", true],
  [7, "calibration-2026-12-11", true],
  [8, "thermocouple-calibration-results-final.csv"],
  [8, "thermocouple-calibration-results-raw.csv"],
  [8, "sensor-offsets-by-channel.toml"],
  [8, "notes-on-drift-correction.md"],
  [8, "fit_drift_model.jl"],
  [8, "channel-map-north-wall.csv"],
  [8, "ambient-log-overnight.csv"],
  [7, "calibration-2026-11-27", true],
  [8, "thermocouple-calibration-results.csv"],
  [8, "fit_drift_model.jl"],
  [7, "array-north-wiring.md"],
  [6, "thermocouple-array-south", true],
  [7, "calibration-2026-12-11", true],
  [8, "results.csv"],
  [6, "flow-meter-logs", true],
  [7, "flow-2026-12-11.csv"],
  [6, "run-summary.md"],
  [5, "processed", true],
  [6, "drift-corrected.csv"],
  [5, "batch-notes.md"],
  [4, "batch-08-day-runs", true],
  [5, "raw-measurements", true],
  [6, "log.csv"],
  [4, "configuration-notes.md"],
  [3, "parallel-flow-configuration", true],
  [4, "notes.md"],
  [3, "experiment-plan.md"],
  [2, "design-review-2026-11.md"],
  [2, "heat-exchanger.mo"],
  [1, "pump-sizing-study", true],
  [2, "pump-curve.csv"],
  [0, "Figures", true],
  [1, "drift.svg"],
  [0, "archive", true],
  [1, "2025", true],
  [2, "q3", true],
  [3, "old-rig-notes.md"],
  [0, "README.md"],
];

/** The hub's entries, in tree order. */
export const DEEP_ROWS: FileEntry[] = (() => {
  const out: FileEntry[] = [];
  const stack: string[] = [];
  for (const [depth, name, folder] of RAW) {
    stack.length = depth;
    const path = [...stack, name].join("/");
    out.push({ path, name, depth, kind: folder ? "folder" : "file", ...(name === "Literature" ? { icon: "📚" } : {}) });
    if (folder) stack[depth] = name;
  }
  return out;
})();

/** The file open in the demo: eight levels down. */
export const DEEP_OPEN = DEEP_ROWS.find((e) => e.name === "thermocouple-calibration-results-final.csv")!.path;

/** The panel: its head (the hub's name and Collapse all) over the tree. `told` hears what the tree tells its host. */
export function DemoDeepFolders({
  keep = "demo-deep-folders",
  told,
  height = 420,
  outer = false,
  host,
  entries = DEEP_ROWS,
}: {
  keep?: string;
  told?: (said: string) => void;
  height?: number;
  /** The tree in a block that scrolls it (a panel body that doesn't bound it): the band follows that one. */
  outer?: boolean;
  /** The hub's rows (the deep hub by default). */
  entries?: FileEntry[];
  /** What a host does to the tree: open another file, rename a folder (its rows and `moved`). */
  host?: (api: { open: (path: string) => void; rename: (from: string, to: string) => void }) => void;
}) {
  const tree = useRef<FileTreeHandle>(null);
  const [rows, setRows] = useState(entries);
  const [active, setActive] = useState(DEEP_OPEN);
  host?.({
    open: setActive,
    rename: (from, to) => {
      setRows((r) =>
        r.map((e) =>
          e.path === from || e.path.startsWith(`${from}/`)
            ? { ...e, path: to + e.path.slice(from.length), ...(e.path === from ? { name: to.split("/").pop()! } : {}) }
            : e,
        ),
      );
      tree.current?.moved(from, to);
    },
  });
  const [said, setSaid] = useState("Scroll, or ← and Backspace");
  const say = (s: string) => {
    setSaid(s);
    told?.(s);
  };
  const setIcon = (entry: FileEntry, icon: string | undefined) => {
    setRows((r) => r.map((e) => (e.path === entry.path ? { ...e, icon } : e)));
    say(icon ? `Icon of ${entry.path}: ${icon}` : `Icon of ${entry.path} reset`);
  };
  const treeEl = (
    <FileTree
      ref={tree}
      entries={rows}
      active={active}
      keep={keep}
      rootName="thermal-lab"
      ariaLabel="Files in thermal-lab"
      actions={{
        onOpen: (e) => say(`Opened ${e.path}`),
        onDelete: (e) => say(`Delete ${e.path}`),
        onRename: (e) => say(`Rename ${e.path}`),
        onSetIcon: setIcon,
      }}
      menu={(e) => [
        { id: "rename", label: "Rename…", run: () => say(`Rename ${e?.path}`) },
        ...folderIconItems(e, tree.current, setIcon),
        "-",
        { id: "trash", label: "Move to trash", shortcut: "Del", run: () => say(`Delete ${e?.path}`) },
      ]}
    />
  );
  return (
    <div className="files-panel deep-demo" style={{ width: 240, height, flex: "none" }}>
      <div className="files-head">
        <span className="nm">thermal-lab</span>
        <span style={{ marginLeft: "auto" }} />
        <FilesHeadKeys collapseAll={() => tree.current?.collapseAll()} />
      </div>
      {outer ? (
        <div className="deep-demo-outer" style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <div>{treeEl}</div>
        </div>
      ) : (
        treeEl
      )}
      <p className="files-foot">{said}</p>
    </div>
  );
}
