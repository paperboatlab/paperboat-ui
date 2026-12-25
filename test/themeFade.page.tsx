// themeFadeBrowser.test.ts's page: a button, a popover that closes on a press outside it, a text field and a CodeMirror
// line, under a long theme fade. window.heard is what each of them was told.
import "../src/ui.css";
import { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useDismiss } from "../src/dialogs/dismiss.tsx";
import { applyTheme } from "../src/theme/themeTransition.ts";

const heard: string[] = [];
const toggle = () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
Object.assign(window, { heard, toggle });
document.addEventListener("pointerdown", (e) => heard.push(`down:${(e.target as Element).id}`), true);

function Page() {
  const [open, setOpen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const code = useRef<HTMLDivElement>(null);
  useDismiss(box, () => setOpen(false), { enabled: open });
  useEffect(() => {
    const view = new EditorView({ doc: "one two three", parent: code.current! });
    Object.assign(window, { caret: () => view.state.selection.main.head });
    return () => view.destroy();
  }, []);
  const said = (what: string) => (e: { ctrlKey: boolean }) => heard.push(e.ctrlKey ? `${what}+ctrl` : what);
  return (
    <div style={{ display: "grid", gap: 40, padding: 40, justifyItems: "start" }}>
      <button type="button" id="a" style={{ width: 160, height: 40 }} onClick={said("a")}>
        A button
      </button>
      {open && (
        <div ref={box} id="popover">
          <button type="button" id="in" style={{ width: 160, height: 40 }} onClick={said("in")}>
            In the popover
          </button>
        </div>
      )}
      <input id="field" aria-label="Field" />
      <div id="code" ref={code} style={{ width: 300 }} />
    </div>
  );
}

applyTheme("light");
createRoot(document.getElementById("root")!).render(<Page />);
