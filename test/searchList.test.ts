import assert from "node:assert/strict";
import { test } from "node:test";
import type { SearchItem } from "../src/commands/Search.tsx";
import { findItems, indexAhead, indexItems, indexJob, itemWords, marksIn } from "../src/commands/searchList.ts";

const run = () => {};
const item = (id: string, label: string, more: Partial<SearchItem> = {}): SearchItem => ({
  id,
  label,
  group: "Commands",
  run,
  ...more,
});
const find = (items: SearchItem[], query: string, opts?: Parameters<typeof findItems>[3]) =>
  findItems(indexItems(items), items, query, opts);
const labels = (items: SearchItem[], query: string) => find(items, query).map((r) => r.it.label);
const marked = (label: string, at: number[]) => at.map((i) => label[i]).join("");

test("a kit command's row has the kit's words by its id, however the app made it", () => {
  const items = [item("file.save", "Save"), item("file.saveAs", "Save As…"), item("view.focus", "Focus")];
  assert.deepEqual(labels(items, "duplicate"), ["Save As…"]);
  assert.deepEqual(labels(items, "full screen"), ["Focus"]);
  // the app's own words for it count too
  assert.deepEqual(labels([item("file.save", "Save", { alias: ["persist"] })], "persist"), ["Save"]);
  assert.deepEqual(labels([item("f:1", "Lag", { description: "A first order filter." })], "filter"), ["Lag"]);
});

test("a row that can't run stays where it fits, after those of its rank that can", () => {
  const items = [item("a", "Run all"), item("b", "Run", { disabled: true }), item("c", "Run one", { disabled: true })];
  // "Run" is the name typed; "Run one" and "Run all" both start with it, and the one that can run comes first
  assert.deepEqual(labels(items, "run"), ["Run", "Run all", "Run one"]);
});

test("among rows that fit as well, one made for what is picked comes first", () => {
  const items = [item("all", "Copy all"), item("block", "Copy block", { on: ["wire", "block"] })];
  const ids = (kind?: string) => find(items, "copy", { kind }).map((r) => r.it.id);
  assert.deepEqual(ids(), ["all", "block"]);
  assert.deepEqual(ids("block"), ["block", "all"]);
  assert.deepEqual(ids("scope"), ["all", "block"]);
});

test("among rows that fit as well, the one used most lately comes first; a better match stays before it", () => {
  const items = [item("run", "Run"), item("all", "Run all"), item("cell", "Run cell")];
  const ids = (lately: Record<string, number>) =>
    find(items, "run", { lately: new Map(Object.entries(lately)) }).map((r) => r.it.id);
  assert.deepEqual(ids({}), ["run", "all", "cell"]);
  assert.deepEqual(ids({ all: 1, cell: 2 }), ["run", "cell", "all"]);
});

test("parts with one name stand in their tree's order, however they come", () => {
  const paths = ["Joints.Constraints.Revolute", "Joints.Revolute", "Units.Revolute"];
  const items = paths.map((path) => item(path, "Revolute"));
  for (const list of [items, [...items].reverse()])
    assert.deepEqual(
      find(list, "revolute").map((r) => r.it.id),
      ["Joints.Revolute", "Joints.Constraints.Revolute", "Units.Revolute"],
    );
});

test("a command's own row before an example's (#238)", () => {
  const items = [item("example:x", "Open example: package add"), item("p", "Package add")];
  assert.deepEqual(labels(items, "package"), ["Package add", "Open example: package add"]);
});

test("the letters marked: what was typed, in each word of the label that was found", () => {
  const [first] = find([item("a", "Open Folder…")], "fol op");
  assert.equal(marked("Open Folder…", first.at), "OpFol");
  // found by another word: nothing of the label to mark
  assert.deepEqual(find([item("file.saveAs", "Save As…")], "duplicate")[0].at, []);
  // a row listed without searching for it: its found words are marked, none when its label has none
  assert.equal(marked("Étude de cas", marksIn("Étude de cas", "etude")), "Étude");
  assert.deepEqual(marksIn("Notes", "gain"), []);
});

test("at most the limit, and the index keeps for the same items made anew", () => {
  const make = (disabled = false) => [item("a", "Gain", { disabled }), item("b", "Gain table"), item("c", "Sum")];
  assert.equal(find(make(), "gain", { limit: 1 }).length, 1);
  assert.equal(itemWords(make()), itemWords(make()));
  assert.notEqual(itemWords(make()), itemWords(make(true)));
  // an index made of the first list serves the second: the rows come out as the second's own items
  const index = indexItems(make());
  const again = make();
  assert.equal(findItems(index, again, "sum")[0].it, again[2]);
});

const many = (word: string): SearchItem[] =>
  Array.from({ length: 10_000 }, (_, i) => item(`f${i}`, `${word} ${i} of the pendulum`, { group: "Files" }));
const made = (job: ReturnType<typeof indexJob>) => new Promise<void>((done) => job.behind(done));

test("10,000 rows are indexed in slices, into the index that is made at once", async () => {
  const items = many("run");
  const job = indexJob(itemWords(items), items);
  assert.equal(job.made, undefined);
  let timers = 0;
  const other = setInterval(() => timers++, 1); // the page's own work goes on meanwhile
  await made(job);
  clearInterval(other);
  assert.ok(timers > 3, `${timers}`);
  const rows = (index: Parameters<typeof findItems>[0]) => findItems(index, items, "run 77", { limit: 5 });
  assert.deepEqual(rows(job.made!), rows(indexItems(items)));
  assert.equal(indexJob(itemWords(items), items), job);
});

test("a short list is indexed at once; rows given ahead are indexed before a search asks for them", async () => {
  const few = [item("a", "Gain"), item("b", "Sum")];
  assert.ok(indexJob(itemWords(few), few).made);
  const items = many("take");
  const stop = indexAhead(items);
  const job = indexJob(itemWords(items), items);
  await made(job);
  stop();
  assert.equal(indexJob(itemWords(items), items).made, job.made);
  // a search of something else in between leaves it there
  indexJob(itemWords(few), few);
  assert.equal(indexJob(itemWords(items), items).made, job.made);
});
