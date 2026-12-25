// The page keysChange.test.ts opens: my editor, whose keys `window.keys(mode)` changes, and a second person's, which
// gets what mine changes, as a live file's would (`window.sent` counts what went). `?keys=` is what mine opens with.
// My editor keeps its file while it is not shown (`window.show(false)`), as a tab's does.
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { EditorView } from "@codemirror/view";
import "../../src/tokens.css";
import "../../src/ui.css";
import {
  DEFAULT_EDITOR_SETTINGS,
  DocStates,
  Editor,
  languageFor,
  type EditorSettings,
} from "../../src/editor/index.ts";

type Keys = EditorSettings["keymap"];
const w = window as unknown as {
  mine: EditorView | null;
  theirs: EditorView | null;
  sent: number;
  keys: (keys: Keys) => void;
  show: (on: boolean) => void;
};
const states = new DocStates();
w.sent = 0;
const relay = EditorView.updateListener.of((u) => {
  if (!u.docChanged) return;
  w.sent++;
  w.theirs?.dispatch({ changes: u.changes });
});
const TEXT = "abc = 1\ndef = 22\n";

function Page() {
  const [keymap, setKeys] = useState((new URLSearchParams(location.search).get("keys") ?? "standard") as Keys);
  // applied before the call returns, as a menu's click applies it
  w.keys = (keys) => flushSync(() => setKeys(keys));
  const [shown, setShown] = useState(true);
  w.show = setShown;
  return (
    <div style={{ width: 500 }}>
      {(["mine", "theirs"] as const).map((who) => (
        <div key={who} style={{ height: 160 }}>
          {(who === "theirs" || shown) && (
            <Editor
              ariaLabel={who}
              path={who}
              states={states}
              language={languageFor("a.jl")}
              settings={who === "mine" ? { ...DEFAULT_EDITOR_SETTINGS, keymap } : DEFAULT_EDITOR_SETTINGS}
              appTheme="light"
              value={TEXT}
              extra={who === "mine" ? relay : undefined}
              onView={(v) => {
                w[who] = v;
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
