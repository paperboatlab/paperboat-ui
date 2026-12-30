// The page dialogOnTopBrowser.test.ts opens in Chromium: a question that stays on top (Dialog's `onTop`) and a window of
// the app's, rendered after it, with a field that asks for the keys itself. `window.ask()` and `window.other(open)`.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Dialog, Key, Select } from "../src/index.ts";

const ROLES = [
  { value: "member", label: "Member" },
  { value: "guest", label: "Guest" },
];

function Page() {
  const [question, setQuestion] = useState(false);
  const [other, setOther] = useState(false);
  const [role, setRole] = useState("member");
  Object.assign(window, { ask: () => setQuestion(true), other: setOther });
  return (
    <>
      <button type="button">The page's key</button>
      {question && (
        <Dialog
          type="form"
          title="Question"
          onTop
          onClose={() => setQuestion(false)}
          actions={<Key kind="primary">Join</Key>}
        >
          <input aria-label="Your name" defaultValue="Tom" />
          <Select label="Role" value={role} options={ROLES} onChange={setRole} />
        </Dialog>
      )}
      {other && (
        <Dialog type="form" title="Hubs" onClose={() => setOther(false)}>
          <input aria-label="Hub name" />
          <input aria-label="Find" autoFocus />
        </Dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
