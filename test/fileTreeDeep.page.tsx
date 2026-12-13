// The page fileTreeDeepBrowser.test.ts opens in Chromium, and the PR's screenshots: the deep hub of the demo
// (demo/deepFolders.tsx) in a 240 px panel. What the tree tells its host lands in window.told; `?theme=dark` draws it
// dark, `?keep=<key>` keeps its open folders under that key.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { DemoDeepFolders } from "../demo/deepFolders.tsx";

const q = new URLSearchParams(location.search);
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
    />
  </div>,
);
