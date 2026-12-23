// A dialog over another (escapeBrowser.test.ts): the one above is opened or closed as an app does it once its work is done,
// from a timer, not in the press itself. `?gone`: the key that opened it leaves the dialog below meanwhile.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Dialog } from "../src/index.ts";

const gone = new URLSearchParams(location.search).has("gone");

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
        <Dialog title="Below" onClose={() => setBelow(false)}>
          {!(gone && done) && (
            <button type="button" id="open" onClick={() => setAbove(true)}>
              Open
            </button>
          )}
          <button type="button" id="later" onClick={() => setTimeout(() => setAbove(true), 0)}>
            Later
          </button>
          {above && (
            <Dialog title="Above" onClose={() => setAbove(false)}>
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

createRoot(document.getElementById("root")!).render(<Page />);
