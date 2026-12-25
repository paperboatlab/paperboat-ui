// The page variableRowBrowser.test.ts opens in Chromium: two variables as an app lists them, each open in place with its
// name and its type, and a key beside the list.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key, Select, VariableList, VariableRow } from "../src/index.ts";

const TYPES = ["number", "boolean", "enum"].map((value) => ({ value, label: value }));

function App() {
  const [list, setList] = useState([
    { name: "gain", type: "number" },
    { name: "mode", type: "number" },
  ]);
  const [open, setOpen] = useState(-1);
  const set = (i: number, patch: object) => setList((l) => l.map((v, k) => (k === i ? { ...v, ...patch } : v)));
  return (
    <div style={{ width: 300 }}>
      <VariableList>
        {list.map((v, i) => (
          <VariableRow
            key={i}
            name={v.name}
            type={v.type}
            open={open === i}
            onOpen={() => setOpen(open === i ? -1 : i)}
            onDismiss={() => setOpen(-1)}
          >
            <input className="well" defaultValue={v.name} onBlur={(e) => set(i, { name: e.target.value })} />
            <Select label="Type" value={v.type} options={TYPES} onChange={(type) => set(i, { type })} />
          </VariableRow>
        ))}
      </VariableList>
      <Key>Elsewhere</Key>
    </div>
  );
}

createRoot(document.getElementById("root") ?? document.body.appendChild(document.createElement("div"))).render(<App />);
