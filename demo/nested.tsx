// A row dragged by its grip to any place among rows that hold rows (src/controls/gripDrag.ts): `npm run demo`, then open
// demo/nested.html. The list scrolls, a drop moves the row, and the key's thing can be dragged in. `?theme=dark`,
// `?zoom=1.25`. test/gripDragBrowser.test.ts drives it: window.drops is each drop (what, into which row, "" for none,
// and before which one there), window.lifts each drag's start and end, window.clicks counts the key's clicks.
import "../src/tokens.css";
import "../src/ui.css";
import { type DropPlace, pressGrip } from "../src/index.ts";

type Spot = { in: string; before: string };
const q = new URLSearchParams(location.search);
const w = window as unknown as { drops: [string, string, string][]; clicks: number; lifts: boolean[] };
Object.assign(w, { drops: [], clicks: 0, lifts: [] });
document.documentElement.dataset.app = "malachite";
document.documentElement.dataset.theme = q.get("theme") ?? "light";
document.documentElement.style.zoom = q.get("zoom") ?? "";
document.body.style.cssText =
  "margin: 0; background: var(--bg); color: var(--text); font: var(--size-sm) var(--font-sans)";

/** Each row: its id, what it says, and the rows in it (`[]`: it can hold some, and has none yet). */
type Row = [id: string, says: string, inside?: Row[]];
const ROWS: Row[] = [
  ["a", "Weigh the pendulum"],
  [
    "b",
    "For each angle",
    [
      ["b1", "Hold it at the angle"],
      ["b2", "Three times", [["deep", "Let go and measure"]]],
    ],
  ],
  ["empty", "When a run is bad", []],
  ["c", "Take the mean"],
  ["d", "Draw the curve"],
  ["e", "Fit the friction"],
  ["f", "Compare with the model"],
  ["g", "Write it down"],
  ["h", "Put it all away"],
];
const list = document.createElement("div");
list.id = "list";
list.style.cssText = "height: 330px; width: 420px; overflow: auto; margin: 20px 40px; border: 1px solid var(--line)";

const rowsIn = (l: Element) => [...l.children].filter((r): r is HTMLElement => r.matches(".node"));
/** Before each row of each list, and at its end; none in the row that is dragged. */
function places(dragged: Element | null): DropPlace<Spot>[] {
  return [list, ...list.querySelectorAll<HTMLElement>(".in")].flatMap((l) => {
    if (dragged?.contains(l)) return [];
    const { left, right, top } = l.getBoundingClientRect(),
      rows = rowsIn(l),
      at = (y: number, before: string) => ({ at: { in: l.dataset.in ?? "", before }, y, left, right });
    return [
      ...rows.map((r) => at(r.getBoundingClientRect().top, r.id)),
      at(rows.at(-1)?.getBoundingClientRect().bottom ?? top + 10, ""),
    ];
  });
}
const drag = (e: PointerEvent, id: string, says: string) => {
  const row = document.getElementById(id)?.closest(".node") ?? null;
  return pressGrip<Spot>(e, list, {
    copy: () => says,
    places: () => places(row),
    onDrop: (to) => {
      w.drops.push([id, to.in, to.before]);
      const into = list.querySelector(`[data-in="${to.in}"]`) ?? list,
        before = document.getElementById(to.before);
      if (row !== before) into.insertBefore(row ?? node([`new${w.drops.length}`, says]), before);
    },
    onLift: (up) => {
      w.lifts.push(up);
      if (row instanceof HTMLElement) row.style.opacity = up ? "0.35" : "";
    },
  });
};

function node([id, says, inside]: Row): HTMLElement {
  const el = document.createElement("div"),
    row = document.createElement("div"),
    grip = document.createElement("button");
  el.className = "node";
  el.id = id;
  row.style.cssText = "display: flex; align-items: center; gap: 6px; height: 30px";
  grip.className = "row-grip";
  grip.setAttribute("aria-label", `Move ${says}`);
  grip.addEventListener("pointerdown", (e) => drag(e, id, says));
  row.append(grip, says);
  el.append(row);
  if (inside) {
    const box = document.createElement("div");
    box.className = "in";
    box.dataset.in = id;
    box.style.cssText = "margin-left: 30px; min-height: 20px; padding-bottom: 20px";
    box.append(...inside.map(node));
    el.append(box);
  }
  return el;
}
list.append(...ROWS.map(node));

const key = document.createElement("button");
key.className = "key sm";
key.id = "new";
key.textContent = "A new row";
key.style.cssText = "margin: 12px 40px 0; touch-action: none";
key.addEventListener("pointerdown", (e) => drag(e, "new", "A new row"));
key.addEventListener("click", () => w.clicks++);
document.body.append(key, list);
