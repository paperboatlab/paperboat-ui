// A dialog over another (escapeBrowser.test.ts): the one above is opened or closed as an app does it once its work is done,
// from a timer, not in the press itself. `?gone`: the key that opened it leaves the dialog below meanwhile. `?trash`: the
// trash as a view, its rows leaving as the server answers; the way back says so.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Trash, type TrashItem } from "../src/files/index.ts";
import { Dialog } from "../src/index.ts";

const gone = new URLSearchParams(location.search).has("gone");
const trash = new URLSearchParams(location.search).has("trash");

const TRASHED: TrashItem[] = ["a.md", "b.md", "c.md"].map((path) => ({
  id: path,
  path,
  kind: "file",
  time: "2026-12-06T12:00:00Z",
}));

function View() {
  const [list, setList] = useState(TRASHED);
  const [back, setBack] = useState(false);
  const drop = (t: TrashItem) => setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), 0);
  if (back) return <p id="back">The files</p>;
  return (
    <Trash
      list={list}
      onBack={() => setBack(true)}
      onRestore={drop}
      onDelete={drop}
      onEmpty={() => setTimeout(() => setList([]), 0)}
    />
  );
}

function Page() {
  const [below, setBelow] = useState(true);
  const [above, setAbove] = useState(false);
  const [done, setDone] = useState(false);
  const reset = () => (setBelow(true), setAbove(false), setDone(false));
  return (
    <>
      <button type="button" id="reset" onClick={reset}>
        Reset
      </button>
      {below && (
        <Dialog type="sheet" title="Below" onClose={() => setBelow(false)}>
          {!(gone && done) && (
            <button type="button" id="open" onClick={() => setAbove(true)}>
              Open
            </button>
          )}
          <button type="button" id="later" onClick={() => setTimeout(() => setAbove(true), 0)}>
            Later
          </button>
          {above && (
            <Dialog type="sheet" title="Above" onClose={() => setAbove(false)}>
              <button type="button" id="work" onClick={() => setTimeout(() => (setDone(true), setAbove(false)), 0)}>
                Work
              </button>
            </Dialog>
          )}
        </Dialog>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(trash ? <View /> : <Page />);
