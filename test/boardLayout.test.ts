// The Board's layout (moved from Simplicial's web/test/boardLayout.test.ts with the Board, julix#224 stage 1): sizes,
// settings, the automatic order, tabs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, gridColumns, layoutOf, MAX_COLUMNS, MAX_ROW, readLayout, setSettings } from "../src/board/layout.ts";

test("an instrument's settings live in the layout and survive arrange → layoutOf", () => {
  const monitors = { sc: { kind: "x", size: "large" as const, x: 0, y: 0 }, g: { kind: "y", x: 0, y: 100 } };
  const a = arrange(monitors, undefined, 6);
  assert.equal(a.instruments.find((p) => p.block === "sc")?.size, "large"); // the size its toolkit asked for
  assert.equal(a.instruments.find((p) => p.block === "g")?.size, "normal");
  const saved = setSettings(a, "sc", { mode: "xy", trigger: { source: "a", level: 0.5 } });
  const again = layoutOf(arrange(monitors, saved, 6));
  assert.deepEqual(again.instruments?.find((i) => i.block === "sc")?.settings, {
    mode: "xy",
    trigger: { source: "a", level: 0.5 },
  });
  assert.equal(
    layoutOf(arrange(monitors, setSettings(arrange(monitors, saved, 6), "sc", {}), 6)).instruments?.find(
      (i) => i.block === "sc",
    )?.settings,
    undefined,
  );
});

test("a layout saved before settings were generic still opens: its `scope` table is the settings", () => {
  const monitors = { sc: { kind: "x", x: 0, y: 0 } };
  const old = { instruments: [{ block: "sc", scope: { window: 2 } }] } as never;
  assert.deepEqual(layoutOf(arrange(monitors, old, 6)).instruments?.[0].settings, { window: 2 });
});

test("the automatic order follows the `order` each instrument's toolkit gave it", () => {
  const monitors = { plot: { kind: "p", x: 0, y: 0 }, readout: { kind: "r", order: 0, x: 500, y: 0 } };
  assert.deepEqual(
    arrange(monitors, undefined, 6).instruments.map((p) => p.block),
    ["readout", "plot"],
  );
});

test("moving and sizing an instrument: what it lands on makes way, the layout records it", async () => {
  const { moveInstrument, resizeInstrument } = await import("../src/board/layout.ts");
  const monitors = { a: { kind: "g", x: 0, y: 0 }, b: { kind: "g", x: 100, y: 0 } };
  const a = arrange(monitors, undefined, 6);
  assert.deepEqual(
    a.instruments.map((p) => [p.block, p.col, p.row]),
    [
      ["a", 0, 0],
      ["b", 2, 0],
    ],
  );
  const moved = arrange(monitors, moveInstrument(a, "b", 0, 0), 6); // b takes a's cell; a moves on
  assert.deepEqual(
    moved.instruments.map((p) => [p.block, p.col, p.row]),
    [
      ["b", 0, 0],
      ["a", 2, 0],
    ],
  );
  const big = arrange(monitors, resizeInstrument(a, "a", "large"), 6);
  assert.deepEqual(
    big.instruments.find((p) => p.block === "a"),
    { block: "a", size: "large", col: 0, row: 0, w: 2, h: 2, tab: "" },
  );
});

test("tabs: the first makes two (what is there stays on Main), an empty one goes, the last one leaves one page", async () => {
  const { addTab, moveToTab, removeTab, renameTab, tabIsEmpty } = await import("../src/board/layout.ts");
  const monitors = { a: { kind: "g", x: 0, y: 0 } };
  const two = arrange(monitors, addTab(arrange(monitors, undefined, 6), "Tuning"), 6);
  assert.deepEqual(two.tabs, ["Main", "Tuning"]);
  assert.equal(two.instruments[0].tab, "Main");
  const moved = arrange(monitors, moveToTab(two, "a", "Tuning"), 6);
  assert.equal(moved.instruments[0].tab, "Tuning");
  assert.equal(tabIsEmpty(moved, "Main"), true);
  const renamed = arrange(monitors, renameTab(moved, "Tuning", "Run"), 6);
  assert.deepEqual([renamed.tabs, renamed.instruments[0].tab], [["Main", "Run"], "Run"]);
  const one = arrange(monitors, removeTab(renamed, "Main"), 6);
  assert.deepEqual([one.tabs, one.instruments[0].tab], [[], ""]);
  assert.equal(removeTab(renamed, "Run").tabs?.length, 2, "a tab with something on it stays");
});

test("decorations: a label takes cells, a rule none; on a narrower Board the rules hide and the rest flows", async () => {
  const { addDecoration, removeDecoration, rowsOf } = await import("../src/board/layout.ts");
  const monitors = { a: { kind: "g", x: 0, y: 0 } };
  const a = arrange(monitors, undefined, 6);
  const labelled = arrange(
    monitors,
    addDecoration(arrange(monitors, addDecoration(a, "label", ""), 6), "hline", ""),
    6,
  );
  assert.deepEqual(
    labelled.decorations.map((d) => [d.kind, d.col, d.row, d.w, d.h]),
    [
      ["label", 0, 1, 2, 1],
      ["hline", 0, 2, 6, 1],
    ],
  );
  assert.equal(rowsOf(labelled, ""), 3);
  const narrow = arrange(
    monitors,
    {
      columns: 6,
      instruments: [{ block: "a", at: [4, 0] }],
      decorations: [
        { kind: "label", text: "x", at: [0, 0] },
        { kind: "hline", at: [0, 1], span: 6 },
      ],
    },
    3,
  );
  assert.equal(narrow.narrowed, true);
  assert.deepEqual(
    narrow.decorations.map((d) => d.hidden),
    [false, true],
  );
  assert.deepEqual(
    narrow.instruments.map((p) => [p.col, p.row]),
    [[0, 1]],
    "the instrument follows the label in reading order, under it when it can't fit beside",
  );
  assert.equal(arrange(monitors, removeDecoration(labelled, 0), 6).decorations[0].kind, "hline");
});

test("a resizable instrument takes a custom span, up to the grid's columns each way", async () => {
  const { resizeInstrument, spanInstrument } = await import("../src/board/layout.ts");
  const monitors = { s: { kind: "scope", x: 0, y: 0, resizable: true }, d: { kind: "display", x: 1, y: 0 } };
  const a = arrange(monitors, undefined, 6);
  const wide = spanInstrument(a, "s", 5, 4);
  const s = arrange(monitors, wide, 6).instruments.find((p) => p.block === "s")!;
  assert.deepEqual([s.w, s.h, s.size], [5, 4, "xlarge"]);
  assert.deepEqual(wide.instruments!.find((i) => i.block === "s")!.span, [5, 4]);
  // Clamped: no wider than fits from its column, no taller than the columns.
  const placed = arrange(monitors, spanInstrument(a, "s", 99, 99), 6).instruments.find((p) => p.block === "s")!;
  assert.deepEqual([placed.w, placed.h], [6 - placed.col, 6]);
  assert.deepEqual(
    arrange(monitors, spanInstrument(a, "s", 1, 1), 6).instruments.find((p) => p.block === "s")!.size,
    "compact",
  );
  // A narrower Board clamps a saved span to its columns.
  const narrow = arrange(monitors, wide, 3).instruments.find((p) => p.block === "s")!;
  assert.deepEqual([narrow.w, narrow.h], [3, 3]);
  // Picking a preset drops the span.
  const back = resizeInstrument(arrange(monitors, wide, 6), "s", "normal");
  assert.equal(back.instruments!.find((i) => i.block === "s")!.span, undefined);
  // An instrument that can't resize ignores a span in the layout.
  const d = arrange(monitors, { instruments: [{ block: "d", span: [4, 4] }] }, 6).instruments.find(
    (p) => p.block === "d",
  )!;
  assert.deepEqual([d.w, d.h], [2, 1]);
});

test("readLayout (#397): a saved layout reads as it is; what the grid can't place is none", () => {
  const ok = {
    columns: 6,
    tabs: ["Main", "Tab 2"],
    instruments: [
      { block: "position", at: [0, 1], size: "compact" },
      { block: "scope", span: [3, 2], at: [2, 1], tab: "Tab 2", settings: { window: 2 }, note: "an app's own field" },
    ],
    decorations: [
      { kind: "label", text: "Position {position:.2f}", at: [0, 0], span: [2, 1], style: "heading" },
      { kind: "hline", at: [0, 3], span: 6 },
      { kind: "section", at: [2, 1], span: [2, 2], tab: "Tab 2" },
    ],
  };
  assert.deepEqual(readLayout(ok), ok, "what it doesn't know is left be");
  assert.deepEqual(readLayout({}), {}, "an empty layout is the automatic one");
  // a place off the grid (a ghost's) or a count of columns is a number, whatever its value: flows saved so read
  for (const odd of [
    { instruments: [{ block: "ghost", at: [-5, 999] }], later: true },
    { columns: 0 },
    { columns: 2.5 },
  ])
    assert.deepEqual(readLayout(odd), odd);
  for (const bad of [
    undefined,
    null,
    "x",
    5,
    [],
    { instruments: "nope" },
    { instruments: [null] },
    { instruments: [{ block: 5 }] },
    { instruments: [{ block: "time", size: "huge" }] },
    { instruments: [{ block: "time", span: [0, -1] }] },
    { instruments: [{ block: "time", span: [1.5, 1] }] },
    { instruments: [{ block: "time", at: "0,0" }] },
    { instruments: [{ block: "time", at: [0] }] },
    { instruments: [{ block: "time", settings: [] }] },
    { columns: "6" },
    { tabs: [1] },
    { decorations: [null] },
    { decorations: [{ kind: "blob", at: [0, 0] }] },
    { decorations: [{ kind: "label", at: [0, 0], span: [0, 1] }] },
    { decorations: [{ kind: "label", at: [0] }] },
    { decorations: "x" },
  ])
    assert.equal(readLayout(bad), null, JSON.stringify(bad));
});

test("a saved place off the grid is held to it where it is used: whole cells, inside the columns, a row from 0 to a limit", () => {
  const cards = {
    a: { kind: "x", size: "compact" as const, x: 0, y: 0 },
    b: { kind: "x", size: "compact" as const, x: 1, y: 0 },
  };
  const at = (layout: unknown, block = "a") => {
    const l = arrange(cards, layout as never, 6);
    const p = l.instruments.find((i) => i.block === block)!;
    return [p.col, p.row];
  };
  const one = (a: [number, number]) => ({ instruments: [{ block: "a", at: a }] });
  assert.deepEqual(at(one([-5, 999])), [0, MAX_ROW], "left of the grid, and a row past the limit");
  assert.deepEqual(at(one([1.5, 0])), [1, 0], "a cell is whole");
  assert.deepEqual(at(one([0, 1.9])), [0, 1]);
  assert.deepEqual(at(one([99, 0])), [5, 0], "inside the columns");
  assert.deepEqual(at(one([0, 1e15])), [0, MAX_ROW], "a huge row is no endless search or giant grid");
  assert.deepEqual(at(one([0, -3])), [0, 0], "a row is 0 or more");
  // the layout itself stays as it was saved until it is edited
  const saved = one([-5, 999]);
  arrange(cards, saved as never, 6);
  assert.deepEqual(saved.instruments[0].at, [-5, 999]);
  // a card it displaces still finds a free spot
  const two = {
    instruments: [
      { block: "a", at: [-5, 999] },
      { block: "b", at: [-5, 999] },
    ],
  };
  const placed = arrange(cards, two as never, 6).instruments;
  assert.equal(new Set(placed.map((p) => `${p.col},${p.row}`)).size, 2, "two cards, two places");
  // a label
  const deco = (a: [number, number]) =>
    arrange(cards, { decorations: [{ kind: "label", text: "t", at: a, span: [2, 1] }] } as never, 6).decorations[0];
  for (const [place, want] of [
    [
      [-5, 999],
      [0, MAX_ROW],
    ],
    [
      [1.5, 0],
      [1, 0],
    ],
    [
      [99, 0],
      [4, 0],
    ],
    [
      [0, 1e15],
      [0, MAX_ROW],
    ],
  ] as const)
    assert.deepEqual([deco([...place]).col, deco([...place]).row], want, `a label at ${place}`);
  // a section and a rule too
  const rule = arrange(cards, { decorations: [{ kind: "hline", at: [-3, 1.5], span: 6 }] } as never, 6).decorations[0];
  assert.deepEqual([rule.col, rule.row], [0, 1]);
});

test("a saved count of columns that is no count (0, less, not whole, huge) never reaches the grid", () => {
  const cards = { a: { kind: "x", size: "compact" as const, x: 0, y: 0 } };
  assert.equal(gridColumns(0), 6, "0 is no count: the default");
  assert.equal(gridColumns(-4), 6);
  assert.equal(gridColumns(Number.NaN), 6);
  assert.equal(gridColumns(undefined), 6);
  assert.equal(gridColumns(2.5), 2);
  assert.equal(gridColumns(1e9), MAX_COLUMNS);
  for (const columns of [0, -2, 2.5, 1e9, Number.NaN]) {
    const a = arrange(cards, { columns } as never, columns);
    assert.ok(
      Number.isInteger(a.columns) && a.columns >= 1 && a.columns <= MAX_COLUMNS,
      `columns ${columns} -> ${a.columns}`,
    );
    assert.ok(a.instruments.every((p) => p.col + p.w <= a.columns && p.col >= 0));
  }
});

test("a page has its rows and no more: a card with no room below takes room above, one with none at all is left out", () => {
  const cards = { a: { kind: "g", resizable: true }, b: { kind: "g", resizable: true }, c: { kind: "g", order: 1 } };
  const half: [number, number] = [6, 4];
  const page = { columns: 12, instruments: [{ block: "a", at: [0, 4] as [number, number], span: half }] };
  // saved past the last row: held to it; b goes to the free space, which is above
  const two = arrange(
    cards,
    {
      columns: 12,
      instruments: [
        { block: "a", at: [0, 90], span: [12, 4] },
        { block: "b", at: [0, 6], span: half },
      ],
    },
    12,
    8,
  );
  assert.equal(two.rows, 8);
  assert.deepEqual(two.instruments.map((p) => [p.block, p.col, p.row, p.w, p.h]).slice(0, 2), [
    ["a", 0, 4, 12, 4],
    ["b", 0, 0, 6, 4],
  ]);
  // c, 2 × 1 and in no place, takes what is left
  assert.ok(two.instruments.every((p) => p.row + p.h <= 8 && p.col + p.w <= 12));
  assert.deepEqual(two.unplaced, []);
  // a full page: what doesn't fit is not drawn, and its entry stays as it was saved
  const whole = { block: "a", at: [0, 0] as [number, number], span: [12, 8] as [number, number] };
  const waits = { block: "b", at: [3, 2] as [number, number], settings: { mode: "xy" } };
  const full = arrange(cards, { columns: 12, instruments: [whole, waits] }, 12, 8);
  assert.deepEqual(
    full.instruments.map((p) => p.block),
    ["a"],
  );
  assert.deepEqual(full.unplaced, [waits, { block: "c" }]);
  assert.deepEqual(layoutOf(full).instruments?.slice(1), [waits, { block: "c" }]);
  // a Board grows downwards and leaves nothing out; a page is never narrowed, so its places stay
  assert.deepEqual(arrange(cards, page, 12).unplaced, []);
  assert.equal(arrange(cards, page, 12).rows, undefined);
  assert.equal(arrange(cards, { ...page, columns: 24 }, 12, 8).narrowed, false);
});

test("on a page a span, a decoration's place and its size end at the last row", async () => {
  const { moveDecoration, resizeDecoration, spanInstrument } = await import("../src/board/layout.ts");
  const cards = { s: { kind: "scope", resizable: true } };
  const layout = {
    columns: 12,
    instruments: [{ block: "s", at: [0, 5] as [number, number], span: [4, 2] as [number, number] }],
    decorations: [
      { kind: "label" as const, at: [6, 0] as [number, number], span: [2, 40] as [number, number] },
      { kind: "vline" as const, at: [11, 6] as [number, number], span: 1 },
    ],
  };
  const a = arrange(cards, layout, 12, 8);
  assert.equal(a.decorations[0].h, 8);
  assert.deepEqual(spanInstrument(a, "s", 4, 30).instruments?.[0].span, [4, 3]);
  const moved = arrange(cards, moveDecoration(a, 0, 6, 70), 12, 8);
  assert.equal(moved.decorations[0].row + moved.decorations[0].h, 8);
  assert.equal(resizeDecoration(a, 1, 1, 30).decorations?.[1].span, 2);
  // a Board's are as long as they are asked to be
  assert.equal(resizeDecoration(arrange(cards, layout, 12), 1, 1, 30).decorations?.[1].span, 30);
});
