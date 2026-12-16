// ItemList in every state, light beside dark: `npm run demo`, then open demo/items.html. Layers (the shapes
// themselves as pictures, keys, several chosen, dragged), connectors (controls that always show, one chosen), marks (a
// number's own tile, a field under the chosen row, a waiting one with its reason and keys, folded pen strokes) and 300
// rows. Every list is live: click, Ctrl, Shift, the arrows, drag, Alt ↑ ↓.
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { ItemList, type ListItem } from "../src/controls/ItemList.tsx";
import { moveItems } from "../src/controls/itemListModel.ts";
import { Key } from "../src/controls/Key.tsx";
import { NumberField } from "../src/controls/NumberField.tsx";
import { Select } from "../src/controls/Select.tsx";
import { useTheme } from "../src/theme/theme.tsx";

type Shape = "rect" | "line" | "corner" | "ellipse" | "text";
type Layer = { id: string; shape: Shape; name: string; sub: string };

const LAYERS: Layer[] = [
  { id: "t", shape: "text", name: "LP", sub: "text, 12 px, ink" },
  { id: "e", shape: "ellipse", name: "Ellipse", sub: "15 × 15, red" },
  { id: "l", shape: "line", name: "Line", sub: "25,35 to 75,70, signal" },
  { id: "a", shape: "corner", name: "Line", sub: "25,20 to 80,75, muted" },
  { id: "r", shape: "rect", name: "Rectangle", sub: "80 × 80, ink" },
];

/** A shape in a 28 px box; its lines are the list's (--item-line). */
function Thumb({ shape }: { shape: Exclude<Shape, "text"> }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" fill="none">
      {shape === "rect" && <rect x="4" y="4" width="20" height="20" rx="4" stroke="var(--text)" />}
      {shape === "ellipse" && <circle cx="14" cy="14" r="10" stroke="var(--danger)" />}
      {shape === "line" && <polyline points="4,8 12,8 16,11 20,19 24,21" stroke="var(--accent)" />}
      {shape === "corner" && <polyline points="5,4 5,23 24,23" stroke="var(--text-muted)" />}
    </svg>
  );
}

const copyKeys = (name: string, duplicate: () => void, remove: () => void) => (
  <>
    <Key size="sm" kind="quiet" round icon="copy" label={`Duplicate ${name}`} onClick={duplicate} />
    <Key size="sm" kind="quiet" round icon="trash" label={`Delete ${name}`} onClick={remove} />
  </>
);

function Layers({ first = [], rows = LAYERS }: { first?: string[]; rows?: Layer[] }) {
  const [layers, setLayers] = useState(rows);
  const [chosen, setChosen] = useState(first);
  return (
    <ItemList
      label="Layers"
      flush
      items={layers.map((l) => ({
        id: l.id,
        mark: l.shape === "text" ? l.name : <Thumb shape={l.shape} />,
        name: l.name,
        sub: l.sub,
        keys: copyKeys(
          l.name,
          () => setLayers((all) => all.flatMap((x) => (x.id === l.id ? [x, { ...x, id: `${x.id}+` }] : [x]))),
          () => setLayers((all) => all.filter((x) => x.id !== l.id)),
        ),
      }))}
      chosen={chosen}
      onChoose={setChosen}
      onMove={(ids, to) => setLayers((all) => moveItems(all, ids, to))}
    />
  );
}

function Connectors() {
  const [chosen, setChosen] = useState(["u"]);
  const [ports, setPorts] = useState([
    { id: "u", type: "RealInput", side: "left", at: 50 },
    { id: "y", type: "RealOutput", side: "right", at: 50 },
  ]);
  const set = (id: string, patch: { side?: string; at?: number }) =>
    setPorts((all) => all.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  return (
    <ItemList
      label="Connectors"
      flush
      single
      items={ports.map((p) => ({
        id: p.id,
        mark: (
          <svg viewBox="0 0 28 28" aria-hidden="true" fill="currentColor">
            {p.type === "RealOutput" ? <circle cx="14" cy="14" r="5.5" /> : <path d="M9 7.5 20 14 9 20.5z" />}
          </svg>
        ),
        name: p.id,
        sub: p.type,
        end: (
          <>
            <Select
              label={`${p.id} side`}
              value={p.side}
              options={["left", "right", "top", "bottom"].map((v) => ({ value: v, label: v }))}
              onChange={(side) => set(p.id, { side })}
            />
            <span className="well sm" style={{ width: 52 }}>
              <NumberField aria-label={`${p.id} at`} value={p.at} onChange={(at) => set(p.id, { at })} />
            </span>
          </>
        ),
      }))}
      chosen={chosen}
      onChoose={(ids) => setChosen(ids)}
    />
  );
}

type Mark = { id: string; n?: number; name: string; sub: string; waiting?: boolean; strokes?: number };
const MARKS: Mark[] = [
  { id: "1", n: 1, name: "Check the model first", sub: 'Number, label "Check"' },
  { id: "2", n: 2, name: "Number", sub: 'label "Files"' },
  { id: "arrow", name: "Arrow", sub: "at 760, 620 → at 930, 720" },
  { id: "pen", name: "Pen", sub: "3 strokes", strokes: 3 },
  { id: "3", n: 3, name: "Read the plot", sub: 'Number, label "Plots tab"', waiting: true },
  { id: "box", name: "Box", sub: "area 590, 290, 330, 190" },
];
const stroke = (i: number) => (
  <svg viewBox="0 0 28 28" aria-hidden="true" fill="none">
    <path
      d={["M5 17c4-9 7 3 11-3s5-3 7 0", "M5 15c5-8 8 8 18-2", "M5 14q5-4 9 0t9 0"][i]}
      stroke={["var(--danger)", "var(--text)", "var(--accent)"][i]}
    />
  </svg>
);

function Marks({ first = ["1"], open }: { first?: string[]; open?: boolean }) {
  const [marks, setMarks] = useState(MARKS);
  const [chosen, setChosen] = useState(first);
  const [unfolded, setUnfolded] = useState(!!open);
  const [legend, setLegend] = useState("Check the model first");
  const lone = chosen.length === 1 ? chosen[0] : "";
  const remove = (id: string) => setMarks((all) => all.filter((m) => m.id !== id));
  const item = (m: Mark): ListItem => ({
    id: m.id,
    bare: m.n !== undefined,
    mark:
      m.n !== undefined ? (
        <span className="pb-marks mark" data-app="articula">
          {m.n}
        </span>
      ) : m.strokes ? (
        stroke(0)
      ) : (
        <svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="var(--accent)">
          {m.id === "arrow" ? <path d="M6 8 22 20M13 20h9v-9" /> : <rect x="4" y="7" width="20" height="14" rx="3" />}
        </svg>
      ),
    name: m.id === "1" ? legend : m.name,
    sub: m.sub,
    waiting: m.waiting,
    keys: !m.strokes && (
      <Key size="sm" kind="quiet" round icon="trash" label={`Delete mark ${m.name}`} onClick={() => remove(m.id)} />
    ),
    body: m.waiting ? (
      <>
        <p>Its part is gone: label "Plots tab" is not in the window now.</p>
        <div>
          <Key size="sm">Put it on a part…</Key>
          <Key size="sm" kind="quiet">
            Keep it where it was
          </Key>
        </div>
      </>
    ) : (
      lone === m.id &&
      m.id === "1" && (
        <input
          className="well sm"
          aria-label="Legend of mark 1"
          value={legend}
          onChange={(e) => setLegend(e.target.value)}
        />
      )
    ),
    items: m.strokes
      ? ["Large pen", "Medium pen", "Small pen"].map((size, i) => ({
          id: `stroke${i}`,
          mark: stroke(i),
          name: "Pen",
          sub: size,
          keys: <Key size="sm" kind="quiet" round icon="trash" label={`Delete stroke ${i + 1}`} />,
        }))
      : undefined,
    open: m.strokes ? unfolded : undefined,
    onOpen: m.strokes ? setUnfolded : undefined,
  });
  return (
    <ItemList
      label="Marks"
      flush
      items={marks.map(item)}
      chosen={chosen}
      onChoose={setChosen}
      onMove={(ids, to) => setMarks((all) => moveItems(all, ids, to))}
    />
  );
}

const MANY: Layer[] = Array.from({ length: 300 }, (_, i) => ({
  id: `m${i}`,
  shape: (["rect", "ellipse", "line", "corner"] as const)[i % 4],
  name: `Shape ${i + 1}`,
  sub: "one of three hundred",
}));

function Card({
  title,
  note,
  children,
  height,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
  height?: number;
}) {
  return (
    <section className="panel" aria-label={title} style={{ width: 320 }}>
      <div className="panel-head">
        <b>{title}</b>
        <small>{note}</small>
      </div>
      <div className="panel-body" style={{ padding: "6px 8px", maxHeight: height }}>
        {children}
      </div>
    </section>
  );
}

function Column({ theme }: { theme: "theme-light" | "theme-dark" }) {
  return (
    <div
      className={theme}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        padding: 14,
        color: "var(--text)",
        background: "var(--surface-ground)",
      }}
    >
      <Card title="Layers" note="at rest">
        <Layers />
      </Card>
      <Card title="Layers" note="one chosen: its keys">
        <Layers first={["e"]} />
      </Card>
      <Card title="Layers" note="several chosen">
        <Layers first={["e", "l", "a"]} />
      </Card>
      <Card title="Layers" note="a long name">
        <Layers
          first={["t"]}
          rows={[
            {
              id: "t",
              shape: "text",
              name: "Second-order low-pass filter, cut-off at 1.6 kHz",
              sub: "text, 12 px, ink",
            },
          ]}
        />
      </Card>
      <Card title="Connectors" note="controls, one chosen">
        <Connectors />
      </Card>
      <Card title="Marks" note="a field, a waiting one, folded">
        <Marks />
      </Card>
      <Card title="Marks" note="unfolded, a stroke chosen">
        <Marks first={["stroke1"]} open />
      </Card>
      <Card title="300 rows" note="drag to an edge: it scrolls" height={260}>
        <Layers rows={MANY} />
      </Card>
    </div>
  );
}

function Demo() {
  useTheme("light");
  return (
    <div style={{ display: "flex", flexWrap: "wrap", font: "var(--size-sm) var(--font-sans)" }}>
      <Column theme="theme-light" />
      <Column theme="theme-dark" />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
