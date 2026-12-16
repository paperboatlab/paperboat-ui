// The page fileTreeJoinedBrowser.test.ts opens in Chromium, and the PR's screenshots: the demo's Files panel with
// joined rows (demo/joinedRows.tsx). What the tree tells its host lands in window.told; `?theme=dark` draws it dark,
// `?width=<px>` sets the panel's width.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { DemoJoinedRows } from "../demo/joinedRows.tsx";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") === "dark" ? "dark" : "light";
const told: string[] = [];
Object.assign(window, { told });
document.body.style.cssText = "margin:0;padding:12px;background:var(--surface-ground);color:var(--text)";

createRoot(document.getElementById("root")!).render(
  <div className="panel" style={{ display: "inline-flex" }}>
    <DemoJoinedRows width={Number(q.get("width") ?? 240)} keep="joined-test" told={(s) => told.push(s)} />
  </div>,
);
