// The page itemListBrowser.test.ts drives in Chromium: ItemList lists as apps make them. `?list=` picks one:
// "layers" (keys, movable, ids that stay), "places" (ids that are places, as a list of shapes by index),
// "connectors" (controls, one chosen), "marks" (own tiles, a field, a waiting row, folded strokes, rows of different
// heights), "plain" (nothing to press), "many" (300 rows in a scrolling box). `?theme=dark`. window.state is what the
// app holds, window.moves every onMove it was asked for.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/tokens.css";
import "../src/ui.css";
import { ItemList, Key, moveItems, useTheme, type ListItem } from "../src/index.ts";

const q = new URLSearchParams(location.search);
const which = q.get("list") ?? "layers";
const w = window as unknown as {
  state: { order: string[]; chosen: string[]; open: boolean; renders: number };
  moves: { ids: string[]; to: number }[];
  choose: (ids: string[]) => void;
  drop: (id: string) => void;
};
w.moves = [];

const art = (
  <svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor">
    <rect x="4" y="4" width="20" height="20" rx="4" />
  </svg>
);
const trash = (name: string, remove: () => void) => (
  <Key size="sm" kind="quiet" round icon="trash" label={`Delete ${name}`} onClick={remove} />
);
const NAMES =
  which === "many"
    ? Array.from({ length: 300 }, (_, i) => `row${i + 1}`)
    : which === "marks"
      ? ["one", "two", "pen", "gone", "box"]
      : ["a", "b", "c", "d", "e"];

function Page() {
  useTheme(q.get("theme") === "dark" ? "dark" : "light");
  const [order, setOrder] = useState(NAMES);
  const [chosen, setChosen] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const places = which === "places";
  const remove = (id: string) => setOrder((all) => all.filter((x) => x !== id));
  w.state = { order, chosen, open, renders: (w.state?.renders ?? 0) + 1 };
  w.choose = setChosen;
  w.drop = remove;
  const item = (id: string, at: number): ListItem => {
    const base = { id: places ? String(at) : id, mark: art as ListItem["mark"], name: id, sub: `what ${id} is` };
    if (which === "plain") return { ...base, mark: id === "a" ? "👩‍🚀 astronaut" : art };
    if (which === "connectors")
      return {
        ...base,
        end: (
          <>
            <button type="button" className="key sm" data-side={id} onClick={(e) => e.currentTarget.focus()}>
              side
            </button>
            <span className="well sm" style={{ width: 40 }}>
              <input aria-label={`${id} at`} defaultValue="50" />
            </span>
          </>
        ),
      };
    if (which !== "marks") return { ...base, keys: trash(id, () => remove(id)) };
    if (id === "one")
      return {
        ...base,
        bare: true,
        mark: <span className="pb-marks mark">1</span>,
        body:
          chosen.length === 1 && chosen[0] === id ? (
            <input className="well sm" aria-label="Legend" value={text} onChange={(e) => setText(e.target.value)} />
          ) : undefined,
        keys: trash(id, () => remove(id)),
      };
    if (id === "gone")
      return {
        ...base,
        waiting: true,
        body: (
          <>
            <p>Its part is gone: it is not in the window now.</p>
            <div>
              <Key size="sm">Put it on a part…</Key>
              <Key size="sm" kind="quiet">
                Keep it where it was
              </Key>
            </div>
          </>
        ),
      };
    if (id === "pen")
      return {
        ...base,
        items: ["s1", "s2", "s3"].map((s) => ({ id: s, mark: art, name: s, sub: "stroke", keys: trash(s, () => {}) })),
        open,
        onOpen: setOpen,
      };
    return { ...base, keys: trash(id, () => remove(id)) };
  };
  const items = order.map(item);
  return (
    <>
      <button type="button" id="before">
        before
      </button>
      <div id="box" style={{ width: 320, padding: 8, ...(which === "many" ? { height: 400, overflow: "auto" } : {}) }}>
        <ItemList
          label={which}
          items={items}
          chosen={chosen}
          single={which === "connectors"}
          onChoose={(ids) => setChosen(ids)}
          onMove={
            which === "connectors" || which === "plain"
              ? undefined
              : (ids, to) => {
                  w.moves.push({ ids, to });
                  if (places) {
                    const next = moveItems(
                      order.map((name, i) => ({ id: String(i), name })),
                      ids,
                      to,
                    );
                    setOrder(next.map((x) => x.name));
                    setChosen(next.flatMap((x, i) => (ids.includes(x.id) ? [String(i)] : [])));
                  } else setOrder((all) => moveItems(all, ids, to, (x) => x));
                }
          }
        />
      </div>
      <button type="button" id="after">
        after
      </button>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
