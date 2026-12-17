// The page consoleBrowser.test.ts opens in Chromium: the Console where a Board frames it, on a panel, and as its own
// window with `?window`. `?theme=dark`.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/board/board.css";
import { Console, ConsoleWindow, useTheme } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const logs = [
  { level: "info", text: "connected to scratchpad" },
  { level: "warn", text: "the solver settings change nothing here" },
  { level: "error", text: "tracker-1: pick a variable: its name is empty", node: "tracker-1" },
];
const none = () => {};

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  if (q.has("window")) return <ConsoleWindow logs={logs} errors={1} onBlock={none} onClose={none} />;
  return (
    <div style={{ background: "var(--surface-panel)", padding: 16, height: 240 }}>
      <div style={{ position: "relative", height: "100%" }}>
        <div className="board-deco-frame">
          <Console logs={logs} onBlock={none} />
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
