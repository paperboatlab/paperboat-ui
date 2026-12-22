// The page panelFootBrowser.test.ts opens in Chromium: a bay as Julix builds it, a card over a bottom panel whose strip
// holds a notch (Panel `foot`), a key with a tooltip at the strip's left end (tipsRef) and the hide key at its right.
// `?w=<bay width>`, `?hidden=1`, `?toast=1`, `?foot=0` (the panel without `foot`, as every other app has it), `?theme=dark`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key, Notch, NotchChip, Panel, tipsRef, useTheme } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const footed = q.get("foot") !== "0";
const w = window as unknown as { toggle: () => void; dockOpen: (open: boolean) => void };

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [hidden, setHidden] = useState(q.get("hidden") === "1");
  const [open, setOpen] = useState(false);
  w.toggle = () => setHidden((h) => !h);
  w.dockOpen = setOpen;
  const dock = (
    <Notch
      label="Run controls"
      open={open}
      onOpenChange={setOpen}
      shortcut={null}
      peek={<span>Run</span>}
      avoid={[".pb-foot-start", ".pb-foot-end"]}
    >
      <Key size="sm" kind="primary" id="run">
        Run
      </Key>
      <NotchChip id="chip" data-tip={"Julia 1.11.9\nLast run 3.8 s"}>
        Idle
      </NotchChip>
      <span style={{ whiteSpace: "nowrap" }}>a long readout that wants a wide bay, a long readout</span>
    </Notch>
  );
  return (
    <div
      ref={tipsRef}
      className="bay"
      style={{
        width: Number(q.get("w") ?? 900),
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        gap: 14,
      }}
    >
      <section className="panel" data-focus style={{ flex: 1 }}>
        <textarea id="main" defaultValue="the script" />
      </section>
      <Panel
        name="REPL"
        side="bottom"
        showName={!footed}
        head={
          footed ? (
            <Key size="sm" kind="quiet" id="name" data-tip="3 runs">
              REPL
            </Key>
          ) : undefined
        }
        hidden={hidden}
        onHidden={setHidden}
        className="low"
        foot={footed ? dock : undefined}
      >
        <input id="input" aria-label="expression" />
      </Panel>
      {!footed && dock}
      {q.get("toast") === "1" && (
        <div className="toasts">
          <div className="toast">Starting Julia</div>
        </div>
      )}
    </div>
  );
}
document.body.insertAdjacentHTML(
  "beforeend",
  "<style>*, *::before, *::after { box-sizing: border-box; } .low { height: 220px } .low > .panel-body { display: flex; flex-direction: column; justify-content: flex-end }</style>",
);
createRoot(document.getElementById("root")!).render(<Page />);
