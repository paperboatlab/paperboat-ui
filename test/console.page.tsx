// The page consoleBrowser.test.ts opens in Chromium: the Console where a Board frames it, on a panel, and as its own
// window with `?window`. `?theme=dark`. `?follow`: one that lines come into, by `add(n, keep)` (only the last `keep`
// kept, as Simplicial keeps its last 200) and `empty()`.
import { useState } from "react";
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

const line = (n: number) => ({ level: "info", text: `line ${n}` });
type Page = Window & { add: (n: number, keep?: number) => void; empty: () => void };

function Following() {
  const [all, setAll] = useState({ next: 30, logs: Array.from({ length: 30 }, (_, i) => line(i)) });
  Object.assign(window as unknown as Page, {
    add: (n: number, keep = Number.POSITIVE_INFINITY) =>
      setAll((was) => ({
        next: was.next + n,
        logs: [...was.logs, ...Array.from({ length: n }, (_, i) => line(was.next + i))].slice(-keep),
      })),
    empty: () => setAll((was) => ({ next: was.next, logs: [] })),
  });
  return (
    <div id="place" style={{ height: 240, display: "flex", flexDirection: "column" }}>
      <Console logs={all.logs} />
    </div>
  );
}

function App() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  if (q.has("follow")) return <Following />;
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
