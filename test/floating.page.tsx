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

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="key" id="open" onClick={() => setOpen(true)}>
        Tune
      </button>
      {open && (
        <FloatingWindow
          name="test.tune"
          sizes={{ size: { w: 420, h: 360 }, min: { w: 300, h: 220 } }}
          title="Tune"
          tags={["running"]}
          onClose={() => {
            did.push("closed");
            setOpen(false);
          }}
          actions={
            <>
              <Key kind="quiet">Reset</Key>
              <Key kind="primary">Keep</Key>
            </>
          }
        >
          {Array.from({ length: 30 }, (_, i) => (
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
