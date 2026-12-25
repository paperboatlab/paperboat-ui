// What the search panel lists and says (src/commands/panel.ts): the headings and their order, the rows it starts with,
// the missing step under a row that can't run, what is not installed, the guide last, Enter's word and the sentence.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  countsAsUsed,
  enterWord,
  type Found,
  GUIDE,
  hasHelp,
  helpText,
  NOT_INSTALLED,
  type PanelRow,
  panelRows,
} from "../src/commands/panel.ts";
import type { SearchItem } from "../src/commands/Search.tsx";

const item = (id: string, group: string, more: Partial<SearchItem> = {}): SearchItem => ({
  id,
  label: id,
  group,
  run: () => {},
  ...more,
});
const found = (items: readonly SearchItem[], ...ids: string[]): Found[] =>
  ids.map((id) => ({ it: items.find((it) => it.id === id)!, at: [] }));
const lines = (rows: PanelRow[]) => rows.map((r) => `${r.group}/${r.step ? "First: " : ""}${r.it.id}`);

const items = [
  item("docs", "Help"),
  item("model.psf", "Files"),
  item("Sum", "Blocks"),
  item("run", "Commands"),
  item("theta", "Variables"),
  item("save-results", "Commands", { disabled: true, why: "There is no run to save yet.", first: "run" }),
  item("Kalman", NOT_INSTALLED),
];
const guide = item("search.guide", "Help");

test("nothing typed: every heading in the panel's order, what isn't installed left out", () => {
  assert.deepEqual(lines(panelRows({ items, guide })), [
    "Commands/run",
    "Commands/save-results",
    "Blocks/Sum",
    "Files/model.psf",
    "Variables/theta",
    "Help/docs",
  ]);
});

test("nothing typed, with first steps: those rows, in their order; an id that isn't there is no row", () => {
  assert.deepEqual(lines(panelRows({ items, start: ["Sum", "gone", "run"] })), ["First steps/Sum", "First steps/run"]);
});

test("nothing typed, with something picked: first what is made for it and can run, each row once", () => {
  const picked = { kind: "block", name: "Gain" };
  const list = [
    item("frame", "Commands", { on: ["block", "group"], disabled: true }),
    item("bypass", "Commands", { on: ["block"] }),
    item("split", "Commands", { on: ["wire"] }),
    ...items,
  ];
  assert.deepEqual(lines(panelRows({ items: list, picked, start: ["bypass", "Sum"] })), [
    "For Gain/bypass",
    "First steps/Sum",
  ]);
  // with no first steps, the whole list comes after it
  assert.deepEqual(lines(panelRows({ items: list, picked })).slice(0, 4), [
    "For Gain/bypass",
    "Commands/frame",
    "Commands/split",
    "Commands/run",
  ]);
  // nothing here is made for it, or one heading is shown: as without it
  const face = { kind: "face", name: "a face" };
  assert.deepEqual(lines(panelRows({ items: list, picked: face, start: ["Sum"] })), ["First steps/Sum"]);
  assert.equal(lines(panelRows({ items: list, picked, only: "Commands" }))[1], "Commands/bypass");
});

test("nothing typed: what was used most lately comes next, four rows at most, then the first steps", () => {
  const list = [...items, ...["a", "b", "c"].map((id) => item(id, "Commands", { on: ["block"] }))];
  const start = ["Sum", "run"];
  const used = (use: Record<string, number>) => new Map(Object.entries(use));
  // the most used first; what can't run now, isn't there or isn't installed is no row
  const some = used({ run: 1, a: 3, "save-results": 5, gone: 5, Kalman: 5 });
  assert.deepEqual(lines(panelRows({ items: list, lately: some, start })), [
    "Lately/a",
    "Lately/run",
    "First steps/Sum",
  ]);
  // four of them: no first steps
  const many = used({ docs: 1, run: 2, a: 3, b: 4, c: 5 });
  assert.deepEqual(lines(panelRows({ items: list, lately: many, start })), [
    "Lately/c",
    "Lately/b",
    "Lately/a",
    "Lately/run",
  ]);
  // after what is made for the pick, each row once
  const picked = { kind: "block", name: "Gain" };
  assert.deepEqual(lines(panelRows({ items: list, picked, lately: some, start })), [
    "For Gain/a",
    "For Gain/b",
    "For Gain/c",
    "Lately/run",
    "First steps/Sum",
  ]);
  // not in a menu at the cursor, nor under one heading
  assert.equal(lines(panelRows({ items: list, lately: some, ordered: true }))[0], "Help/docs");
  assert.equal(lines(panelRows({ items: list, lately: some, only: "Commands" }))[0], "Commands/run");
});

test("what the hub holds doesn't count as used: no file's or variable's name is kept", () => {
  assert.deepEqual(
    items.filter(countsAsUsed).map((it) => it.id),
    ["docs", "Sum", "run", "save-results", "Kalman"],
  );
});

test("typed: the heading with the best row comes first, what isn't installed after all, the guide last", () => {
  const rows = panelRows({ items, found: found(items, "Kalman", "model.psf", "run", "Sum"), guide });
  assert.deepEqual(lines(rows), [
    "Files/model.psf",
    "Commands/run",
    "Blocks/Sum",
    `${NOT_INSTALLED}/Kalman`,
    "Help/search.guide",
  ]);
});

test("what isn't installed: three rows at most, and none found only by a sentence", () => {
  const more = [1, 2, 3, 4].map((n) => item(`k${n}`, NOT_INSTALLED));
  const all = [...items, ...more];
  const rows = panelRows({
    items: all,
    found: [{ ...found(all, "Kalman")[0], weak: true }, ...found(all, "k1", "k2", "k3", "k4")],
  });
  assert.deepEqual(
    rows.map((r) => r.id),
    ["k1", "k2", "k3"],
  );
});

test("a row that can't run has the missing step right under it, and it isn't listed again", () => {
  const rows = panelRows({ items, found: found(items, "save-results", "Sum", "run") });
  assert.deepEqual(lines(rows), ["Commands/save-results", "Commands/First: run", "Blocks/Sum"]);
  assert.equal(rows[1].id, "first-run"); // its own id: the list's ids stay one a row
});

test("the guide under a heading already named, or with one heading in the field, is set off by a rule", () => {
  const typed = found(items, "docs", "Sum");
  assert.deepEqual(lines(panelRows({ items, found: typed, guide })), ["Help/docs", "Blocks/Sum", "/search.guide"]);
  const narrowed = panelRows({ items, found: found(items, "Sum"), only: "Blocks", guide });
  assert.deepEqual(lines(narrowed), ["Blocks/Sum", "/search.guide"]);
});

test("one heading shown with nothing typed: its rows only", () => {
  assert.deepEqual(lines(panelRows({ items, only: "Commands", start: ["Sum"] })), [
    "Commands/run",
    "Commands/save-results",
  ]);
});

test("a menu at the cursor or on a line: nothing typed, the headings as its items name them", () => {
  assert.deepEqual(lines(panelRows({ items: items.slice(0, 4), ordered: true })), [
    "Help/docs",
    "Files/model.psf",
    "Blocks/Sum",
    "Commands/run",
  ]);
});

test("grouped: the headings stay as the items name them, and rows added after stay after", () => {
  const rows = panelRows({
    items,
    found: found(items, "run", "docs"),
    more: [{ it: item("create", "New"), at: [] }],
    grouped: true,
  });
  assert.deepEqual(lines(rows), ["Help/docs", "Commands/run", "New/create"]);
});

test("Enter's word: the row's own, else the search's, else its heading's; a command that asks for more opens", () => {
  assert.equal(enterWord(item("Sum", "Blocks")), "add");
  assert.equal(enterWord(item("a.psf", "Files")), "open");
  assert.equal(enterWord(item("Kalman", NOT_INSTALLED)), "install and add");
  assert.equal(enterWord(item("run", "Commands")), "run");
  assert.equal(enterWord(item("Open…", "Commands")), "open");
  assert.equal(enterWord(item("Sum", "Blocks"), "add here"), "add here");
  assert.equal(enterWord(item("a.psf", "Files"), "run"), "open"); // "run" says nothing a heading doesn't say better
  assert.equal(enterWord(item("guide", "Help", { action: "look" }), "add here"), "look");
});

test("the line of help: why a row can't run, else what it does, a kit command's by its id", () => {
  assert.equal(helpText(items[5]), "There is no run to save yet.");
  assert.equal(helpText(item("Sum", "Blocks", { description: "Adds its inputs." })), "Adds its inputs.");
  assert.equal(helpText(item("file.save", "Commands")), "Writes the open file.");
  assert.equal(helpText(item("mine", "Commands")), undefined);
  // a reason an app wrote for a tooltip is a sentence here; a file's name keeps its letters
  const off = (why: string) => helpText(item("off", "Commands", { disabled: true, why }));
  assert.equal(off("open a note first"), "Open a note first.");
  assert.equal(off("fit.jl isn't saved"), "fit.jl isn't saved.");
});

test("a panel has a line of help when some row has something to say", () => {
  assert.equal(hasHelp([item("mine", "Commands")]), false);
  assert.equal(hasHelp([item("mine", "Commands"), item("other", "Commands", { menu: "File" })]), true);
});

test("the guide's pages are the last heading, after what is not installed; looking for it there is its last row", () => {
  const list = [item("page", GUIDE), item("Kalman", NOT_INSTALLED), item("docs", "Help"), item("Sum", "Blocks")];
  const typed = (...ids: string[]) => lines(panelRows({ items: list, found: found(list, ...ids), guide }));
  assert.deepEqual(typed("page", "Kalman", "docs", "Sum"), [
    "Help/docs",
    "Blocks/Sum",
    "Not installed/Kalman",
    "Guide/page",
    "Guide/search.guide",
  ]);
  assert.deepEqual(typed("page"), ["Guide/page", "Guide/search.guide"]);
  assert.deepEqual(typed("Sum"), ["Blocks/Sum", "Help/search.guide"]);
  assert.equal(enterWord(list[0]), "open");
});
