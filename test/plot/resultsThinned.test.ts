// A plot's traces of a results file the pbr service holds (src/plot/resultsplot/traces.ts): a short table read whole,
// a long one thinned by the service, made fine over what is shown and read out by the service's own values. The
// service is a fake one that thins as api.md 2.2 says, a break where cells are missing with it; the difference of any
// two of its files is `x` itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DifferenceSource } from "../../src/plot/resultsplot/difference.ts";
import { bitIdentical, drawnOf, shownAt, viewFrom } from "../../src/plot/resultsplot/model.ts";
import { timeSpan, TraceSource, valueAt } from "../../src/plot/resultsplot/traces.ts";
import { pbrClient } from "../../src/pbr/client.ts";
import { writeFrame } from "../../src/pbr/frames.ts";
import { openResults } from "../../src/results/resultsRemote.ts";

const N = 10_000;
const T = Float64Array.from({ length: N }, (_, i) => i / 1000);
const X = Float64Array.from(T, (t) => Math.sin(40 * t));

type Asked = { route: string; query: Record<string, string> };

/** Rows first..last, with no value. */
type Gap = [number, number];
const gone = (i: number, gap?: Gap) => gap !== undefined && i >= gap[0] && i <= gap[1];

/** Each bucket's first, lowest, highest and last sample, in row order, none twice; between two with missing cells
 * between them, the first of those. */
function thinned(from: number, to: number, buckets: number, gap?: Gap) {
  const kept: number[] = [];
  const width = (to - from) / buckets;
  for (let b = 0, i = 0; b < buckets; b++) {
    while (i < N && T[i]! < from + b * width) i++;
    let [first, lo, hi, last] = [-1, -1, -1, -1];
    for (; i < N && (T[i]! < from + (b + 1) * width || (b === buckets - 1 && T[i]! <= to)); i++) {
      if (gone(i, gap)) continue;
      if (first < 0) [first, lo, hi] = [i, i, i];
      if (X[i]! < X[lo]!) lo = i;
      if (X[i]! > X[hi]!) hi = i;
      last = i;
    }
    if (first >= 0) kept.push(...[...new Set([first, lo, hi, last])].sort((a, c) => a - c));
  }
  return kept.flatMap((i, k) => (gap && k && kept[k - 1]! < gap[0] && i > gap[1] ? [gap[0], i] : [i]));
}

async function opened(hash = "a", hold?: (asked: Asked) => Promise<void> | undefined, gap?: Gap) {
  const asked: Asked[] = [];
  const client = pbrClient({
    base: "http://pbr.test/pbr/0",
    fetch: (async (input: string) => {
      const url = new URL(input);
      const route = url.pathname.replace("/pbr/0/", "");
      const query = Object.fromEntries(url.searchParams);
      asked.push({ route, query });
      await hold?.({ route, query });
      if (route === "manifest")
        return Response.json({
          kind: "results",
          kind_version: "1.0",
          part: [{ path: "tables/main.csv", sha256: `sha256:${hash}` }],
          results: { table: [{ id: "main" }], signal: [{ id: "x", table: "main" }] },
        });
      if (route === "state") return Response.json({ state: "complete", stale: "none" });
      if (route === "results/signals")
        return Response.json({ tables: [{ id: "main", rows: N, first: 0, last: T[N - 1] }] });
      // not the drawn line's value, so that a readout shows where it came from
      if (route === "results/at")
        return Response.json({ t: Number(query.t), values: { x: query.path === "other.pbr" ? 10 : 7 } });
      const thinning = route === "results/thin" || route === "results/difference";
      const keep = thinning
        ? thinned(Number(query.from ?? 0), Number(query.to ?? T[N - 1]), Number(query.buckets), gap)
        : [...T.keys()];
      const column = (id: string, of: Float64Array) => ({
        id,
        type: "f64" as const,
        values: Float64Array.from(keep, (i) => of[i]!),
        ...(of === X && gap && { missing: Uint8Array.from(keep, (i) => (gone(i, gap) ? 1 : 0)) }),
      });
      const frame = writeFrame([column("t", T), column("x", X)]);
      if (!thinning) return new Response(frame as BodyInit);
      // a thinned frame says which column it is for
      const end = frame.indexOf(10);
      const head = { ...JSON.parse(new TextDecoder().decode(frame.subarray(0, end))), for: "x" };
      return new Response(Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`), frame.subarray(end + 1)]));
    }) as typeof fetch,
  });
  return { results: await openResults("run.pbr", { client }), client, asked };
}

const routes = (asked: Asked[]) => asked.map((a) => a.route);
const between = (t: ArrayLike<number>, n: number, a: number, b: number) =>
  Array.from({ length: n }, (_, i) => t[i]!).filter((x) => x >= a && x <= b).length;

test("a short table of a file the service holds is read whole, as a file is", async () => {
  const { results, asked } = await opened();
  asked.length = 0;
  const [x] = await new TraceSource(results).traces(["x"]);
  assert.deepEqual(routes(asked), ["results/rows"]);
  assert.equal(x!.thinned, undefined);
  assert.equal(x!.minmax.n, N);
});

test("a long table is drawn from thinned columns, made fine over what is shown", async () => {
  const { results, asked } = await opened();
  asked.length = 0;
  const source = new TraceSource(results, 0, 1000);
  const [x] = await source.traces(["x"]);
  assert.deepEqual(routes(asked), ["results/thin"]);
  assert.equal(asked[0]!.query.buckets, "2048");
  assert.equal(x!.thinned, true);
  const overview = x!.minmax.n;
  assert.ok(overview < N, `${overview}`);
  assert.deepEqual(timeSpan([x!]), [0, T[N - 1]]);
  assert.equal(await source.traces(["x"]).then((t) => t[0]), x);

  // zoomed to a tenth of a second: a bucket a pixel there and a width on each side, every sample shows
  asked.length = 0;
  assert.equal(await source.look(2, 2.1, 400), true);
  assert.deepEqual(routes(asked), ["results/thin"]);
  assert.equal(asked[0]!.query.buckets, "1200");
  assert.ok(Math.abs(Number(asked[0]!.query.from) - 1.9) < 1e-9 && Math.abs(Number(asked[0]!.query.to) - 2.2) < 1e-9);
  assert.equal(between(x!.minmax.t, x!.minmax.n, 2, 2.1), between(T, N, 2, 2.1));
  assert.deepEqual(timeSpan([x!]), [0, T[N - 1]]);
  const t = Array.from({ length: x!.minmax.n }, (_, i) => x!.minmax.t[i]!);
  assert.deepEqual(
    t,
    [...t].sort((a, b) => a - b),
  );

  // the same view again, or one inside what was fetched, asks nothing
  asked.length = 0;
  assert.equal(await source.look(2, 2.1, 400), false);
  assert.equal(await source.look(2.02, 2.12, 400), false);
  assert.deepEqual(asked, []);

  // zoomed out again: the overview is as fine as the screen
  assert.equal(await source.look(0, 10, 400), true);
  assert.equal(x!.minmax.n, overview);
  assert.deepEqual(asked, []);
});

test("an answer a later look overtook changes nothing", async () => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  const { results } = await opened("a", (a) => (a.route === "results/thin" && a.query.from === "0" ? held : undefined));
  const source = new TraceSource(results, 0, 1000);
  const [x] = await source.traces(["x"]).catch(() => assert.fail());
  const first = source.look(1, 2, 400);
  assert.equal(await source.look(5, 5.1, 400), true);
  const n = x!.minmax.n;
  release();
  assert.equal(await first, false);
  assert.equal(x!.minmax.n, n);
});

test("a long table with a gap draws like a short one: the line breaks there, zoomed into it too", async () => {
  const gap: Gap = [3000, 6000]; // 3 s to 6 s
  const { results } = await opened("a", undefined, gap);
  const [short] = await new TraceSource(results).traces(["x"]);
  const source = new TraceSource(results, 0, 1000);
  const [long] = await source.traces(["x"]);
  const at = (tr: typeof long) => [2.5, 3, 4.5, 6, 6.5].map((x) => valueAt(tr!, x) === null);
  assert.deepEqual(at(short), [false, true, true, true, false]);
  assert.deepEqual(at(long), at(short));
  // the view's samples end where the gap begins, or begin where it ends: the break stays beside them
  for (const [x0, x1] of [
    [2.9, 3.1],
    [5.9, 6.1],
    [4, 4.2],
  ] as const) {
    await source.look(x0, x1, 400);
    assert.deepEqual(at(long), at(short), `${x0} to ${x1}`);
  }
});

test("a thinned trace's readouts are the service's values; x–y and fft read every sample", async () => {
  const { results, asked } = await opened();
  const source = new TraceSource(results, 0, 1000);
  const traces = await source.traces(["x"]);
  const { drawn } = drawnOf(traces, viewFrom(undefined, results), {});
  assert.notEqual(shownAt(drawn[0]!, 2.0005), 7);
  asked.length = 0;
  assert.equal(await source.read([2.0005]), true);
  assert.deepEqual(routes(asked), ["results/at"]);
  assert.equal(shownAt(drawn[0]!, 2.0005), 7);
  assert.equal(await source.read([2.0005]), false);

  const [whole] = await source.traces(["x"], true);
  assert.equal(whole!.thinned, undefined);
  assert.equal(whole!.minmax.n, N);
});

test("two long files' difference is the service's: thinned, made fine over what is shown, read by its values", async () => {
  const { results, client, asked } = await opened();
  const other = await openResults("other.pbr", { client });
  assert.equal(other.where, results.where);
  const [a] = await new TraceSource(results, 0, 1000).traces(["x"]);
  const [b] = await new TraceSource(other, 1, 1000).traces(["x"]);
  const source = new DifferenceSource(results, other);
  asked.length = 0;
  const d = await source.trace(a!, b!);
  assert.deepEqual(asked, [
    { route: "results/difference", query: { a: "run.pbr", b: "other.pbr", signal: "x", buckets: "2048" } },
  ]);
  assert.deepEqual([d.key, d.label, d.file, d.thinned], ["Δ1:x", "Δ x", 1, true]);
  assert.equal(await source.trace(a!, b!), d);

  asked.length = 0;
  assert.equal(await source.look(2, 2.1, 400), true);
  assert.deepEqual(routes(asked), ["results/difference"]);
  assert.equal(asked[0]!.query.buckets, "1200");
  assert.equal(between(d.minmax.t, d.minmax.n, 2, 2.1), between(T, N, 2, 2.1));

  // a readout is what the two files have there, the one less the other
  asked.length = 0;
  assert.equal(await source.read([2.0005]), true);
  assert.deepEqual(routes(asked), ["results/at", "results/at"]);
  assert.equal(d.exact!.get(2.0005), 3);
});

test("two files the service holds are bit-identical by their parts' hashes", async () => {
  const [a, same, other] = await Promise.all([opened("a"), opened("a"), opened("b")]);
  assert.equal(bitIdentical(a.results, same.results), true);
  assert.equal(bitIdentical(a.results, other.results), false);
});
