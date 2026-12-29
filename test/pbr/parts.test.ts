// A question about many columns (src/pbr/parts.ts): the service takes an address of 8 KB and no more, so the client
// asks in parts and puts the answers together. The stand-in here refuses a longer request line, as the service does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turn } from "node:timers/promises";
import { TraceSource } from "../../src/plot/resultsplot/traces.ts";
import { pbrClient, PbrServiceError } from "../../src/pbr/client.ts";
import { type FrameColumn, writeFrame } from "../../src/pbr/frames.ts";
import { memoryStore } from "../../src/pbr/write.ts";
import { readResults } from "../../src/results/resultsRead.ts";
import { openResults } from "../../src/results/resultsRemote.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";
import { serving } from "../fixtures/servedResults.ts";

/** A vector signal of 800 elements. */
const WIDE = "motor.stator.winding.current";
const ELEMENTS = Array.from({ length: 800 }, (_, k) => `${WIDE}[${k + 1}]`);
const LONG = Array.from({ length: 600 }, (_, k) => `powertrain.gearbox.planetarySet.carrier.bearing.torque_${k}`);
const value = (id: string, row: number) => Number(/(\d+)\]?$/.exec(id)![1]) + row / 4;

type Asked = { route: string; query: Record<string, string>; signal: AbortSignal };

/** A client of a stand-in that refuses a request line over 8192 bytes; `answer` gets what passes. */
function refusing(answer: (asked: Asked) => unknown) {
  const asked: Asked[] = [];
  let going = 0;
  const most = { now: 0 };
  const client = pbrClient({
    base: "http://pbr.test/pbr/0",
    fetch: (async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      if (`GET ${url.pathname}${url.search} HTTP/1.1`.length > 8192) return new Response(null, { status: 414 });
      const one = {
        route: url.pathname.replace("/pbr/0/", ""),
        query: Object.fromEntries(url.searchParams),
        signal: init.signal ?? new AbortController().signal,
      };
      asked.push(one);
      most.now = Math.max(most.now, ++going);
      try {
        await turn();
        one.signal.throwIfAborted();
        const a = await answer(one);
        one.signal.throwIfAborted();
        if (a instanceof Response) return a;
        return a instanceof Uint8Array || typeof a === "string" ? new Response(a as BodyInit) : Response.json(a);
      } finally {
        going--;
      }
    }) as typeof fetch,
  });
  return { client, asked, most };
}

const listed = (query: Record<string, string>) => query.columns!.split(",").map(decodeURIComponent);

/** A thinned frame: `writeFrame`'s, with the column it is for in its header line. */
function thinnedFrame(of: string, frame: Uint8Array): Uint8Array {
  const line = frame.indexOf(10);
  const head = JSON.parse(new TextDecoder().decode(frame.subarray(0, line)));
  return Buffer.concat([Buffer.from(`${JSON.stringify({ ...head, for: of })}\n`), frame.subarray(line + 1)]);
}

/** A table of `rows()` rows as the service reads it out: `t` first, then each column asked, two rows a frame. */
function table(rows: () => number) {
  return ({ route, query }: Asked) => {
    const n = rows();
    const ids = listed(query).filter((id) => id !== "t");
    const column = (id: string, a: number, b: number): FrameColumn => ({
      id,
      type: "f64",
      values: Float64Array.from({ length: b - a }, (_, i) => (id === "t" ? a + i : value(id, a + i))),
    });
    const [first, last] = query.rows ? query.rows.split("-").map(Number) : [0, Number(query.to ?? n - 1)];
    const end = Math.min(last! + 1, n);
    if (route === "results/at") return { t: Number(query.t), values: Object.fromEntries(ids.map((id) => [id, 1])) };
    const frames: Uint8Array[] = [];
    if (route === "results/thin")
      for (const id of ids)
        frames.push(thinnedFrame(id, writeFrame([column("t", first!, end), column(id, first!, end)])));
    else if (query.as === "csv")
      return [
        ["t", ...ids],
        ...Array.from({ length: end - first! }, (_, i) => [first! + i, ...ids.map((id) => value(id, first! + i))]),
      ]
        .map((row) => `${row.join(",")}\n`)
        .join("");
    else
      for (let a = first!; a < end; a += 2)
        frames.push(writeFrame(["t", ...ids].map((id) => column(id, a, Math.min(a + 2, end)))));
    return new Uint8Array(Buffer.concat(frames));
  };
}

async function framesOf<F>(frames: AsyncIterable<F>) {
  const out: F[] = [];
  for await (const f of frames) out.push(f);
  return out;
}

test("the rows of many columns: in parts that fit, four at a time, put side by side", async () => {
  const { client, asked, most } = refusing(table(() => 5));
  for (const columns of [ELEMENTS, LONG]) {
    asked.length = 0;
    const [frame, ...more] = await framesOf(client.open("run.pbr").rows({ table: "main", columns }));
    assert.equal(more.length, 0);
    assert.ok(asked.length > 3, `${asked.length} parts`);
    assert.deepEqual(
      asked.flatMap((a) => listed(a.query)),
      columns,
      "each column is asked for once, in order",
    );
    assert.equal(frame!.rows, 5);
    assert.deepEqual(
      frame!.columns.map((c) => c.id),
      ["t", ...columns],
    );
    for (const c of frame!.columns.slice(1))
      assert.deepEqual(
        Array.from(c.values as Float64Array),
        [0, 1, 2, 3, 4].map((row) => value(c.id, row)),
        c.id,
      );
    const csv = await client.open("run.pbr").csv({ table: "main", columns });
    assert.deepEqual(csv.split("\n")[0]!.split(","), ["t", ...columns]);
    assert.equal(csv.split("\n")[5]!.split(",").at(-1), String(value(columns.at(-1)!, 4)));
  }
  assert.equal(most.now, 4);
});

test("a short list is one request, as it was", async () => {
  const { client, asked } = refusing(table(() => 3));
  await framesOf(client.open("run.pbr").rows({ table: "main", columns: ["t", ...LONG.slice(0, 5)] }));
  await framesOf(client.open("run.pbr").thin({ table: "main", columns: LONG.slice(0, 5), buckets: 8, end: 2 }));
  assert.deepEqual(
    asked.map((a) => [a.route, Object.keys(a.query).join()]),
    [
      ["results/rows", "path,table,columns"],
      ["results/thin", "path,table,columns,buckets"],
    ],
  );
});

test("a table that grows between the parts ends where the first answer does", async () => {
  let rows = 3;
  const { client, asked } = refusing(table(() => rows++));
  const [frame] = await framesOf(client.open("run.pbr").rows({ table: "main", columns: LONG }));
  assert.equal(frame!.rows, 3);
  for (const c of frame!.columns) assert.equal(c.values.length, 3, c.id);
  const then = rows;
  const csv = await client.open("run.pbr").csv({ table: "main", columns: LONG });
  assert.equal(csv.trimEnd().split("\n").length - 1, then, "the first answer's rows");
  // thinned columns keep their own times; every part is asked up to the end the reader knows
  asked.length = 0;
  const thinned = await framesOf(client.open("run.pbr").thin({ table: "main", columns: LONG, buckets: 8, end: 1 }));
  assert.equal(thinned.length, LONG.length);
  assert.deepEqual(new Set(asked.map((a) => a.query.to)), new Set(["1"]));
  for (const f of thinned) assert.equal(f.rows, 2, f.for);
});

test("one part that fails fails the read, with its reason once, and stops the others", async () => {
  const answer = table(() => 3);
  let k = 0;
  const { client, asked } = refusing((a) =>
    ++k === 3
      ? Response.json({ error: { code: "damaged", message: "results/main.csv is damaged" } }, { status: 422 })
      : answer(a),
  );
  await assert.rejects(framesOf(client.open("run.pbr").rows({ table: "main", columns: LONG })), (e) => {
    assert.ok(e instanceof PbrServiceError);
    assert.equal(e.message, "results/main.csv is damaged");
    return true;
  });
  const sent = asked.length;
  await turn();
  assert.equal(asked.length, sent, "nothing more is asked");
  assert.ok(asked.at(-1)!.signal.aborted);
});

test("a cancelled read cancels every part of it", async () => {
  const { client, asked } = refusing(table(() => 3));
  const stop = new AbortController();
  const read = client.open("run.pbr").at(1, { columns: LONG }, stop.signal);
  stop.abort();
  await assert.rejects(read, { name: "AbortError" });
  assert.ok(asked.length > 0 && asked.length <= 4 && asked.every((a) => a.signal.aborted));
});

/** A results file of one table with a vector of 800 elements and 600 signals of long names, four rows. */
async function wide() {
  const w = new ResultsWriter({
    manifest: {
      created: new Date(0),
      origin: { app: "script" },
      results: {
        table: [{ id: "main", kind: "variable" }],
        signal: [{ id: WIDE, table: "main", shape: [800] }, ...LONG.map((id) => ({ id, table: "main" }))],
      },
    },
    store: memoryStore(),
  });
  const columns = [...ELEMENTS, ...LONG];
  const rows = await w.table("main", ["t", ...columns]);
  for (let i = 0; i < 4; i++) await rows.row([i, ...columns.map((c) => value(c, i))]);
  return readResults(await new Response((await w.finish()).zip()).blob());
}

test("the plot's traces of an 800-element vector and of 600 signals with long names, whole and thinned", async () => {
  const answer = await serving(await wide());
  const thin = table(() => 4);
  const { client, asked } = refusing((a) => (a.route === "results/thin" ? thin(a) : answer(a)));
  const run = await openResults("run.pbr", { client });
  for (const [ids, columns] of [
    [[WIDE], ELEMENTS],
    [LONG, LONG],
  ] as const) {
    for (const long of [false, true]) {
      asked.length = 0;
      const source = new TraceSource(run, 0, long ? 1 : undefined);
      const traces = await source.traces(ids);
      assert.deepEqual(
        traces.map((t) => t.column),
        columns,
      );
      for (const t of traces)
        assert.deepEqual(
          Array.from(t.minmax.v),
          [0, 1, 2, 3].map((row) => value(t.column, row)),
          t.column,
        );
      if (!long) assert.ok(asked.length > 3, `${asked.length} parts`);
    }
  }
});

test("a newer look at a long table cancels every part of the one before, and says nothing of it", async () => {
  const answer = await serving(await wide());
  const thin = table(() => 4);
  let held: (() => void)[] | undefined;
  const { client, asked } = refusing(async (a) => {
    if (a.route !== "results/thin") return answer(a);
    if (held) await new Promise<void>((go) => held!.push(go));
    return thin(a);
  });
  const source = new TraceSource(await openResults("run.pbr", { client }), 0, 1);
  await source.traces([WIDE]);
  const overview = asked.length;
  const waiting: (() => void)[] = [];
  held = waiting;
  const first = source.look(0.5, 1.5, 1000);
  await turn();
  const before = asked.slice(overview);
  held = undefined;
  const second = source.look(1, 2, 1000);
  assert.ok(before.length > 0 && before.every((a) => a.signal.aborted));
  for (const go of waiting) go();
  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.ok(asked.slice(overview + before.length).every((a) => !a.signal.aborted));
});
