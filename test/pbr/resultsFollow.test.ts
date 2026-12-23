// followResults (src/results/resultsFollow.ts): a file the service is writing, followed as a live source, against a
// fake service whose file grows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pbrClient } from "../../src/pbr/client.ts";
import { writeFrame } from "../../src/pbr/frames.ts";
import { followResults } from "../../src/results/resultsFollow.ts";
import type { LiveResults } from "../../src/results/resultsLive.ts";
import { openResults } from "../../src/results/resultsRemote.ts";

/** A service of one run being written: table `main`, its signal `x` twice its `t`. */
async function run() {
  const file = { rows: 3, state: "writing", tables: ["main"], events: [{ t: 0, kind: "start", name: "go" }] };
  const listeners = new Map<string, (e: { data: string }) => void>();
  const asked: string[] = [];
  const offsets: number[] = [];
  let closed = false;
  const client = pbrClient({
    base: "http://pbr.test/pbr/0",
    eventSource: () => ({
      addEventListener: (type, on) => listeners.set(type, on),
      close: () => (closed = true),
      onerror: null,
    }),
    fetch: (async (input: string) => {
      const url = new URL(input);
      const route = url.pathname.replace("/pbr/0/", "");
      asked.push(route);
      if (route === "manifest")
        return Response.json({
          kind: "results",
          kind_version: "1.0",
          results: {
            table: file.tables.map((id) => ({ id })),
            signal: file.tables.map((id) => ({ id: id === "main" ? "x" : `x_${id}`, table: id })),
          },
        });
      if (route === "state") return Response.json({ state: file.state, stale: "none" });
      if (route === "results/signals")
        return Response.json({
          tables: file.tables.map((id) => ({ id, rows: file.rows, first: 0, last: file.rows - 1 })),
        });
      if (route === "results/records") {
        const from = Number(url.searchParams.get("offset"));
        offsets.push(from);
        return Response.json({ rows: file.events.slice(from), next: null });
      }
      const [a, b] = url.searchParams.get("rows")!.split("-").map(Number);
      const t = Float64Array.from({ length: b! - a! + 1 }, (_, i) => a! + i);
      const column = url.searchParams.get("columns")!.split(",")[1]!;
      return new Response(
        writeFrame([
          { id: "t", type: "f64", values: t },
          { id: column, type: "f64", values: t.map((v) => v * 2) },
        ]) as BodyInit,
      );
    }) as typeof fetch,
  });
  const emit = (event: string, data: object = {}) =>
    listeners.get(`pbr.${event}`)!({ data: JSON.stringify({ path: "run.pbr", ...data }) });
  return { remote: await openResults("run.pbr", { client }), file, emit, asked, offsets, closed: () => closed };
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(ok());
};
const values = async (live: LiveResults) => Array.from((await live.readTable("main")).x!.values as Float64Array);

test("a file being written is followed row by row until its run ends", async () => {
  const { remote, file, emit, asked, offsets, closed } = await run();
  const sources: LiveResults[] = [];
  followResults(remote, (live) => sources.push(live), { every: 60_000 });
  await until(() => sources.length === 1);
  const [live] = sources;
  assert.equal(live!.running, true);
  assert.deepEqual(await values(live!), [0, 2, 4]);
  assert.equal((await live!.events()).length, 1);

  file.rows = 5;
  file.events.push({ t: 4, kind: "when", name: "contact" });
  asked.length = 0;
  emit("grew", { tables: [{ id: "main", rows: 5, t: 4 }] });
  await until(() => live!.table("main")!.rows === 5);
  assert.deepEqual(await values(live!), [0, 2, 4, 6, 8]);
  await until(() => asked.includes("results/records"));
  assert.equal((await live!.events()).length, 2);
  assert.deepEqual(offsets, [0, 1], "only the events it did not have are asked for");

  [file.rows, file.state] = [6, "complete"];
  emit("finished");
  await until(() => !live!.running);
  assert.deepEqual(await values(live!), [0, 2, 4, 6, 8, 10]);
  assert.equal(closed(), true);
  assert.equal(sources.length, 1);
});

test("a finish whose event was lost is noticed by asking", async () => {
  const { remote, file, closed } = await run();
  const sources: LiveResults[] = [];
  followResults(remote, (live) => sources.push(live), { every: 20 });
  await until(() => sources.length === 1);
  [file.rows, file.state] = [4, "complete"];
  await until(() => !sources[0]!.running);
  assert.deepEqual(await values(sources[0]!), [0, 2, 4, 6]);
  assert.equal(closed(), true);
});

test("a table declared later gives a new source, and a removed file ends it", async () => {
  const { remote, file, emit, closed } = await run();
  const sources: LiveResults[] = [];
  const stop = followResults(remote, (live) => sources.push(live), { every: 20 });
  await until(() => sources.length === 1);
  file.tables.push("slow");
  await until(() => sources.length === 2);
  assert.deepEqual(
    sources[1]!.tables.map((t) => [t.id, t.rows]),
    [
      ["main", 3],
      ["slow", 3],
    ],
  );
  emit("removed", { reason: "user" });
  await until(() => !sources[1]!.running);
  assert.equal(closed(), true);
  stop();
});
