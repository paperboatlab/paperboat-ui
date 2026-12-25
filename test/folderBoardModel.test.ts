// A folder's Board as its file keeps it and as the kit's Board takes it (folderBoardModel.ts; moved from Julix's
// boardModel.test.ts): the layout made from the cards, an arrangement written back into them with no two cards on one
// cell, Reset layout, a removal and its Undo, new names and files; a card dropped on a Board; a card split into its
// parts and the Undo; a pin. On the made-up apps of boardApps.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeptBoard } from "../src/board/boardFile.js";
import {
  type BoardCards,
  droppedCard,
  freshFile,
  freshId,
  freshName,
  keptLayout,
  kitCards as named,
  lastUsed,
  layoutChange,
  putBack,
  shownNames,
  takeOff,
  withDropped,
  withLayout,
  withPin,
  withSplit,
  withUnsplit,
} from "../src/board/folderBoardModel.ts";
import {
  arrange,
  moveInstrument,
  resizeInstrument,
  spanInstrument,
  withoutCard as layoutWithout,
} from "../src/board/layout.ts";
import type { FigureCard, RunCard } from "./boardApps.ts";

type Board = KeptBoard<FigureCard>;
type Dragged = { variable: string } | { figure: number; script: string; run?: string };
const FIGURES: BoardCards<FigureCard, Dragged> = {
  name: (c) =>
    c.kind === "variable" ? (c.name ?? c.id) : `Figure ${c.figure}${c.kind === "plot" ? ` · plot ${c.plot}` : ""}`,
  from: (c) => c.script,
  drag: {
    type: "application/x-figure",
    name: (d) => ("variable" in d ? d.variable : `Figure ${d.figure}`),
    size: (d) => ("variable" in d ? "S" : "L"),
    card: (d) =>
      "variable" in d
        ? { kind: "variable", name: d.variable }
        : { kind: "figure", script: d.script, figure: d.figure, ...(d.run ? { run: d.run } : {}) },
  },
};
const kitCards = (b: Board) => named(b, FIGURES);
/** The plots of the figure's card `id`, `count` of them. */
const split = (b: Board, id: string, count: number) => {
  const { kind: _kind, script, figure } = b.cards.find((c) => c.id === id) ?? { kind: "figure" };
  return withSplit(
    b,
    id,
    Array.from({ length: count }, (_, i) => ({ kind: "plot" as const, script, figure, plot: i + 1 })),
  );
};

const v = (id: string, more: Partial<FigureCard> = {}): FigureCard => ({
  id,
  kind: "variable",
  name: id,
  size: "M",
  ...more,
});
const BOARD: Board = {
  name: "B",
  columns: 6,
  cards: [{ id: "f", kind: "figure", script: "a.jl", figure: 1, size: "L" }, v("a"), v("b"), v("c", { size: "S" })],
};
const CELLS = { S: [1, 1], M: [2, 1], L: [2, 2], XL: [3, 3] } as const;
/** No two cards on one cell, and every card inside the columns. */
function fits(b: Board) {
  const taken = new Set<string>();
  for (const c of b.cards) {
    assert.ok(c.at, `${c.id} has a place`);
    const [w, h] = c.span ?? CELLS[c.size];
    assert.ok(c.at[0] + w <= b.columns, `${c.id} inside the columns`);
    for (let i = 0; i < w; i++)
      for (let j = 0; j < h; j++) {
        const k = `${c.at[0] + i},${c.at[1] + j}`;
        assert.ok(!taken.has(k), `${c.id}: ${k} is taken`);
        taken.add(k);
      }
  }
}
const arranged = (b: Board) => arrange(kitCards(b), keptLayout(b), b.columns);

test("the kit's cards and layout: named, each resizable, in the file's order; no layout until a card has a place", () => {
  const cards = kitCards(BOARD);
  assert.deepEqual(Object.keys(cards), ["f", "a", "b", "c"]);
  assert.deepEqual(
    { name: cards.f.name, size: cards.f.size, order: cards.f.order, resizable: cards.f.resizable },
    { name: "Figure 1", size: "large", order: 0, resizable: true },
  );
  assert.equal(cards.c.size, "compact");
  assert.equal(keptLayout(BOARD), undefined, "the automatic order: Reset layout is off");
  const placed: Board = {
    ...BOARD,
    cards: BOARD.cards.map((c, i) => (i === 1 ? { ...c, at: [4, 0], span: [2, 3] } : c)),
  };
  assert.deepEqual(keptLayout(placed)?.instruments?.[1], { block: "a", size: "normal", at: [4, 0], span: [2, 3] });
  assert.deepEqual(keptLayout(placed)?.instruments?.[0], { block: "f", size: "large" });
});

test("an arrangement written into the cards: what the kit shows, every card placed, none on another's cell", () => {
  // a card moved onto another: the kit lists it first so the other makes room; the file keeps the places it shows
  let b = withLayout(BOARD, moveInstrument(arranged(BOARD), "c", 0, 0));
  fits(b);
  assert.deepEqual(b.cards.find((c) => c.id === "c")?.at, [0, 0], "the moved card where it was put");
  assert.deepEqual(
    b.cards.map((c) => c.id),
    ["f", "a", "b", "c"],
    "the file's order kept",
  );
  const shown = arranged(b).instruments.map((p) => [p.block, p.col, p.row]);
  assert.deepEqual(
    shown,
    b.cards.map((c) => [c.id, c.at?.[0], c.at?.[1]]),
    "read again, the Board shows the same places",
  );
  // a size: the cards after it make room
  b = withLayout(b, resizeInstrument(arranged(b), "a", "xlarge"));
  fits(b);
  assert.equal(b.cards.find((c) => c.id === "a")?.size, "XL");
  // a corner: its own span, read as the preset it fits
  b = withLayout(b, spanInstrument(arranged(b), "b", 4, 2));
  fits(b);
  const span = b.cards.find((c) => c.id === "b");
  assert.deepEqual([span?.span, span?.size], [[4, 2], "L"]);
  // a size again drops the span
  b = withLayout(b, resizeInstrument(arranged(b), "b", "compact"));
  assert.deepEqual(
    [b.cards.find((c) => c.id === "b")?.span, b.cards.find((c) => c.id === "b")?.size],
    [undefined, "S"],
  );
  // Reset layout: the automatic order, each card at its size
  const reset = withLayout(b, undefined);
  assert.ok(reset.cards.every((c) => !c.at && !c.span));
  assert.deepEqual(
    reset.cards.map((c) => c.size),
    b.cards.map((c) => c.size),
  );
  // a layout's own tabs and decorations are not a Board's
  const tabbed = withLayout(BOARD, {
    columns: 6,
    tabs: ["x", "y"],
    instruments: [{ block: "a", at: [0, 0], tab: "y" }],
    decorations: [{ kind: "label", at: [0, 0] }],
  });
  fits(tabbed);
  assert.deepEqual(tabbed.cards.find((c) => c.id === "a")?.at, [0, 0]);
});

test("a size or a move is that card's change alone: two pages arranging different cards both hold", () => {
  const base = withLayout(BOARD, moveInstrument(arranged(BOARD), "c", 5, 0));
  const sizes = (b: Board) => Object.fromEntries(b.cards.map((c) => [c.id, c.size]));
  // on the Board it was made on, the change is what the kit showed
  const toXL = layoutChange(base, resizeInstrument(arranged(base), "a", "xlarge"));
  assert.deepEqual(toXL(base), withLayout(base, resizeInstrument(arranged(base), "a", "xlarge")));
  const fromAuto = moveInstrument(arranged(BOARD), "c", 5, 0);
  assert.deepEqual(layoutChange(BOARD, fromAuto)(BOARD), withLayout(BOARD, fromAuto), "from the automatic order too");
  // page A sizes a, page B sizes b, each on the same Board: made again on the other's, both sizes are kept
  const toS = layoutChange(base, resizeInstrument(arranged(base), "b", "compact"));
  for (const both of [toS(toXL(base)), toXL(toS(base))]) {
    assert.deepEqual(sizes(both), { ...sizes(base), a: "XL", b: "S" });
    fits(both);
  }
  // a move on one page and a size on the other: both kept
  const moved = layoutChange(base, moveInstrument(arranged(base), "c", 0, 5));
  const after = moved(toXL(base));
  assert.equal(after.cards.find((c) => c.id === "a")?.size, "XL");
  assert.deepEqual(after.cards.find((c) => c.id === "c")?.at, [0, 5]);
  fits(after);
  // a card another page removed meanwhile isn't brought back; a layout that only lost a removed card changes nothing
  const gone = takeOff(base, "c");
  assert.equal(moved(gone), gone);
  assert.equal(layoutChange(base, layoutWithout(keptLayout(base), "c"))(gone), gone);
  // Reset layout: every card in the automatic order, whatever the Board is now
  assert.ok(layoutChange(base, undefined)(toXL(base)).cards.every((c) => !c.at));
});

test("a card removed and put back by Undo, where it was", () => {
  const without = takeOff(BOARD, "a");
  assert.deepEqual(
    without.cards.map((c) => c.id),
    ["f", "b", "c"],
  );
  const back = putBack(without, BOARD.cards[1], 1);
  assert.deepEqual(back, BOARD);
  assert.equal(putBack(BOARD, BOARD.cards[1], 3), BOARD, "a card that is there already is not added twice");
});

test("a new Board's name and file, and the Board the key opens", () => {
  const b = (file: string, name: string) => ({ file, board: { name, columns: 6, cards: [] } });
  assert.equal(freshName([]), "Board 1");
  assert.equal(freshName([b("board-2", "Board 2"), b("x", "X")]), "Board 3");
  assert.equal(freshName([b("board-2", "Other")]), "Board 3", "a file taken by another Board's name is skipped");
  assert.equal(freshFile("Compare damping", [b("compare-damping", "x")]), "compare-damping-2");
  assert.equal(freshFile("Été", []), "été");
  // a file in the folder's boards that isn't a Board (F2): its name is never a new Board's
  assert.equal(freshName([], ["board-1"]), "Board 2");
  assert.equal(freshFile("Board 1", [], ["board-1"]), "board-1-2");
  assert.equal(freshName([b("x", "X")], ["board-2", "board-3"]), "Board 4");
  const list = [b("a", "A"), b("b", "B")];
  assert.equal(lastUsed(list, "b")?.file, "b");
  assert.equal(lastUsed(list, "gone")?.file, "a", "the one used last gone: the first");
  assert.equal(lastUsed([], "a"), undefined);
});

test("a dropped card: what the app makes of it, a fresh id, live or pinned", () => {
  assert.equal(freshId({ ...BOARD, cards: [v("c1"), v("c3")] }), "c4", "past the ids taken");
  assert.equal(freshId({ ...BOARD, cards: [] }), "c1");
  assert.equal(freshId(BOARD), "c5");
  assert.deepEqual(droppedCard(BOARD, { variable: "θ" }, FIGURES), {
    id: "c5",
    kind: "variable",
    name: "θ",
    size: "S",
  });
  assert.deepEqual(droppedCard(BOARD, { script: "a.jl", figure: 2 }, FIGURES), {
    id: "c5",
    kind: "figure",
    script: "a.jl",
    figure: 2,
    size: "L",
  });
  // an app whose card keeps the runs it was dropped with
  const RUNS: BoardCards<RunCard, { model: string; runs: string[] }> = {
    name: (c) => `Run ${c.runs}`,
    drag: {
      type: "application/x-run",
      name: (d) => `Run ${d.runs}`,
      size: () => "L",
      card: (d) => ({ ...d, pinned: d.runs.join() }),
    },
  };
  assert.deepEqual(droppedCard({ name: "B", columns: 6, cards: [] }, { model: "Drive", runs: ["1", "2"] }, RUNS), {
    id: "c1",
    model: "Drive",
    runs: ["1", "2"],
    pinned: "1,2",
    size: "L",
  });
});

test("cards that share a name: where each comes from, then numbered from the end of the file", () => {
  const fig = (id: string, script?: string): FigureCard => ({ id, kind: "figure", script, figure: 1, size: "M" });
  const names = (...cards: FigureCard[]) => [...shownNames({ ...BOARD, cards }, FIGURES).values()];
  assert.deepEqual(names(fig("a", "a.jl"), v("θ")), ["Figure 1", "θ"], "one of a name keeps it");
  assert.deepEqual(names(fig("a", "lab/a.jl"), fig("b", "b.jl")), ["Figure 1 · a.jl", "Figure 1 · b.jl"]);
  // the card first dropped is last in the file: it keeps the plain name, so a drop renames nothing
  assert.deepEqual(names(fig("b", "a.jl"), fig("a", "a.jl")), ["Figure 1 (2)", "Figure 1"]);
  assert.deepEqual(names(fig("c", "a.jl"), fig("b", "b.jl"), fig("a", "a.jl")), [
    "Figure 1 · a.jl (2)",
    "Figure 1 · b.jl",
    "Figure 1 · a.jl",
  ]);
});

test("a card dropped on a cell takes it, the others make room; on a tab or an empty Board, the automatic order", () => {
  const card = v("n");
  const on = withDropped(BOARD, card, { col: 4, row: 0 });
  assert.equal(on.cards[0].id, "n", "first in the file");
  assert.deepEqual(on.cards[0].at, [4, 0], "where it was let go");
  fits(on);
  const shown = arrange(kitCards(on), keptLayout(on), on.columns);
  const n = shown.instruments.find((i) => i.block === "n");
  assert.deepEqual([n?.col, n?.row], [4, 0], "the kit shows it there");
  // on a Board with kept places, too
  const kept = withLayout(BOARD, moveInstrument(arranged(BOARD), "c", 5, 0));
  const again = withDropped(kept, v("m"), { col: 0, row: 0 });
  assert.deepEqual(again.cards[0].at, [0, 0]);
  fits(again);
  // its tab: no cell, the automatic order, nothing else moved
  const tabbed = withDropped(BOARD, card);
  assert.deepEqual(
    tabbed.cards.map((c) => [c.id, c.at]),
    [["n", undefined], ...BOARD.cards.map((c) => [c.id, undefined])],
  );
  // an empty Board: the card, in the automatic order
  assert.deepEqual(withDropped({ ...BOARD, cards: [] }, card, { col: 3, row: 2 }).cards, [card]);
});

test("a split: one plot card per plot where the figure was in the file, each the figure's size, following it", () => {
  const { board, cards: plots } = split(BOARD, "f", 3);
  assert.deepEqual(
    board.cards.map((c) => c.id),
    [plots[0].id, plots[1].id, plots[2].id, "a", "b", "c"],
    "in the figure's place, in the order of its plots",
  );
  assert.deepEqual(plots, [
    { id: "c5", kind: "plot", script: "a.jl", figure: 1, plot: 1, size: "L" },
    { id: "c6", kind: "plot", script: "a.jl", figure: 1, plot: 2, size: "L" },
    { id: "c7", kind: "plot", script: "a.jl", figure: 1, plot: 3, size: "L" },
  ]);
  assert.equal(new Set(board.cards.map((c) => c.id)).size, board.cards.length, "every id its own");
  // in the automatic order: they show first, where the figure was
  const shown = arranged(board).instruments;
  assert.deepEqual(
    plots.map((p) => shown.find((i) => i.block === p.id)).map((i) => [i?.col, i?.row]),
    [
      [0, 0],
      [2, 0],
      [4, 0],
    ],
  );
  // a figure's own span: each plot takes it too
  const spanned = split({ ...BOARD, cards: [{ ...BOARD.cards[0], span: [3, 2] }] }, "f", 2).cards;
  assert.deepEqual(
    spanned.map((p) => [p.size, p.span]),
    [
      ["L", [3, 2]],
      ["L", [3, 2]],
    ],
  );
});

test("a split of a figure in a kept place: the first plot takes it, the next beside it while they fit, then below", () => {
  const kept = withLayout(BOARD, moveInstrument(arranged(BOARD), "f", 2, 1));
  const f = kept.cards.find((c) => c.id === "f");
  assert.deepEqual(f?.at, [2, 1]);
  const at = (r: ReturnType<typeof split>) => r.cards.map((p) => r.board.cards.find((c) => c.id === p.id)?.at);
  const two = split(kept, "f", 2);
  assert.deepEqual(at(two), [
    [2, 1],
    [4, 1],
  ]);
  fits(two.board);
  // three: two fit beside each other from column 2 of 6, the third goes on the rows below
  const three = split(kept, "f", 3);
  assert.deepEqual(at(three), [
    [2, 1],
    [4, 1],
    [2, 3],
  ]);
  fits(three.board);
  // the cards that were on the plots' cells made room; the others stayed
  const before = new Map(kept.cards.map((c) => [c.id, c.at]));
  const cells = (x: [number, number] | undefined, size: FigureCard["size"]) => {
    const [w, h] = CELLS[size];
    return Array.from({ length: w * h }, (_, i) => `${(x?.[0] ?? 0) + (i % w)},${(x?.[1] ?? 0) + Math.floor(i / w)}`);
  };
  const plotCells = new Set(at(three).flatMap((x) => cells(x as [number, number], "L")));
  for (const c of three.board.cards)
    if (before.has(c.id) && !cells(before.get(c.id), c.size).some((k) => plotCells.has(k)))
      assert.deepEqual(c.at, before.get(c.id), `${c.id} stays where it was`);
});

test("a split carries the pin; one part, or no such card, splits nothing", () => {
  const pinned = withPin(BOARD, "f", "2026-12-14T14:02:11Z");
  assert.equal(pinned.cards[0].pinned, "2026-12-14T14:02:11Z");
  const { cards: plots } = split(pinned, "f", 2);
  assert.deepEqual(
    plots.map((p) => p.pinned),
    ["2026-12-14T14:02:11Z", "2026-12-14T14:02:11Z"],
    "each plot keeps the same run",
  );
  assert.equal(split(BOARD, "f", 1).board, BOARD);
  assert.equal(split(BOARD, "nope", 2).board, BOARD);
});

test("a split's Undo: the Board as it was; after other changes, the plots go and the figure is back in its place", () => {
  const kept = withLayout(BOARD, moveInstrument(arranged(BOARD), "f", 2, 1));
  const fig = kept.cards[0];
  const { board: after, cards: plots } = split(kept, "f", 3);
  assert.equal(withUnsplit(after, kept, after, fig, plots), kept, "nothing else changed: exactly as it was");
  // a card removed meanwhile: the plots go, the figure is back first in the file at its place, the removal kept
  const changed = takeOff(after, "b");
  const back = withUnsplit(changed, kept, after, fig, plots);
  assert.deepEqual(
    back.cards.map((c) => c.id),
    ["f", "a", "c"],
  );
  assert.deepEqual(back.cards[0].at, [2, 1]);
  fits(back);
  // in the automatic order, too
  const auto = split(BOARD, "f", 2);
  const backAuto = withUnsplit(takeOff(auto.board, "a"), BOARD, auto.board, BOARD.cards[0], auto.cards);
  assert.deepEqual(backAuto.cards, [BOARD.cards[0], BOARD.cards[2], BOARD.cards[3]]);
});

test("a pin and off again: the rest of the card as it was", () => {
  const pinned = withPin(BOARD, "a", "2026-12-14T14:02:11Z");
  assert.deepEqual(pinned.cards[1], { ...BOARD.cards[1], pinned: "2026-12-14T14:02:11Z" });
  assert.deepEqual(withPin(pinned, "a", undefined), BOARD);
});
