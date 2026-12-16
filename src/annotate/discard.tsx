// The question before a picture's unsaved marks are dropped (paperboat-ui#450), the same for the screenshot's window
// and the picture editor, whatever way out was taken. The focus starts on Cancel, which keeps them.
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AskDialog, type Ask } from "../dialogs/AskDialog.tsx";

/** `leave(go)` runs `go` at once, or with something `unsaved` asks first; `element` is the question, to render. */
export function useDiscard(unsaved: boolean, note: string) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const leave = (go: () => void) => {
    if (!unsaved) return go();
    // a press beside the question leaves it up: the press that asked is often followed by another
    setAsk({ title: "Discard the changes?", note, ok: "Discard", danger: true, wait: true, run: go });
  };
  // on the body: inside the editor's own dialog it would be laid out, and clipped, as a part of it
  const element: ReactNode = ask && createPortal(<AskDialog ask={ask} onClose={() => setAsk(null)} />, document.body);
  return { leave, element, asking: !!ask };
}
