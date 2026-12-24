import assert from "node:assert/strict";
import { test } from "node:test";
import { fitPanels, openedOrder, widestFit } from "../src/layout/panelFit.ts";

// Julix's row: Files 250, the Figure 320, the Workspace 300, the script at least 320
const panels = { l: 250, f: 320, r: 300 };
const open = { l: false, f: false, r: false };
// a card's footprint: its width (border-box, as in every app); a slim bar 38
const card = (w: number) => w,
  SLIM = 38;
const fit = (room: number, hidden = open, order = ["r", "l", "f"]) =>
  [...fitPanels({ room, main: 320, panels, hidden, order })].sort();

test("a window wide enough for everything folds nothing", () => {
  assert.deepEqual(fit(320 + card(250) + card(320) + card(300)), []);
  assert.deepEqual(fit(320 + 250 + 320 + 300 - 1), ["r"]);
  assert.deepEqual(fit(4000), []);
});

test("too narrow: the one opened last stays while it fits, then the others while they still fit", () => {
  // the Figure (opened last) and Files fit, the Workspace doesn't
  assert.deepEqual(fit(320 + card(320) + card(250) + SLIM), ["r"]);
  // only the Figure
  assert.deepEqual(fit(320 + card(320) + 2 * SLIM), ["l", "r"]);
  // not even the Figure: Files, opened before it, still fits
  assert.deepEqual(fit(320 + card(250) + 2 * SLIM), ["f", "r"]);
  // nothing fits: every open panel is a slim bar
  assert.deepEqual(fit(320 + 3 * SLIM), ["f", "l", "r"]);
  assert.deepEqual(fit(100), ["f", "l", "r"]);
});

test("a panel the user hid is never folded, and its slim bar is counted", () => {
  const hidden = { l: true, f: false, r: false };
  assert.deepEqual(fit(320 + card(320) + card(300) + SLIM, hidden), []);
  assert.deepEqual(fit(320 + card(320) + 2 * SLIM, hidden), ["r"]);
});

test("a panel not yet in the order counts as opened last; one not in `panels` is ignored", () => {
  assert.deepEqual(
    [...fitPanels({ room: 320 + card(300) + 2 * SLIM, main: 320, panels, hidden: open, order: ["f", "x"] })].sort(),
    ["f", "l"],
  );
});

test("opening moves a panel to the end, those opened together keeping their order", () => {
  assert.deepEqual(openedOrder(["r", "l", "f"], { r: true, l: false, f: false }, { r: false, l: false, f: false }), [
    "l",
    "f",
    "r",
  ]);
  assert.deepEqual(openedOrder(["r", "l", "f"], { r: true, l: true, f: true }, { r: false, l: false, f: false }), [
    "r",
    "l",
    "f",
  ]);
  assert.deepEqual(openedOrder(["r", "l", "f"], { r: true, l: false, f: true }, { r: false, l: false, f: false }), [
    "l",
    "r",
    "f",
  ]);
  assert.deepEqual(openedOrder(["r", "l", "f"], open, { r: true, l: false, f: false }), ["r", "l", "f"]); // hiding moves nothing
  // a panel the app gained since (another view mode's) joins the order, and opening it moves it to the end too
  assert.deepEqual(openedOrder(["r"], { r: false, fl: true }, { r: false, fl: false }), ["r", "fl"]);
  assert.deepEqual(openedOrder(["r"], { r: true, fl: false }, { r: false, fl: false }), ["fl", "r"]);
});

test("a panel floating over another needs no room while that one is docked, and its own once that one folds", () => {
  // Articula: Files 272, Simulate 420, the Variables sheet 396 over Simulate, the stage at least 420
  const ps = { l: 272, r: 420, v: 396 };
  const f = (
    room: number,
    hidden: Record<string, boolean> = { l: false, r: false, v: false },
    order = ["l", "r", "v"],
  ) => [...fitPanels({ room, main: 420, panels: ps, hidden, order, floats: { v: "r" } })].sort();
  // room for Files and Simulate: the sheet lies over Simulate and takes nothing more
  assert.deepEqual(f(420 + 272 + 420 + SLIM), []);
  // Simulate folds: the sheet needs its own room, here none, so it folds too
  assert.deepEqual(f(420 + 272 + 2 * SLIM), ["r", "v"]);
  // Simulate folded but room for the sheet (Files folding first, opened before it)
  assert.deepEqual(f(420 + 396 + 2 * SLIM), ["l", "r"]);
  // Simulate hidden by the user: the sheet is a panel like any other
  assert.deepEqual(f(420 + 272 + 396 + SLIM, { l: false, r: true, v: false }), []);
  assert.deepEqual(f(420 + 272 + 2 * SLIM, { l: false, r: true, v: false }), ["v"]);
});

test("the widest a panel goes is what the script and the others leave it: one pixel more would fold one", () => {
  const order = ["r", "l", "f"];
  const room = 320 + 250 + 320 + 300 + 100;
  const widest = (id: string, hidden: Record<string, boolean> = open, w = room) => {
    const args = { room: w, main: 320, panels, hidden };
    return widestFit({ ...args, id, folded: fitPanels({ ...args, order }) });
  };
  assert.equal(widest("l"), 350);
  const folds = (l: number) => fitPanels({ room, main: 320, panels: { ...panels, l }, hidden: open, order }).size;
  assert.deepEqual([folds(350), folds(351)], [0, 1]);
  // a hidden one counts as its slim bar, and has no drag to limit
  assert.equal(widest("l", { ...open, f: true }), 350 + 320 - SLIM);
  assert.equal(widest("f", { ...open, f: true }), undefined);
  // nor has a folded one, which may lie over the script, nor a panel the fit doesn't hold
  assert.equal(widest("r", open, 320 + card(320) + card(250) + SLIM), undefined);
  assert.equal(widest("l", open, 320 + card(320) + card(250) + SLIM), 250);
  assert.equal(widest("b"), undefined);
});

test("a panel lying over a docked one takes no room from the others, and has no limit of the row's", () => {
  const ps = { l: 272, r: 420, v: 396 };
  const widest = (id: string, hidden: Record<string, boolean>) => {
    const args = { room: 420 + 272 + 420 + SLIM + 50, main: 420, panels: ps, hidden, floats: { v: "r" } };
    return widestFit({ ...args, id, folded: fitPanels({ ...args, order: ["l", "r", "v"] }) });
  };
  const all = { l: false, r: false, v: false };
  assert.equal(widest("l", all), 272 + 50);
  assert.equal(widest("v", all), undefined);
  // Simulate hidden, the sheet is a panel like any other
  assert.equal(widest("l", { ...all, r: true }), 420 + 272 + 420 + SLIM + 50 - 420 - SLIM - 396);
});
