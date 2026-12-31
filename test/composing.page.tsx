// The page composing.test.ts drives: New note's dialog, the search of Ctrl K, a TextField and a list under a search, one at a time
// (`window.show`), what each was told to do on `window.done`, and each keydown's `isComposing` on `window.writing`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Search } from "../src/commands/Search.tsx";
import { TextField } from "../src/controls/TextField.tsx";
import { AskDialog } from "../src/dialogs/AskDialog.tsx";
import { listKeys } from "../src/plot/bar/listKeys.ts";

type Page = { done: string[]; writing: boolean[]; show: (what: string) => void };
const page = window as unknown as Page;
page.done = [];
page.writing = [];
addEventListener("keydown", (e) => page.writing.push(e.isComposing), true);
const did = (what: string) => page.done.push(what);
const row = (label: string) => ({ id: label, label, group: "Commands", run: () => did(`ran ${label}`) });

function Shown() {
  const [shown, setShown] = useState("");
  page.show = setShown;
  const close = () => {
    did("closed");
    setShown("");
  };
  return (
    <>
      {shown === "ask" && (
        <AskDialog ask={{ title: "New note", label: "Name", ok: "Create", run: (v) => did(v) }} onClose={close} />
      )}
      {shown === "search" && <Search items={[row("日本の地図"), row("日本の歴史")]} onClose={close} />}
      {shown === "field" && (
        <>
          <TextField aria-label="name" value="" onDone={(v) => did(`took ${v}`)} />
          <button type="button">elsewhere</button>
        </>
      )}
      {shown === "list" && (
        <div onKeyDown={listKeys}>
          <input aria-label="Find a signal" />
          <button type="button" className="key">
            one
          </button>
          <button type="button" className="key">
            two
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Shown />);
