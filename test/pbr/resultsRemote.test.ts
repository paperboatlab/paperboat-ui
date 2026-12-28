// openResults and createResults (src/results/resultsRemote.ts) against a fake pbr service: one that answers from a
// results fixture as `readResults` reads it, so the remote reader must give what the file reader gives, and one that
// keeps what a writer sends.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type PbrEventSource, pbrClient } from "../../src/pbr/client.ts";
import { csvLine } from "../../src/pbr/csv.ts";
import { type Frame, readFrames } from "../../src/pbr/frames.ts";
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { type Results, readResults } from "../../src/results/resultsRead.ts";
import { createResults, openResults } from "../../src/results/resultsRemote.ts";
import { json, refused, serving } from "../fixtures/servedResults.ts";
import { diskFolder, FIXTURES, notRun } from "./fixtures.ts";

type Asked = { method: string; route: string; query: Record<string, string>; body: Uint8Array | string | undefined };
type Answer = (asked: Asked) => unknown;

/** A client whose fetch is `answer`: bytes and text go as they are, a `Response` too, anything else as JSON. */
function fake(answer: Answer, eventSource?: (url: string) => PbrEventSource) {
  const asked: Asked[] = [];
  const client = pbrClient({
    base: "http://pbr.test/pbr/0",
    eventSource,
    fetch: (async (input: string, init: RequestInit) => {
      const url = new URL(input);
      const one = {
        method: init.method!,
        route: url.pathname.replace("/pbr/0/", ""),
        query: Object.fromEntries(url.searchParams),
        body: init.body as Uint8Array | string | undefined,
      };
      asked.push(one);
      const a = answer(one);
      if (a instanceof Response) return a;
      if (a instanceof Uint8Array || typeof a === "string") return new Response(a as BodyInit);
      return Response.json(a, { headers: { ETag: '"tag"' } });
    }) as typeof fetch,
  });
  return { client, asked };
}

// ── reading ──

/** The service's reading routes over a file (test/fixtures/servedResults.ts). */
const served = async (local: Results) => fake(await serving(local));

const all = async <T>(rows: AsyncIterable<T>) => {
  const out: T[] = [];
  for await (const r of rows) out.push(r);
  return out;
};
const described = (r: { signals: Results["signals"]; tables: Results["tables"] }) => ({
  signals: r.signals.map(({ entry, ...s }) => s),
  tables: r.tables.map(({ entry, signals, rows, ...t }) => ({ ...t, signals: signals.map((s) => s.id) })),
});

const CASES = readdirSync(join(FIXTURES, "read/results")).filter((name) => !notRun(`read/results/${name}`));

for (const name of CASES)
  test(`a results file through the service reads as the file does: ${name}`, async () => {
    const at = join(FIXTURES, "read/results", name);
    const local = await readResults(
      existsSync(join(at, "file.pbr")) ? readFileSync(join(at, "file.pbr")) : diskFolder(join(at, "folder")),
    );
    const { client } = await served(local);
    const remote = await openResults("run.pbr", { client });
    assert.equal(remote.opens, local.opens);
    assert.equal(remote.stopped, local.stopped);
    assert.equal(remote.etag, "tag");
    assert.deepEqual(described(remote), described(local));
    assert.deepEqual(json(remote.views), json(local.views));
    for (const t of local.tables) {
      assert.deepEqual(
        remote.columns(t.id).map((c) => [c.id, c.type]),
        local.columns(t.id).map((c) => [c.id, c.type]),
      );
      const rows = await all(local.rows(t.id));
      assert.equal(remote.table(t.id)!.rows, rows.length);
      assert.deepStrictEqual(await all(remote.rows(t.id)), rows);
      assert.deepStrictEqual(await remote.readTable(t.id), await local.readTable(t.id));
    }
    assert.deepStrictEqual(await remote.events(), await local.events());
    assert.deepStrictEqual(await remote.parameters(), await local.parameters());
    assert.deepStrictEqual(await remote.log(), await local.log());
  });

test("thin and at decode the service's own answers", async () => {
  const steps = JSON.parse(readFileSync(join(FIXTURES, "api/results/case.json"), "utf8")).steps as any[];
  const answer = (route: string, t?: string) =>
    steps.find((s) => s.request.path === route && (t === undefined || s.request.query.t === t)).response;
  const local = await readResults(readFileSync(join(FIXTURES, "read/results/two-rates/file.pbr")));
  const { client, asked } = fake(({ route, query }) => {
    if (route === "manifest") return json(local.manifest);
    if (route === "state") return { state: "complete", stale: "stale", edited: true };
    if (route === "results/signals") return answer(route).json;
    if (route === "results/thin") return Buffer.from(answer(route).base64, "base64");
    return answer(route, query.t).json;
  });
  const remote = await openResults("runs/two-rates.pbr", { client });
  assert.deepEqual(remote.span("main"), [0, 0.0031]);
  assert.equal(remote.stale(), "stale");
  assert.equal(remote.edited, true);

  const thin = await remote.thin("main", { columns: ["motor.w"], buckets: 2 });
  assert.deepEqual(thin, {
    "motor.w": { t: Float64Array.of(0, 0.0007, 0.0019, 0.0031), v: Float64Array.of(0, 0.35, 0.94, 1.52) },
  });
  assert.equal(asked.at(-1)!.query.buckets, "2");

  assert.deepEqual(await remote.at(0.0005, { columns: ["ctrl.u"] }), { "ctrl.u": 0 });
  assert.deepEqual(await remote.at(0.0013, { columns: ["motor.w"] }), { "motor.w": 0.6449999999999999 });
});

test("at decodes each column by its type, and text's columns are asked for apart", async () => {
  const signals = [
    { id: "x", table: "main" },
    { id: "n", table: "main", type: "i64" },
    { id: "on", table: "main", type: "bool" },
    { id: "mode", table: "main", type: "text" },
  ];
  const { client, asked } = fake(({ route }) => {
    if (route === "manifest")
      return { kind: "results", kind_version: "1.0", results: { table: [{ id: "main" }], signal: signals } };
    if (route === "state") return { state: "writing", stale: "none" };
    if (route === "results/signals") return { tables: [{ id: "main", rows: 0, first: null, last: null }] };
    if (route === "results/at") return { t: 1, values: { x: "-Inf", n: "9007199254740993", on: true, mode: null } };
    return csvLine(["t", "mode"]);
  });
  const remote = await openResults("run.pbr", { client });
  assert.equal(remote.running, true);
  assert.equal(remote.span("main"), undefined);
  assert.deepStrictEqual(await remote.at(1), {
    x: Number.NEGATIVE_INFINITY,
    n: 9007199254740993n,
    on: true,
    mode: null,
  });
  // no rows yet: no frames are asked for, and thinning leaves the text column out
  assert.deepEqual(await all(remote.rows("main")), []);
  assert.equal(asked.at(-1)!.query.as, "csv");
  asked.length = 0;
  await remote.thin("main", { buckets: 10 }).catch(() => {});
  assert.equal(asked[0].query.columns, "x,n,on");
});

test("a manifest already read is not read again: the rows are counted anew; a changed one is read", async () => {
  let rows = 2,
    etag = "a";
  const signal = [{ id: "x", table: "main" }];
  const { client } = fake(({ route }) => {
    if (route === "manifest") {
      const manifest = { kind: "results", kind_version: "1.0", results: { table: [{ id: "main" }], signal } };
      return new Response(JSON.stringify(manifest), { headers: { ETag: `"${etag}"` } });
    }
    if (route === "state") return { state: "writing", stale: "none" };
    if (route === "results/signals") return { tables: [{ id: "main", rows, first: 0, last: rows - 1 }] };
    return {};
  });
  const remote = await openResults("run.pbr", { client });
  const read = remote.manifest;
  const first = remote.signals[0];
  rows = 5;
  await remote.refresh();
  assert.equal(remote.manifest, read, "not read again");
  assert.equal(remote.signals[0], first);
  assert.deepEqual([remote.table("main")!.rows, remote.span("main")], [5, [0, 4]]);
  etag = "b";
  signal.push({ id: "y", table: "main" });
  await remote.refresh();
  assert.notEqual(remote.manifest, read);
  assert.deepEqual([remote.signals.map((s) => s.id), remote.etag], [["x", "y"], "b"]);
  assert.equal(remote.table("main")!.rows, 5);
});

test("150,000 signals open, each with a key a later version may add", async () => {
  const signal = Array.from({ length: 150_000 }, (_, i) => ({ id: `x${i}`, table: "main", later: 1 }));
  const table = [{ id: "main", kind: "variable" }];
  const manifest = { kind: "results", kind_version: "1.0", results: { table, signal } };
  const { client } = fake(({ route }) => {
    if (route === "manifest") return manifest;
    if (route === "state") return { state: "complete", stale: "none" };
    if (route === "results/signals") return { tables: [{ id: "main", rows: 0, first: null, last: null }] };
    return {};
  });
  const remote = await openResults("run.pbr", { client });
  assert.deepEqual([remote.signals.length, remote.unknown.length], [150_000, 150_000]);
});

test("subscribe keeps the reader up to date as the file grows and finishes", async () => {
  const listeners = new Map<string, (e: { data: string }) => void>();
  let closed = false;
  let state = "writing";
  let rows = 1;
  const { client } = fake(
    ({ route }) => {
      if (route === "manifest")
        return {
          kind: "results",
          kind_version: "1.0",
          results: { table: [{ id: "main" }], signal: [{ id: "x", table: "main" }] },
        };
      if (route === "state") return { state, stale: "none" };
      return { tables: [{ id: "main", rows, first: 0, last: rows - 1 }] };
    },
    () => ({
      addEventListener: (type, on) => listeners.set(type, on),
      close: () => (closed = true),
      onerror: null,
    }),
  );
  const remote = await openResults("run.pbr", { client });
  const seen: string[] = [];
  let told = () => {};
  const stop = remote.subscribe((e) => {
    seen.push(e.event);
    told();
  });
  const emit = async (event: string, data: object) => {
    const next = new Promise<void>((done) => (told = done));
    listeners.get(`pbr.${event}`)!({ data: JSON.stringify({ path: "run.pbr", ...data }) });
    await next;
  };
  await emit("grew", { tables: [{ id: "main", rows: 5, t: 4 }] });
  assert.equal(remote.table("main")!.rows, 5);
  assert.deepEqual(remote.span("main"), [0, 4]);
  assert.equal(remote.running, true);
  [state, rows] = ["complete", 8];
  await emit("finished", {});
  assert.equal(remote.running, false);
  assert.equal(remote.table("main")!.rows, 8);
  assert.deepEqual(seen, ["grew", "finished"]);
  stop();
  assert.equal(closed, true);
});

// ── writing ──

const MANIFEST: TomlTable = {
  origin: { app: "demo" },
  results: {
    run: { status: "running" },
    table: [
      { id: "main", kind: "variable", unit: "s", dt: 0.5 },
      { id: "notes", kind: "changes" },
    ],
    signal: [
      { id: "p", table: "main", shape: [2n], unit: "m" },
      { id: "n", table: "main", type: "i64" },
      { id: "on", table: "main", type: "bool" },
      { id: "mode", table: "notes", type: "text" },
      { id: "level", table: "notes" },
    ],
  },
};

/** The service's writing routes: it declares a table's columns in its signals' order. */
function writable(answer?: Answer) {
  return fake((asked) => {
    const other = answer?.(asked);
    if (other !== undefined) return other;
    const { route, body } = asked;
    if (route === "write") return { id: "w1", path: "runs/demo.pbr", root: "r" };
    if (route === "write/w1/results/table") {
      const { table, signals } = JSON.parse(body as string);
      return {
        table: table.id,
        columns: ["t", ...signals.flatMap((s: any) => (s.shape ? [`${s.id}[1]`, `${s.id}[2]`] : [s.id]))],
      };
    }
    return {};
  });
}

const frames = (b: Uint8Array | string | undefined) => all<Frame>(readFrames(b as Uint8Array));
const sent = (asked: Asked[]) => asked.map((a) => `${a.method} ${a.route}`);

test("createResults sends what ResultsWriter writes, in the service's column order", async () => {
  const { client, asked } = writable();
  const w = await createResults({ name: "demo", manifest: MANIFEST }, { client });
  assert.equal(w.path, "runs/demo.pbr");
  const start = JSON.parse(asked[0].body as string);
  assert.deepEqual(start, {
    name: "demo",
    kind: "results",
    manifest: { origin: { app: "demo" }, results: { run: { status: "running" } } },
  });

  await w.source("models/a.jl", "model");
  // the caller's order is its own: the service's is the signals'
  const main = await w.table("main", ["t", "on", "p[2]", "p[1]", "n"]);
  const notes = await w.table("notes", ["t", "level", "mode"]);
  assert.deepEqual(JSON.parse(asked[2].body as string), {
    table: { id: "main", kind: "variable", unit: "s", dt: 0.5 },
    signals: [
      { id: "p", table: "main", shape: [2], unit: "m" },
      { id: "n", table: "main", type: "i64" },
      { id: "on", table: "main", type: "bool" },
    ],
  });
  await main.row([0, true, 2, 1, 3n]);
  await main.row([0.5, null, Number.NaN, -0, 4]);
  await notes.row([0, Number.POSITIVE_INFINITY, "a, b"]);
  await notes.row([1, null, ""]);
  assert.equal(main.rows, 2);
  await w.event({ t: 0.5, kind: "when", name: "contact" });
  await w.parameter({ kind: "parameter", name: "k", value: Number.NaN, type: "f64" });
  await w.log({ wall: new Date("2026-12-23T10:00:00Z"), level: "info", source: "demo", text: "done" });
  asked.length = 0;
  await w.flush();
  assert.deepEqual(sent(asked), [
    "POST write/w1/results/rows",
    "POST write/w1/results/rows",
    "POST write/w1/results/events",
    "POST write/w1/results/parameters",
    "POST write/w1/results/log",
  ]);
  const [frame] = await frames(asked[0].body);
  assert.deepStrictEqual(frame.columns, [
    { id: "t", type: "f64", values: Float64Array.of(0, 0.5) },
    { id: "p[1]", type: "f64", values: Float64Array.of(1, -0) },
    { id: "p[2]", type: "f64", values: Float64Array.of(2, Number.NaN) },
    { id: "n", type: "i64", values: BigInt64Array.of(3n, 4n) },
    { id: "on", type: "bool", values: Uint8Array.of(1, 0), missing: Uint8Array.of(0, 1) },
  ]);
  // a table with text goes as CSV rows without a header
  assert.equal(asked[1].body, '0,"a, b",Inf\n1,"",\n');
  assert.deepEqual(JSON.parse(asked[2].body as string), {
    rows: [{ t: 0.5, kind: "when", name: "contact", value: null, note: null }],
  });
  assert.equal(JSON.parse(asked[3].body as string).rows[0].value, "NaN");
  assert.equal(JSON.parse(asked[4].body as string).rows[0].wall, "2026-12-23T10:00:00Z");

  // nothing waiting: the service is told the run still goes
  asked.length = 0;
  await w.flush();
  assert.deepEqual([sent(asked), asked[0].body], [["POST write/w1/results/rows"], ""]);

  asked.length = 0;
  await w.finish((m) => ((m.results as TomlTable).run = { status: "done" }));
  assert.deepEqual(sent(asked), ["POST write/w1/finish"]);
  assert.deepEqual(JSON.parse(asked[0].body as string), {
    manifest: { origin: { app: "demo" }, results: { run: { status: "done" } } },
  });
});

test("createResults refuses a row or a table the manifest doesn't have, before anything is sent", async () => {
  const { client, asked } = writable();
  const w = await createResults({ name: "demo", manifest: MANIFEST }, { client });
  await assert.rejects(w.table("nope", ["t"]), /no table nope/);
  await assert.rejects(w.table("main", ["t", "p[1]", "p[2]", "n"]), /missing the column on/);
  await assert.rejects(w.table("main", ["t", "p[1]", "p[2]", "n", "on", "z"]), /no signal with the column z/);
  const main = await w.table("main", ["t", "p[1]", "p[2]", "n", "on"]);
  await assert.rejects(main.row([0, 1, 2, 3]), /4 cells/);
  await assert.rejects(main.row([0, 1, 2, 1.5, true]), /not i64/);
  await assert.rejects(main.row([0, 1, 2, 1n << 63n, true]), /not i64/);
  await assert.rejects(main.row([0, 1, "2", 3, true]), /not f64/);
  assert.equal(main.rows, 0);
  assert.equal(sent(asked).length, 2);
});

test("after the service refuses rows, nothing more is sent and finish says why", async () => {
  const { client, asked } = writable(({ route }) =>
    route.endsWith("/results/rows") ? refused(409, "conflict") : undefined,
  );
  const w = await createResults({ name: "demo", manifest: MANIFEST }, { client });
  const main = await w.table("main", ["t", "p[1]", "p[2]", "n", "on"]);
  await main.row([0, 1, 2, 3, true]);
  await assert.rejects(w.flush(), /conflict/);
  asked.length = 0;
  await assert.rejects(w.finish(), /conflict/);
  assert.deepEqual(sent(asked), []);
  await w.stop();
  assert.deepEqual(sent(asked), ["DELETE write/w1"]);
});

test("rows are sent a batch at a time as they come", async () => {
  const { client, asked } = writable();
  const w = await createResults({ name: "demo", manifest: MANIFEST }, { client });
  const main = await w.table("main", ["t", "p[1]", "p[2]", "n", "on"]);
  for (let i = 0; i < 5000; i++) await main.row([i, 0, 0, 0, false]);
  assert.equal(sent(asked).filter((s) => s.endsWith("rows")).length, 1);
  assert.equal((await frames(asked.at(-1)!.body))[0].rows, 4096);
});
