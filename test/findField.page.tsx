// The find field on its own and in a dialog (findFieldBrowser.test.ts): what it holds, what it was asked to do on
// `window.done`, and whether its dialog is still open. `?words=` opens it with words; `?help` opens Help on them.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { FindField } from "../src/controls/FindField.tsx";
import { Dialog } from "../src/dialogs/Dialog.tsx";
import { HelpWindow } from "../src/help/Help.tsx";

type Page = { done: string[] };
const page = window as unknown as Page;
page.done = [];
const did = (what: string) => page.done.push(what);
const asked = new URLSearchParams(location.search);
const opened = asked.get("words") ?? "";

function Shown() {
  const [open, setOpen] = useState(true);
  const [words, setWords] = useState(opened);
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
const provider = {
  items: () => [{ id: "valve", title: "Tank.Valve" }],
  page: () => ({ title: "Tank.Valve", kind: "class", text: "A valve." }),
};

/** Help as F1 on a part opens it, with the part's name already in its field. */
function Help() {
  const [open, setOpen] = useState(true);
  return (
    open && (
      <HelpWindow app="Articula" provider={provider} query={opened} onClose={() => (did("closed"), setOpen(false))} />
    )
  );
}
createRoot(document.getElementById("root")!).render(asked.has("help") ? <Help /> : <Shown />);
