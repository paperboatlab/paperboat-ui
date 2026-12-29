// ResultsPlot's traces (src/plot/resultsplot/traces.ts) from the conformance fixtures: each signal on its own time
// base, hold as stairs, an event's two rows, a late start, vectors, integers and booleans, text left out.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { loadTraces, timeSpan, TraceSource, valueAt } from "../../src/plot/resultsplot/traces.ts";
import { pbrClient } from "../../src/pbr/client.ts";
import { readResults } from "../../src/results/resultsRead.ts";
import { openResults } from "../../src/results/resultsRemote.ts";
import { diskFolder, FIXTURES } from "../pbr/fixtures.ts";
import { refused, serving } from "../fixtures/servedResults.ts";

const open = (name: string) => readResults(diskFolder(join(FIXTURES, "read/results", name, "folder")));

test("two rates: each signal keeps its own time base; a hold signal keeps its value to the next row", async () => {
  const traces = await loadTraces(await open("two-rates"));
  assert.deepEqual(
    traces.map((t) => [t.key, t.table, t.style, t.unit, t.label]),
    [
      ["0:motor.w", "main", "linear", "rad/s", "Motor speed"],
      ["0:ctrl.u", "ctrl", "hold", "V", "Command"],
    ],
  );
  const [w, u] = traces;
  assert.deepEqual(Array.from(w.minmax.t), [0, 0.0007, 0.0019, 0.0031]);
  assert.deepEqual(Array.from(u.minmax.t), [0, 0.001, 0.002, 0.003]);
  // Between samples: the line for motor.w, the earlier sample for ctrl.u.
  assert.ok(Math.abs((valueAt(w, 0.001) as number) - (0.35 + ((0.94 - 0.35) * 0.0003) / 0.0012)) < 1e-12);
  assert.equal(valueAt(u, 0.0015), 1.5);
  assert.equal(valueAt(u, 0.002), 1.4);
  // Outside a trace's samples: nothing.
  assert.equal(valueAt(w, 0.0032), null);
  assert.equal(valueAt(u, -1), null);
  assert.deepEqual(timeSpan(traces), [0, 0.0031]);
});

test("a changes table's signal is stairs; an integer plots as a number", async () => {
  const r = await open("changes");
  const [x, gear] = await loadTraces(r);
  assert.equal(x.style, "linear");
  assert.equal(gear.style, "hold");
  assert.deepEqual(Array.from(gear.minmax.v), [1, 2, 3]);
  assert.equal(valueAt(gear, 1.24), 1);
  // Past its last change, up to the run's end.
  assert.equal(valueAt(gear, 2.9), null);
  assert.equal(valueAt(gear, 2.9, 3), 3);
  assert.equal(valueAt(x, 2.9, 3), 2.9);
  // Only the signals asked for, in the order asked.
  assert.deepEqual(
    (await loadTraces(r, 1, ["gear", "x"])).map((t) => t.key),
    ["1:gear", "1:x"],
  );
});

test("an event's two rows at one time: the left limit before it, the right limit at it", async () => {
  const [v] = await loadTraces(await open("events"));
  assert.deepEqual(Array.from(v.minmax.t), [0, 0.5, 0.5, 1, 1, 2]);
  assert.equal(valueAt(v, 0.5), 2.504);
  assert.ok(Math.abs((valueAt(v, 0.25) as number) - -3.13 / 2) < 1e-12);
});

test("a signal that starts late has no value before its first sample, and its gap is no line", async () => {
  const [, late] = await loadTraces(await open("blanks"));
  assert.equal(late.label, "Starts at 2 s");
  assert.equal(valueAt(late, 1), null);
  assert.equal(valueAt(late, 2.5), 5.5);
  assert.deepEqual(late.minmax.extent(0, 3), [5, 6]);
});

test("vectors and matrices are a trace per element; booleans are stairs; text is not plotted", async () => {
  const traces = await loadTraces(await open("types"));
  assert.deepEqual(
    traces.map((t) => [t.column, t.style]),
    [
      ["count", "hold"],
      ["on", "hold"],
      ["pos[1]", "linear"],
      ["pos[2]", "linear"],
      ["pos[3]", "linear"],
      ["R[1,1]", "linear"],
      ["R[1,2]", "linear"],
      ["R[2,1]", "linear"],
      ["R[2,2]", "linear"],
    ],
  );
  assert.equal(traces.find((t) => t.column === "pos[2]")?.label, "pos[2]");
  assert.deepEqual(Array.from(traces[1].minmax.v), [0, 1, 1]);
  assert.equal(valueAt(traces[3], 1.5), 1.15);
});

test("of a file the service holds the drawn signals' columns alone are asked for, and more as signals are added", async () => {
  const local = await open("types");
  const answer = await serving(local);
  const asked: string[] = [];
  let failing = false;
  const client = pbrClient({
    base: "http://pbr.test/pbr/0",
    fetch: (async (input: string) => {
      const url = new URL(input);
      const route = url.pathname.replace("/pbr/0/", "");
      const query = Object.fromEntries(url.searchParams);
      if (route === "results/rows") asked.push(query.columns!);
      const a = route === "results/rows" && failing ? refused(500, "io") : answer({ route, query });
      if (a instanceof Response) return a;
      return a instanceof Uint8Array || typeof a === "string" ? new Response(a as BodyInit) : Response.json(a);
    }) as typeof fetch,
  });
  const source = new TraceSource(await openResults("run.pbr", { client }));
  const drawn = async (ids: string[]) => (await source.traces(ids)).map((t) => [t.column, Array.from(t.minmax.v)]);
  const own = async (ids: string[]) => (await loadTraces(local, 0, ids)).map((t) => [t.column, Array.from(t.minmax.v)]);
  assert.deepEqual(await drawn(["count", "R"]), await own(["count", "R"]));
  // a matrix element's id has a comma, which is encoded: it ends no id of the list
  assert.deepEqual(asked, ["t,count,R[1%2C1],R[1%2C2],R[2%2C1],R[2%2C2]"]);
  assert.deepEqual(await drawn(["count", "pos", "R"]), await own(["count", "pos", "R"]));
  assert.deepEqual(asked.slice(1), ["t,pos[1],pos[2],pos[3]"], "what is held isn't asked for again");
  // a read that failed is asked for again
  failing = true;
  await assert.rejects(source.traces(["on"]));
  failing = false;
  assert.deepEqual(await drawn(["on"]), await own(["on"]));
  assert.deepEqual(asked.slice(2), ["t,on", "t,on"]);
});
