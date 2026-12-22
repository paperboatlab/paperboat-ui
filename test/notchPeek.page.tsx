// The page notchBrowser.test.ts opens: a notch in a bay whose key at rest says what `window.say` sets. `?theme=dark`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Notch } from "../src/runtimes/Notch.tsx";

document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") ?? "light";

function Page() {
  const [text, say] = useState("balanced");
  (window as unknown as { say: (text: string) => void }).say = say;
  return (
    <div className="bay" style={{ position: "fixed", inset: "20px 40px" }}>
      <Notch label="Run controls" peek={{ icon: "warning", tone: "danger", text }}>
        <span>Simulate</span>
      </Notch>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
