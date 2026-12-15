// The page panelResizeBrowser.test.ts opens in Chromium, and the PR's screenshots: a frame as Julix builds it, a Files
// panel at the left with a long list (a scroll bar, and a key at the end of each row), sized by dragging its edge,
// and a Workspace card at the right. `?theme=dark`, `?w=<files width>`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Panel, usePanelWidth, useTheme } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const w = window as unknown as { clicks: string[] };
w.clicks = [];
const rows = Array.from(
  { length: 60 },
  (_, i) => `measurements-of-the-long-flow-rig-${String(i + 1).padStart(2, "0")}.csv`,
);

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [files, setFiles] = usePanelWidth("page-files", Number(q.get("w") ?? 260));
  const [work, setWork] = useState(300);
  return (
    <div className="frame" style={{ display: "flex", height: "100vh", padding: 14, boxSizing: "border-box", gap: 14 }}>
      <Panel name="Files" side="left" width={files} onWidth={setFiles} fill onHidden={() => {}}>
        <div className="files-tree" style={{ overflow: "auto", flex: 1 }}>
          {rows.map((r) => (
            <div
              key={r}
              className="file-row"
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 8px" }}
            >
              <span
                className="nm"
                style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                {r}
              </span>
              <button type="button" id={`k-${r}`} onClick={() => w.clicks.push(r)}>
                ⋯
              </button>
            </div>
          ))}
        </div>
      </Panel>
      <div className="bay" style={{ flex: 1 }} />
      <Panel name="Workspace" side="right" width={work} onWidth={setWork} onHidden={() => {}}>
        {rows.map((r) => (
          <p key={r} style={{ margin: 0, padding: "2px 12px" }}>
            {r}
          </p>
        ))}
      </Panel>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
