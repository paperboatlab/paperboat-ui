// The page capsLock.test.ts opens in Chromium: the editor with each mode's keys, and two keys of an app's own on one
// letter. `window.views[id]` is each editor's CodeMirror view, `window.ran` the app's keys that ran.
import { createRoot } from "react-dom/client";
import type { EditorView } from "@codemirror/view";
import "../../src/tokens.css";
import "../../src/ui.css";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor } from "../../src/editor/index.ts";

const w = window as unknown as { views: Record<string, EditorView | null>; ran: string[] };
w.views = {};
w.ran = [];
const ran = (name: string) => () => {
  w.ran.push(name);
  return true;
};

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "grid", gap: 8, padding: 8, width: 520 }}>
    {(["standard", "vim", "helix"] as const).map((id) => (
      <div key={id} id={id} style={{ height: 150, border: "1px solid var(--line)" }}>
        <Editor
          ariaLabel={id}
          language={languageFor("a.txt")}
          settings={{ ...DEFAULT_EDITOR_SETTINGS, keymap: id }}
          appTheme="light"
          value=""
          keys={[
            { key: "Mod-s", run: ran("save") },
            { key: "Mod-Shift-s", run: ran("save as") },
          ]}
          onView={(v) => {
            w.views[id] = v;
          }}
        />
      </div>
    ))}
  </div>,
);
