// The page notchBrowser.test.ts opens for the notch's focus: a button before a notch that has one key.
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Notch } from "../src/runtimes/Notch.tsx";

function Page() {
  return (
    <div className="bay" style={{ position: "fixed", inset: "20px 40px" }}>
      <button type="button" id="before">
        Before
      </button>
      <Notch label="Run controls" peek={{ icon: "play", text: "Idle" }}>
        <button type="button" id="inside">
          Run
        </button>
      </Notch>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
