// The shared diff viewer (`@paperboatlab/ui/diff`, paperboat-ui#349): `npm run demo`, then open demo/diff.html
// (?theme=dark). Two texts in, rows out: Unified and Split, line numbers, a long run of unchanged lines folded into
// a band you click to open, the counts in the head; then rows an app made itself, and the view when nothing changed.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { Key } from "../src/controls/Key.tsx";
import { Switch } from "../src/controls/controls.tsx";
import { DiffView, type DiffRow } from "../src/diff/index.ts";

const q = new URLSearchParams(location.search);

const BEFORE = `# Pump station

Runs the pump for an hour, then stops.

## Settings

- speed: 1200 rpm
- limit: 80 %
- mode: manual

## Notes

Check the pressure gauge before each run.
The valve closes by itself when the tank is full.
The filter is cleaned every month.
The motor is greased every year.
A run that is stopped early keeps its log.
A run that fails writes a red line in the log.
The tank's level is read from the sensor on the inlet.
The outlet's pressure is read from the gauge on the wall.
The station's own settings live in station.toml.

## Files

- station.toml
- runs/
`;

const AFTER = `# Pump station

Runs the pump for an hour, then stops.

## Settings

- speed: 1500 rpm
- limit: 80 %
- mode: auto
- ramp: 5 s

## Notes

Check the pressure gauge before each run.
The valve closes by itself when the tank is full.
The filter is cleaned every month.
The motor is greased every year.
A run that is stopped early keeps its log.
A run that fails writes a red line in the log.
The tank's level is read from the sensor on the inlet.
The outlet's pressure is read from the gauge on the wall.
The station's own settings live in station.toml.

## Files

- station.toml
- runs/
`;

// rows an app made itself, without line numbers: the view numbers them
const ROWS: DiffRow[] = [
  { kind: "same", text: "def step(u, dt):" },
  { kind: "del", text: "    return u + dt" },
  { kind: "add", text: "    return u + dt * gain" },
  { kind: "same", text: "" },
  { kind: "add", text: "def reset():" },
  { kind: "add", text: "    gain = 1.0" },
];

const page: React.CSSProperties = {
  minHeight: "100vh",
  boxSizing: "border-box",
  padding: "var(--space-5)",
  background: "var(--surface-panel)",
  color: "var(--text)",
  font: "var(--size-sm)/1.5 var(--font-sans)",
};
const column: React.CSSProperties = { maxWidth: 880, margin: "0 auto", display: "grid", gap: "var(--space-5)" };
const head: React.CSSProperties = { display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" };
const h2: React.CSSProperties = { margin: 0, font: "500 var(--size-md) var(--font-sans)" };
const note: React.CSSProperties = { margin: 0, color: "var(--text-muted)", fontSize: "var(--size-2xs)" };

function Page() {
  const [dark, setDark] = useState(q.get("theme") === "dark");
  const [wrap, setWrap] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [fold, setFold] = useState(true);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  return (
    <div style={page}>
      <div style={column}>
        <div style={head}>
          <h2 style={h2}>DiffView</h2>
          <span style={note}>
            <code>@paperboatlab/ui/diff</code>: data in, picture out
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: "var(--space-4)", alignItems: "center" }}>
            <Switch label="Wrap long lines" checked={wrap} onChange={setWrap} />
            <Switch label="Line numbers" checked={numbers} onChange={setNumbers} />
            <Switch label="Fold unchanged lines" checked={fold} onChange={setFold} />
            <Key size="sm" onClick={() => setDark((d) => !d)}>
              {dark ? "Light" : "Dark"}
            </Key>
          </span>
        </div>

        <section style={{ display: "grid", gap: "var(--space-2)" }}>
          <p style={note}>
            Two texts: a change at each end, a long unchanged run folded between them. Click the band to open it.
          </p>
          <DiffView
            before={BEFORE}
            after={AFTER}
            labels={{ before: "Saved", after: "Now" }}
            wrap={wrap}
            lineNumbers={numbers}
            collapseUnchanged={fold}
          />
        </section>

        <section style={{ display: "grid", gap: "var(--space-2)" }}>
          <p style={note}>Rows an app made itself, without line numbers, starting in Split.</p>
          <DiffView rows={ROWS} defaultMode="split" wrap={wrap} lineNumbers={numbers} collapseUnchanged={fold} />
        </section>

        <section style={{ display: "grid", gap: "var(--space-2)" }}>
          <p style={note}>The same text twice: nothing changed.</p>
          <DiffView before={AFTER} after={AFTER} />
        </section>
      </div>
    </div>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <Page />
    </StrictMode>,
  );
