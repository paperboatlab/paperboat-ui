// A results file that was edited, one that says who chose to keep it (container 1.1) and one that uses results 1.1, in
// the TypeScript library: it doesn't edit (edits go through the pbr service), and writing a file again keeps its marks.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { memoryBytes } from "../../src/pbr/bytes.ts";
import { readPbr } from "../../src/pbr/container.ts";
import { memoryStore, rewritePbr } from "../../src/pbr/write.ts";
import { resultsSubset } from "../../src/results/resultsExport.ts";
import { RESULTS_LAYOUT } from "../../src/results/resultsLayout.ts";
import { readResults } from "../../src/results/resultsRead.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";
import { FIXTURES, NOT_RUN } from "./fixtures.ts";

const fixture = (name: string) => new Uint8Array(readFileSync(join(FIXTURES, name, "file.pbr")));
/** The `[[edit]]` entries of a manifest's text, as written. */
const marks = (manifest: string) => manifest.split("\n\n").filter((s) => s.startsWith("[[edit]]"));
const zipped = async (w: { zip(): ReadableStream<Uint8Array> }) =>
  new Uint8Array(await new Response(w.zip()).arrayBuffer());

test("every case the library doesn't run is a fixture that is there", () => {
  for (const name of NOT_RUN) assert.ok(existsSync(join(FIXTURES, name)), name);
});

test("a rewrite of an edited file keeps its marks, its version and what undoes them", async () => {
  const from = await readPbr(memoryBytes(fixture("read/container/edited")));
  assert.equal(marks(from.manifestText).length, 2);
  const written = await rewritePbr(from, { layout: RESULTS_LAYOUT, manifest: (m) => void (m.title = "Another") });
  assert.deepEqual(marks(written.manifest), marks(from.manifestText));
  assert.match(written.manifest, /^version = "1\.1"$/m);
  const back = await readPbr(memoryBytes(await zipped(written)));
  assert.deepEqual(back.unknown, []);
  assert.deepEqual(
    back.parts.filter((p) => p.role === "undo").map((p) => p.path),
    from.parts.filter((p) => p.role === "undo").map((p) => p.path),
  );
});

test("a part of an edited file keeps its marks, without what would undo them", async () => {
  const results = await readResults(memoryBytes(fixture("read/container/edited")));
  const whole = await resultsSubset(results, { signals: results.signals.map((s) => s.id) });
  assert.deepEqual(marks(whole.manifest), marks(results.pbr.manifestText), "nothing left out: a copy");

  const cut = await resultsSubset(results, { signals: ["x"] });
  assert.deepEqual(
    marks(cut.manifest),
    marks(results.pbr.manifestText).map((m) => m.replace(/\nundo = .*/, "")),
  );
  assert.ok(!cut.parts.some((p) => p.role === "undo"));
  assert.ok(!cut.manifest.includes("edits/"));
  assert.deepEqual((await readResults(memoryBytes(await zipped(cut)))).unknown, []);
});

test("a file that says who chose to keep it is container 1.1, and is read without an unknown key", async () => {
  for (const saved of ["user", "auto", undefined]) {
    const origin = { app: "script", ...(saved && { saved }) };
    const w = new ResultsWriter({ manifest: { created: new Date(0), origin, results: {} } });
    const back = await readPbr(memoryBytes(await zipped(await w.finish())));
    assert.match(back.manifestText, saved ? /^version = "1\.1"$/m : /^version = "1\.0"$/m);
    assert.equal((back.manifest.origin as { saved?: string }).saved, saved);
    assert.deepEqual(back.unknown, []);
  }
});

test("results 1.1 is read and written: element names, a start date, events of a signal", async () => {
  const series = await readResults(memoryBytes(fixture("read/results/series")));
  assert.deepEqual(series.signal("pos")?.labels, ["x", "y", "z"]);
  assert.equal(series.signal("temp")?.startDate?.toISOString(), "2026-12-14T09:00:00.000Z");

  const manifest = () => ({
    created: new Date(0),
    origin: { app: "script" },
    results: { table: [{ id: "main", kind: "variable" }], signal: [{ id: "x", table: "main" }] },
  });
  // a signal's event after the run's: the column comes to the rows before it, and the file says 1.1
  const w = new ResultsWriter({ manifest: manifest() });
  await (await w.table("main", ["t", "x"])).row([0, 1]);
  await w.event({ t: 0, kind: "when", name: "first" });
  await w.flush();
  await w.event({ t: 1, kind: "mode", name: "second", signal: "x" });
  await w.event({ t: 2, kind: "stop", name: "third" });
  const r = await readResults(memoryBytes(await zipped(await w.finish())));
  assert.equal(r.pbr.kindVersion, "1.1");
  assert.deepEqual(
    (await r.events()).map((e) => [e.name, e.signal]),
    [
      ["first", null],
      ["second", "x"],
      ["third", null],
    ],
  );

  const plain = new ResultsWriter({ manifest: manifest() });
  await (await plain.table("main", ["t", "x"])).row([0, 1]);
  await plain.event({ t: 0, kind: "when", name: "first" });
  assert.match((await plain.finish()).manifest, /^kind_version = "1\.0"$/m);
  const held = new ResultsWriter({ manifest: { kind_version: "1.0", ...manifest() } });
  await assert.rejects(held.event({ t: 0, kind: "mode", name: "n", signal: "x" }), { reason: "manifest" } as object);
});

test("events sent without waiting are written in the order sent, over a store that is slow to write again", async () => {
  const store = memoryStore();
  const slow = {
    ...store,
    write: async (path: string, data: Uint8Array) => {
      await new Promise((r) => setTimeout(r, 20));
      await store.write(path, data);
    },
  };
  const w = new ResultsWriter({
    store: slow,
    manifest: {
      created: new Date(0),
      origin: { app: "script" },
      results: { table: [{ id: "main", kind: "variable" }], signal: [{ id: "x", table: "main" }] },
    },
  });
  await (await w.table("main", ["t", "x"])).row([0, 1]);
  await Promise.all([
    w.event({ t: 0, kind: "when", name: "a" }),
    w.event({ t: 1, kind: "mode", name: "b", signal: "x" }),
    w.event({ t: 2, kind: "stop", name: "c" }),
    w.flush(),
    w.event({ t: 3, kind: "stop", name: "d" }),
  ]);
  const r = await readResults(memoryBytes(await zipped(await w.finish())));
  assert.deepEqual(
    (await r.events()).map((e) => `${e.name}:${e.signal ?? ""}`),
    ["a:", "b:x", "c:", "d:"],
  );
});
