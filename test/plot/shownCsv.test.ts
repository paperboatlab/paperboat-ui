// The CSV of what an app chooses to show (src/plot/resultsplot/shownCsv.ts): each file's time and its signals side by
// side, a renamed signal under its own name, a column named as its signal is in that file, a shorter file padded, what
// isn't a number an empty cell; of one plot or of several; x–y with no time; and a live run as far as it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pbrClient } from "../../src/pbr/client.ts";
import { memoryStore } from "../../src/pbr/write.ts";
import { type CsvPlot, shownCsv } from "../../src/plot/resultsplot/shownCsv.ts";
import { LiveResults } from "../../src/results/resultsLive.ts";
import { readResults, type Results } from "../../src/results/resultsRead.ts";
import { openResults } from "../../src/results/resultsRemote.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";
import { serving } from "../fixtures/servedResults.ts";

type Row = number[];

/** A run of the signals `ids` on `main` (t and a value each); `flags`: a `changes` table's rows of a signal `on`. */
async function run(ids: string[], rows: Row[], flags?: Row[]): Promise<Results> {
  const w = new ResultsWriter({
    store: memoryStore(),
    manifest: {
      created: new Date("2026-12-09T14:42:09Z"),
      title: "Run",
      results: {
        table: [{ id: "main", kind: "variable" }, ...(flags ? [{ id: "modes", kind: "changes" }] : [])],
        signal: [
          ...ids.map((id) => ({ id, table: "main", unit: "rad/s" })),
          ...(flags ? [{ id: "on", table: "modes", type: "i64" }] : []),
        ],
      },
    },
  });
  const main = await w.table("main", ["t", ...ids]);
  for (const r of rows) await main.row(r);
  if (flags) {
    const modes = await w.table("modes", ["t", "on"]);
    for (const [t, on] of flags) await modes.row([t!, BigInt(on!)]);
  }
  return readResults(await new Response((await w.finish()).zip()).blob());
}

const time = (signals: string[], ...results: CsvPlot["results"]): CsvPlot => ({
  results,
  shown: { mode: "time", signals },
});

test("each file's time and signals beside each other, the shorter padded, under the file's label", async () => {
  const one = await run(
    ["x"],
    [
      [0, 1],
      [1, 1],
    ],
  );
  const two = await run(
    ["x"],
    [
      [0, 1],
      [0.5, 1.5],
      [1, 2],
    ],
  );
  const csv = await shownCsv([time(["x"], { results: one, label: "run 1" }, { results: two, label: "run 2 · k=1" })]);
  assert.equal(
    csv,
    "time (run 1) (s),x (run 1) (rad/s),time (run 2 · k=1) (s),x (run 2 · k=1) (rad/s)\n0,1,0,1\n1,1,0.5,1.5\n,,1,2\n",
  );
});

test("a renamed signal under its file's name; a name the file lacks leaves it out, and a file with none entirely", async () => {
  const old = await run(["load.w"], [[0, 1]]);
  const renamed = await run(["rotor.w"], [[0, 2]]);
  const other = await run(["y"], [[0, 3]]);
  const files = [
    { results: old, label: "run 1" },
    { results: renamed, label: "run 2", names: { "load.w": "rotor.w" } },
    { results: other, label: "run 3" },
  ];
  assert.equal(
    await shownCsv([time(["load.w"], ...files)]),
    "time (run 1) (s),load.w (run 1) (rad/s),time (run 2) (s),rotor.w (run 2) (rad/s)\n0,1,0,2\n",
  );
  // a file that has it, told to draw nothing of it (a run that has it in another unit)
  assert.equal(await shownCsv([time(["load.w"], { results: old, names: { "load.w": "" } })]), "");
});

test("a column is named as its signal is: an element's with its index, quoted", async () => {
  const w = new ResultsWriter({
    store: memoryStore(),
    manifest: {
      created: new Date("2026-12-09T14:42:09Z"),
      title: "Run",
      results: {
        table: [{ id: "main", kind: "variable" }],
        signal: [
          { id: "R(1,1)", name: "R[1,1]", table: "main", unit: "m" },
          { id: "v", name: 'Speed, "fast"', table: "main" },
        ],
      },
    },
  });
  await (await w.table("main", ["t", "R(1,1)", "v"])).row([0, 1, 2]);
  const r = await readResults(await new Response((await w.finish()).zip()).blob());
  assert.equal(
    await shownCsv([time(["R(1,1)", "v"], { results: r, label: "run 1" })]),
    'time (run 1) (s),"R[1,1] (run 1) (m)","Speed, ""fast"" (run 1)"\n0,1,2\n',
  );
  const xy: CsvPlot = { results: [{ results: r, label: "run 1" }], shown: { mode: "xy", signals: ["v", "R(1,1)"] } };
  assert.equal(await shownCsv([xy]), '"Speed, ""fast"" (run 1)","R[1,1] (run 1) (m)"\n2,1\n');
});

test("what is no finite number is an empty cell, a comma in a label is quoted, and the range cuts the rows", async () => {
  const r = await run(
    ["x"],
    [
      [0, 1e-7],
      [1, Number.NaN],
      [2, Number.POSITIVE_INFINITY],
      [3, -0],
    ],
  );
  const files = [{ results: r, label: "run 3 · Ada, k=1" }];
  assert.equal(
    await shownCsv([time(["x"], ...files)]),
    '"time (run 3 · Ada, k=1) (s)","x (run 3 · Ada, k=1) (rad/s)"\n0,1e-7\n1,\n2,\n3,0\n',
  );
  assert.equal(
    await shownCsv([time(["x"], ...files)], [1, 2]),
    '"time (run 3 · Ada, k=1) (s)","x (run 3 · Ada, k=1) (rad/s)"\n1,\n2,\n',
  );
});

test("several plots, one file of columns: a run's signals together in the plots' order, each once", async () => {
  const rows = [
    [0, 1, 10],
    [1, 2, 20],
  ];
  const [a, b] = [await run(["v", "w"], rows), await run(["v", "w"], rows)];
  const files = [
    { results: a, label: "run 1" },
    { results: b, label: "run 2" },
  ];
  const csv = await shownCsv([time(["w"], ...files), time(["v"], ...files), time(["w"], files[0]!)]);
  assert.equal(
    csv,
    "time (run 1) (s),w (run 1) (rad/s),v (run 1) (rad/s),time (run 2) (s),w (run 2) (rad/s),v (run 2) (rad/s)\n0,10,1,0,10,1\n1,20,2,1,20,2\n",
  );
});

test("a `changes` table's signal has its value on every row, the old one on an event's first side", async () => {
  const r = await run(
    ["x"],
    [
      [0, 1],
      [0.5, 2],
      [1, 3],
      [1, 4],
      [2, 5],
    ],
    [
      [0, 1],
      [1, 2],
    ],
  );
  assert.equal(
    await shownCsv([time(["x", "on"], { results: r, label: "run 1" })]),
    "time (run 1) (s),x (run 1) (rad/s),on (run 1)\n0,1,1\n0.5,2,1\n1,3,1\n1,4,2\n2,5,2\n",
  );
});

test("a `hold` signal on the run's own times keeps its own samples, an event's two among them", async () => {
  const r = await run(
    ["x", "on"],
    [
      [0, 1, 0],
      [1, 2, 7],
      [1, 3, 8],
    ],
  );
  const held = new LiveResults({
    results: {
      table: [{ id: "main", kind: "variable" }],
      signal: [{ id: "on", table: "main", name: "on", interpolation: "hold" }],
    },
  });
  held.append("main", [
    [0, 0],
    [1, 7],
    [1, 8],
  ]);
  assert.equal(
    await shownCsv([time(["on"], { results: held, label: "run 1" })]),
    "time (run 1) (s),on (run 1)\n0,0\n1,7\n1,8\n",
  );
  assert.equal(
    await shownCsv([time(["x", "on"], { results: r, label: "run 1" })]),
    "time (run 1) (s),x (run 1) (rad/s),on (run 1) (rad/s)\n0,1,0\n1,2,7\n1,3,8\n",
  );
});

test("x–y: no time, each file's x then y; a file lacking either has no columns", async () => {
  const a = await run(
    ["x", "y"],
    [
      [0, 1, 2],
      [1, 3, 4],
    ],
  );
  const noX = await run(["y"], [[0, 9]]);
  const noY = await run(["x"], [[0, 9]]);
  const xy: CsvPlot = {
    results: [
      { results: a, label: "run 1" },
      { results: noX, label: "run 2" },
      { results: noY, label: "run 3" },
    ],
    shown: { mode: "xy", signals: ["x", "y"] },
  };
  assert.equal(await shownCsv([xy]), "x (run 1) (rad/s),y (run 1) (rad/s)\n1,2\n3,4\n");
});

test("a live run, as far as it has come", async () => {
  const live = new LiveResults({
    results: { table: [{ id: "main", kind: "variable" }], signal: [{ id: "x", table: "main", name: "x" }] },
  });
  live.append("main", [
    [0, 1],
    [1, 2],
  ]);
  const plot = time(["x"], { results: live, label: "run 1" });
  assert.equal(await shownCsv([plot]), "time (run 1) (s),x (run 1)\n0,1\n1,2\n");
  live.append("main", [[2, 3]]);
  assert.equal(await shownCsv([plot]), "time (run 1) (s),x (run 1)\n0,1\n1,2\n2,3\n");
});

test("a file the service holds gives what the file itself gives, read whole", async () => {
  const local = await run(
    ["x"],
    [0, 1, 2, 3, 4, 5, 6].map((t) => [t, t * t]),
  );
  const answer = await serving(local);
  const client = pbrClient({
    base: "http://pbr.test/pbr/0",
    fetch: (async (input: string) => {
      const url = new URL(input);
      const a = answer({ route: url.pathname.replace("/pbr/0/", ""), query: Object.fromEntries(url.searchParams) });
      if (a instanceof Response) return a;
      return a instanceof Uint8Array || typeof a === "string" ? new Response(a as BodyInit) : Response.json(a);
    }) as typeof fetch,
  });
  const held = await openResults("run.pbr", { client });
  const csv = (results: CsvPlot["results"][number]) => shownCsv([time(["x"], results)], [1, 5]);
  const want = await csv({ results: local, label: "run 1" });
  assert.equal(want.trimEnd().split("\n").length, 6);
  assert.equal(await csv({ results: held, label: "run 1" }), want);
});
