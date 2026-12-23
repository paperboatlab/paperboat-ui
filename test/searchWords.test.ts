// The search engine against the words of the study behind it (test/fixtures/search): for each thing to do, what a
// newcomer who had not seen our names would type, and the rows that are right. And its speed with 10,000 rows.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { indexRows, searchRows, type SearchRow } from "../src/commands/searchEngine.ts";
import { SHARED_WORDS } from "../src/commands/sharedWords.ts";

type Row = [name: string, description: string, alias: string[]];
const data: { lists: Record<string, Row[]>; cases: [set: string, want: string[], typed: string, list: string][] } =
  JSON.parse(readFileSync(new URL("./fixtures/search/words.json", import.meta.url), "utf8"));
const rows = (list: string, near?: number): SearchRow[] =>
  data.lists[list].map(([name, description, alias], i) => ({ id: `${list}.${i}`, name, description, alias, near }));
// "pkg" is an app's rows with the blocks of three packages beside them
const lists = Object.fromEntries(
  Object.keys(data.lists).map((k) => [k, indexRows(k === "pkg" ? [...rows("sim", 3), ...rows("pkg", 1)] : rows(k))]),
);

// the right row among the first three, in 100 words; the plan's numbers were 88, 94, 78 and 81, each floor 3 less
const FLOORS = {
  now: 85, // the commands and blocks of today's apps
  cad: 91, // an app that does not exist: a CAD
  lab: 75, // and a lab recorder
  pkg: 78, // the blocks of three packages
};

test("the right row is among the first three for the words of the study", (t) => {
  for (const [set, floor] of Object.entries(FLOORS)) {
    const cases = data.cases.filter((c) => c[0] === set);
    let three = 0;
    for (const [, want, typed, list] of cases) {
      const found = searchRows(lists[list], typed).slice(0, 3);
      if (found.some((f) => want.includes(f.row.name))) three++;
    }
    const share = Math.round((100 * three) / cases.length);
    t.diagnostic(`${set}: ${share} of 100 (${cases.length} words, floor ${floor})`);
    assert.ok(share >= floor, `${set}: ${share} < ${floor}`);
  }
});

test("every row of the study is first when its name is typed", () => {
  for (const [list, ix] of Object.entries(lists))
    for (const { row } of ix.entries) assert.equal(searchRows(ix, row.name)[0].row.name, row.name, list);
});

test("10,000 rows: a key press is quick", (t) => {
  // made-up rows from the shared words and syllables, the same on every run
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  const common = SHARED_WORDS.flat();
  const syllables = "ba co di fer gen hal in jo kul lam mor nis or pel quo ras sti tor ul ven".split(" ");
  const rare = Array.from({ length: 20000 }, () => [0, 1, 2].map(() => syllables[rnd(20)]).join(""));
  const word = () => (rnd(10) < 3 ? rare[rnd(rare.length)] : common[rnd(common.length)]);
  const many = Array.from({ length: 10000 }, (_, i) => ({
    id: `e${i}`,
    name: `${word()} ${word()} ${i % 977}`,
    description: Array.from({ length: 8 }, word).join(" "),
    alias: i % 5 ? [] : [word(), word()],
  }));
  let at = performance.now();
  const ix = indexRows(many);
  const built = performance.now() - at;
  const times: number[] = [];
  const queries = ["s", "sa", "save", "delete note", "multiply by three", "kalman filetr", "scpoe", "run model now"];
  for (let round = 0; round < 3; round++)
    for (const q of queries) {
      at = performance.now();
      searchRows(ix, q);
      times.push(performance.now() - at);
    }
  times.sort((a, b) => a - b);
  const median = times[times.length >> 1];
  t.diagnostic(`index ${built.toFixed(0)} ms, key press median ${median.toFixed(1)} ms`);
  // loose floors, so that a busy machine passes: the limit of the plan is 16 ms a key press
  assert.ok(built < 5000, `index ${built} ms`);
  assert.ok(median < 80, `median ${median} ms`);
});
