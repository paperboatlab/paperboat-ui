// The page fileTreeDeepBrowser.test.ts opens in Chromium, and the PR's screenshots: the deep hub of the demo
// (demo/deepFolders.tsx) in a 240 px panel. What the tree tells its host lands in window.told; `?theme=dark` draws it
// dark, `?keep=<key>` keeps its open folders under that key, `?outer=1` puts the tree in a block that scrolls it
// (a host that doesn't bound it), and window.host opens another file or renames a folder as a host would.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { DEEP_ROWS, DemoDeepFolders } from "../demo/deepFolders.tsx";
import type { FileEntry } from "../src/files/index.ts";

const q = new URLSearchParams(location.search);

// `?names=1`: Literature also holds names that measure wide or join (CJK, emoji), two siblings alike to their end and
// one with a space where it is cut
const NAMES: FileEntry[] = [
  "日本語のとても長い名前のノートファイル.md",
  "👨‍👩‍👧‍👦 family 🇫🇷",
  "thermocouple-readings-north-wing-draft.csv",
  "thermocouple-readings-north-wing-final.csv",
  "script (2).jl", // a space where the name is cut: kept
].map((name) => ({ path: `Literature/${name}`, name, depth: 1, kind: "file" }));
const rows = q.get("names") === "1" ? [DEEP_ROWS[0], ...NAMES, ...DEEP_ROWS.slice(1)] : DEEP_ROWS;

document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
const told: string[] = [];
Object.assign(window, { told });
document.body.style.cssText = "margin:0;padding:12px;background:var(--surface-ground);color:var(--text)";

createRoot(document.getElementById("root")!).render(
  <div className="panel" style={{ width: 240, display: "inline-flex" }}>
    <DemoDeepFolders
      keep={q.get("keep") ?? "deep-test"}
      height={Number(q.get("h") ?? 300)}
      told={(s) => told.push(s)}
      outer={q.get("outer") === "1"}
      entries={rows}
      host={(api) => Object.assign(window, { host: api })}
    />
  </div>,
);
