// The page dialogScrollBrowser.test.ts drives: a Dialog with as much in it as the test says (`window.at.show`), and
// beside it, on the page, a plain box that scrolls and one that hides its bar.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Dialog, type DialogType } from "../src/dialogs/Dialog.tsx";
import { applyScale } from "../src/theme/scale.ts";

type Show = { rows: number; keys?: boolean; type?: DialogType };
type Page = { at: { show: (s: Show) => void; scale: typeof applyScale } };
const page = window as unknown as Page;

function Demo() {
  const [show, set] = useState<Show>({ rows: 2 });
  page.at = { show: set, scale: applyScale };
  return (
    <>
      <div id="plain" style={{ width: 100, height: 80, overflow: "auto" }}>
        <div style={{ height: 300 }} />
      </div>
      <div id="hidden" style={{ width: 100, height: 80, overflow: "auto", scrollbarWidth: "none" }}>
        <div style={{ height: 300 }} />
      </div>
      <Dialog
        type={show.type ?? "sheet"}
        title="Run settings"
        tags={["scratchpad"]}
        onClose={() => {}}
        actions={
          show.keys !== false && (
            <>
              <Key kind="quiet">Reset</Key>
              <span className="grow" />
              <Key>Close</Key>
            </>
          )
        }
      >
        <p>For the next run.</p>
        {Array.from({ length: show.rows }, (_, i) => (
          <label key={i} className="set-row">
            <span className="sl">
              <b>Setting {i + 1}</b>
              <small>what it does</small>
            </span>
            <input className="well" aria-label={`Setting ${i + 1}`} />
          </label>
        ))}
      </Dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Demo />);
