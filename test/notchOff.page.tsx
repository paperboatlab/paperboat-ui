// The page notchBrowser.test.ts opens: a notch whose Run key `window.off` turns off with a reason (null: on), and whose
// key at rest `window.replay` turns from ▶ Run into a replay's ▶ with its time.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Notch } from "../src/runtimes/Notch.tsx";

function Page() {
  const [why, off] = useState<string | null>(null);
  const [time, replay] = useState(false);
  Object.assign(window, { off, replay });
  return (
    <div className="bay" style={{ position: "fixed", inset: "20px 40px" }}>
      <Notch
        label="Run controls"
        peek={time ? { icon: "play", text: "2.4", unit: "s" } : { icon: "play", progress: 0, text: "Run" }}
      >
        <Key kind="primary" icon="play" disabled={why !== null} title={why ?? "Run (Ctrl R)"}>
          Run
        </Key>
        <span className="line">a line that says nothing of its own</span>
      </Notch>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
