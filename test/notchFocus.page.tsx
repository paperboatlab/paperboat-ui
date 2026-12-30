// The page notchBrowser.test.ts opens for the notch's focus and its presses: a button before a notch that has one key,
// which counts its presses (#two: a second key after it).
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
        <button
          type="button"
          id="inside"
          onClick={(e) => {
            const key = e.currentTarget;
            key.dataset.pressed = String(Number(key.dataset.pressed ?? 0) + 1);
          }}
        >
          Run
        </button>
        {location.hash === "#two" && (
          <button type="button" id="second">
            Step
          </button>
        )}
      </Notch>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
