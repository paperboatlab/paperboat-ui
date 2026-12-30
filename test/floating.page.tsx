// The page floatingBrowser.test.ts drives: a window of an app's own (FloatingWindow) over a page with a key of its own,
// with more in it than fits. `window.did` is what the page heard.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { FloatingWindow } from "../src/dialogs/floating.tsx";
import { applyScale } from "../src/theme/scale.ts";

const did: string[] = [];
Object.assign(window, { did, scale: applyScale });
addEventListener("keydown", (e) => did.push(e.key));

// ?rows: how much it holds; ?what=room: the app says where it first stands, a box of its own
const q = new URLSearchParams(location.search);
const what = q.get("what");

function Page() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(Number(q.get("rows") ?? 30));
  return (
    <>
      <button type="button" className="key" id="open" onClick={() => setOpen(true)}>
        Tune
      </button>
      <button type="button" className="key" id="more" onClick={() => setRows((n) => n + 2)}>
        More
      </button>
      {what === "room" && (
        <div
          id="room"
          style={{ position: "absolute", left: 40, top: 120, width: 600, height: 500, visibility: "hidden" }}
        />
      )}
      {open && (
        <FloatingWindow
          name="test.tune"
          width={420}
          min={{ w: 300, h: 220 }}
          opensIn={what === "room" ? () => document.getElementById("room") : undefined}
          title="Tune"
          tags={["running"]}
          onClose={() => {
            did.push("closed");
            setOpen(false);
          }}
          actions={
            <>
              <span id="said" style={{ flex: 1 }}>
                kp 0.4
              </span>
              <Key kind="quiet">Reset</Key>
              <Key kind="primary">Keep</Key>
            </>
          }
        >
          {Array.from({ length: rows }, (_, i) => (
            <label key={i} className="set-row">
              <span className="sl">
                <b>Gain {i + 1}</b>
              </span>
              <input className="well" aria-label={`Gain ${i + 1}`} />
            </label>
          ))}
        </FloatingWindow>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
