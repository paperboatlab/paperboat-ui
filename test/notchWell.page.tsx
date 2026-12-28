// The page notchWellBrowser.test.ts opens: a bay with the run notch held open. `?well=<state>` puts a board's NotchWell
// where the time and its line are without it; `?theme=dark`, `?width=` the bay's px.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Notch, NotchChip, NotchSep, NotchTime, NotchWell, type NotchWellState } from "../src/runtimes/Notch.tsx";

const q = new URLSearchParams(location.search);
document.documentElement.dataset.theme = q.get("theme") ?? "light";
const state = q.get("well") as NotchWellState | null;

function Page() {
  const [opened, setOpened] = useState(0);
  return (
    <div className="bay" style={{ position: "relative", width: Number(q.get("width") ?? 760), height: 240 }}>
      <Notch label="Run controls" open peek={{ icon: "play", text: "Run" }} drops={["names"]}>
        <style>{'.notch-content[data-drop~="names"] .pb-notch-well-name { display: none; }'}</style>
        <Key kind="primary" icon="play">
          Run
        </Key>
        {state ? (
          <NotchWell
            art={
              <svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="currentColor" aria-hidden="true">
                <rect x="3.5" y="2.5" width="17" height="11" rx="1.5" />
              </svg>
            }
            name="Uno R3"
            title="Arduino Uno R3 on ttyACM0"
            onOpen={() => setOpened((n) => n + 1)}
            state={state}
            says={{ ready: "Ready", away: "Not plugged in", busy: "Building", holds: "Uploaded 20:31" }[state]}
            progress={state === "busy" ? 0.5 : undefined}
          >
            <Key size="sm">{state === "holds" ? "End it" : "Upload"}</Key>
          </NotchWell>
        ) : (
          <>
            <NotchSep />
            <NotchTime value="0.0" unit="/ 10 s" />
          </>
        )}
        <NotchChip title="Run settings">RK4 · dt 0.01 s</NotchChip>
      </Notch>
      <output id="opened">{opened}</output>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
