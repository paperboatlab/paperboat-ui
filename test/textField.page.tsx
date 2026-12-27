// The page textField.test.ts drives: TextFields over values the test reads and changes (`window.at`), each text a field
// gave on `window.sets`. `slow` is taken only when the test says so, as a save on its way.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import "../src/canvas/canvas.css";
import { ParamRow } from "../src/canvas/ParamRow.tsx";
import { TextField } from "../src/controls/TextField.tsx";

const START = { name: "damping", slow: "one", count: "3", date: "2026-12-01", lines: "a, b", gone: "kept" };
type Values = typeof START;
type Page = {
  sets: [keyof Values, string][];
  at: { change: (v: Partial<Values>) => void; show: (gone: boolean) => void };
};
const page = window as unknown as Page;
page.sets = [];

function Fields() {
  const [v, setValues] = useState(START);
  const [shown, setShown] = useState(true);
  page.at = { change: (next) => setValues((o) => ({ ...o, ...next })), show: setShown };
  const done = (k: keyof Values) => (text: string) => {
    page.sets.push([k, text]);
    if (k !== "slow") setValues((o) => ({ ...o, [k]: text }));
  };
  return (
    <div style={{ width: 320 }}>
      <TextField aria-label="name" required value={v.name} onDone={done("name")} />
      <TextField aria-label="slow" value={v.slow} onDone={done("slow")} />
      <TextField aria-label="count" required pattern="\d+" value={v.count} onDone={done("count")} />
      <TextField aria-label="date" type="date" value={v.date} onDone={done("date")} />
      <ParamRow
        def={{ id: "lines", type: "text", default: "" }}
        value={v.lines}
        lines
        waits
        onChange={(t) => done("lines")(String(t))}
      />
      {shown && <TextField aria-label="gone" value={v.gone} onDone={done("gone")} />}
      <button type="button">elsewhere</button>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fields />);
