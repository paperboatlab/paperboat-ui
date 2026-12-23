// The page notchBrowser.test.ts opens for somebody else's run: the key at rest and an app's progress line, each with an
// owner, and the same line with none. `?theme=dark`.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { NotchKey, NotchRider } from "../src/runtimes/Notch.tsx";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";

const ada = { name: "Ada", color: 2, label: "Ada’s run" };
const line = (
  <span className="line" style={{ position: "relative", display: "inline-block", width: 200, height: 18 }}>
    <i style={{ position: "absolute", left: 0, top: 8, height: 3, width: "40%", background: "var(--accent)" }} />
  </span>
);

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 20, padding: 40 }}>
    <NotchKey owner={ada} progress={0.4} text="2.4" unit="s" />
    <NotchRider owner={ada} at={0.4}>
      {line}
    </NotchRider>
    <div className="mine" style={{ display: "flex" }}>
      <NotchRider at={0.4}>{line}</NotchRider>
    </div>
  </div>,
);
