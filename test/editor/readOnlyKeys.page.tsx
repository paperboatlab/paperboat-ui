// The page readOnlyKeys.test.ts opens in Chromium: Vim, Helix and Standard, each in a read-only editor, and Vim and
// Helix in one that can be edited, over the same text. `window.views[id]` is each editor's CodeMirror view.
import { createRoot } from "react-dom/client";
import type { EditorView } from "@codemirror/view";
import "../../src/tokens.css";
import "../../src/ui.css";
import { DEFAULT_EDITOR_SETTINGS, Editor, languageFor, reloadText } from "../../src/editor/index.ts";

const TEXT = Array.from({ length: 40 }, (_, i) => `line${i + 1} alpha beta gamma`).join("\n");
const cases = [
  { id: "vim-ro", keymap: "vim", readOnly: true },
  { id: "helix-ro", keymap: "helix", readOnly: true },
  { id: "standard-ro", keymap: "standard", readOnly: true },
  { id: "vim-rw", keymap: "vim", readOnly: false },
  { id: "helix-rw", keymap: "helix", readOnly: false },
] as const;

const views: Record<string, EditorView | null> = {};
(window as unknown as { views: typeof views; reloadText: typeof reloadText }).views = views;
(window as unknown as { reloadText: typeof reloadText }).reloadText = reloadText;

createRoot(document.getElementById("root")!).render(
  <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 8, width: 520 }}>
    {cases.map((c) => (
      <div key={c.id} id={c.id} style={{ height: 150, border: "1px solid var(--line)" }}>
        <Editor
          ariaLabel={c.id}
          language={languageFor("a.txt")}
          settings={{ ...DEFAULT_EDITOR_SETTINGS, keymap: c.keymap }}
          appTheme="light"
          value={TEXT}
          readOnly={c.readOnly}
          onView={(v) => {
            views[c.id] = v;
          }}
        />
      </div>
    ))}
  </div>,
);
