// The find field on its own and in a dialog (findFieldBrowser.test.ts): what it holds, what it was asked to do on
// `window.done`, and whether its dialog is still open.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { FindField } from "../src/controls/FindField.tsx";
import { Dialog } from "../src/dialogs/Dialog.tsx";

type Page = { done: string[] };
const page = window as unknown as Page;
page.done = [];
const did = (what: string) => page.done.push(what);

function Shown() {
  const [open, setOpen] = useState(true);
  const [words, setWords] = useState("");
  return (
    open && (
      <Dialog type="sheet" title="Find" onClose={() => (did("closed"), setOpen(false))}>
        <FindField
          label="Find a signal"
          value={words}
          onChange={setWords}
          onEnter={() => did("enter")}
          onKeyDown={(e) => did(`key ${e.key}`)}
        />
      </Dialog>
    )
  );
}
createRoot(document.getElementById("root")!).render(<Shown />);
