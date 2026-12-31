// pbrClient against a fake pbr service built from paperboat's API cases (test/fixtures/pbr/api, api.md 7): each step of
// a case is one method's request, checked as the service would read it, and its answer read back through the method.
// The routes no case asks for are checked against api.md in the second half.
import "../ownFolders.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { PbrServiceError, type PbrWriting, pbrClient } from "../../src/pbr/client.ts";
import { type Frame, type FrameColumn, readFrames, writeFrame } from "../../src/pbr/frames.ts";
import { FIXTURES } from "./fixtures.ts";

type Asked = {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
};
type Answer = { status?: number; headers?: Record<string, string>; body?: string | Uint8Array };

/** A service that answers each request with what `answer` says of it, and keeps what was asked. */
async function service(answer: (asked: Asked) => Answer) {
  const asked: Asked[] = [];
  const server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (d) => parts.push(d));
    req.on("end", () => {
      const url = new URL(req.url!, "http://x");
      const one = {
        method: req.method!,
        path: url.pathname.replace("/pbr/0/", ""),
        query: Object.fromEntries(url.searchParams),
        headers: req.headers,
        body: Buffer.concat(parts),
      };
      asked.push(one);
      const a = answer(one);
      res.writeHead(a.status ?? 200, a.headers);
      res.end(a.body);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/pbr/0`;
  return { base, asked, close: () => server.close() };
}

// ── the API cases ──

type Step = {
  request: {
    method: string;
    path: string;
    query?: Record<string, string>;
    headers?: Record<string, string | null>;
    body?: any;
    text?: string;
  };
  response: {
    status: number;
    headers?: Record<string, string>;
    json?: any;
    text?: string;
    base64?: string;
    file?: string;
    registry?: string;
  };
};

/** "@any" in an expected answer matches anything; the fake gives a string for it. */
const given = (v: any): any =>
  v === "@any"
    ? "any"
    : Array.isArray(v)
      ? v.map(given)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, given(x)]))
        : v;

const registry = { kinds: [{ kind: "results", kind_version: "1.1", label: "Paperboat results" }] };

/** The fake's answer to a step: the case's own. */
function answerOf(r: Step["response"]): Answer {
  const headers = { ...r.headers };
  if (r.file) return { status: r.status, headers, body: readFileSync(join(FIXTURES, r.file)) };
  if (r.base64 !== undefined) return { status: r.status, headers, body: Buffer.from(r.base64, "base64") };
  if (r.text !== undefined) return { status: r.status, headers, body: r.text };
  const json = r.registry === "kinds" ? registry : r.registry === "results" ? registry.kinds[0] : given(r.json);
  return { status: r.status, headers, body: JSON.stringify(json === "any" ? {} : json) };
}

const sameNumber = (a: string, b: string) => a === b || (a !== "" && Number(a) === Number(b));

/** The request the client made is the step's. */
function assertAsked(asked: Asked, s: Step["request"], id: string) {
  assert.equal(asked.method, s.method);
  assert.equal(asked.path, s.path.replace("{id}", id));
  const query = s.query ?? {};
  assert.deepEqual(Object.keys(asked.query).sort(), Object.keys(query).sort(), "query keys");
  for (const [k, v] of Object.entries(query))
    assert.ok(sameNumber(asked.query[k]!, v), `${k}: ${asked.query[k]} = ${v}`);
  for (const [k, v] of Object.entries(s.headers ?? {})) assert.equal(asked.headers[k.toLowerCase()], v, k);
  if (s.method !== "GET") assert.equal(asked.headers["paperboat-pbr"], "0");
  if (s.body !== undefined) assert.deepEqual(JSON.parse(asked.body.toString()), s.body);
  if (s.text !== undefined) assert.equal(asked.body.toString(), s.text);
}

async function all(frames: AsyncIterable<Frame>) {
  const out: Frame[] = [];
  for await (const f of frames) out.push(f);
  return out;
}

/** The step's request through the client's method for its route: the answer as the case writes one. */
async function call(client: ReturnType<typeof pbrClient>, s: Step["request"], writing: () => PbrWriting) {
  const q = s.query ?? {};
  const file = client.open(q.path!);
  const etag = s.headers?.["If-Match"] ?? undefined;
  const list = (v: string | undefined) => v?.split(",").map(decodeURIComponent); // as the service reads one
  const number = (v: string | undefined) => (v === undefined ? undefined : Number(v));
  const range = { table: q.table, columns: list(q.columns), from: number(q.from), to: number(q.to), rows: q.rows };
  const changed = async (p: Promise<{ etag: string }>) => {
    const { etag: now, ...json } = await p;
    return { json, etag: now };
  };
  switch (`${s.method} ${s.path}`) {
    case "GET hello":
      return { json: await client.hello() };
    case "GET limits":
      return { json: await client.limits() };
    case "GET kinds":
      return { json: { kinds: await client.kinds() } };
    case "GET head":
      return { json: await client.head(q.path!) };
    case "POST heads":
      return { json: { heads: await client.heads(s.body.paths) } };
    case "GET manifest": {
      if (q.as === "toml") return file.toml().then((t) => ({ text: t.text, etag: t.etag }));
      return file.manifest().then((m) => ({ json: m.manifest, etag: m.etag }));
    }
    case "GET parts":
      return { json: { parts: await file.parts() } };
    case "GET check":
      return { json: await file.check() };
    case "GET state":
      return { json: await file.state() };
    case "GET sources":
      return { json: { sources: await file.sources() } };
    case "GET edits":
      return { json: { edits: await file.edits() } };
    case "GET part":
      return { bytes: new Uint8Array(await (await file.part(q.part!)).arrayBuffer()) };
    case "GET results/signals":
      return { json: await file.signals() };
    case "GET results/rows":
      if (q.as === "csv") return { text: await file.csv(range) };
      return { frames: await all(file.rows(range)) };
    case "GET results/thin":
      return { frames: await all(file.thin({ ...range, buckets: Number(q.buckets) })) };
    case "GET results/difference":
      return { frames: await all(client.difference(q.a!, q.b!, q.signal!, { buckets: Number(q.buckets) })) };
    case "GET results/at":
      return { json: await file.at(Number(q.t), { columns: list(q.columns), side: q.side as "left" | "right" }) };
    case "GET results/records":
      return { json: await file.records(q.part as "log.csv", { offset: number(q.offset), limit: number(q.limit) }) };
    case "GET find":
      return { json: { files: await client.find(q as any) } };
    case "PATCH file":
      return changed(client.patch(q.path!, s.body, etag));
    case "POST edit":
      return changed(client.edit(q.path!, s.body, etag));
    case "POST undo":
      return changed(client.undo(q.path!, s.body, { edit: number(q.edit), etag }));
    case "POST subset":
      return { json: await client.subset(s.body, etag) };
    case "POST write/{id}/results/table":
      return { json: await writing().table(s.body.table, s.body.signals) };
    case "POST write/{id}/results/rows":
      return { json: await writing().rows(q.table!, s.text!) };
    case "POST write/{id}/finish":
      return { json: await writing().finish(s.body.manifest) };
    default:
      if (s.method === "GET" && s.path.startsWith("kinds/")) return { json: await client.kind(s.path.slice(6)) };
      throw new Error(`no method for ${s.method} ${s.path}`);
  }
}

/** Columns frames read the plain way, apart from frames.ts: each column's numbers, null where missing. */
function plainFrames(bytes: Buffer) {
  const out: { rows: number; for?: string; columns: Record<string, (number | bigint | null)[]> }[] = [];
  let at = 0;
  while (at < bytes.length) {
    const end = bytes.indexOf(10, at);
    const head = JSON.parse(bytes.subarray(at, end).toString());
    at = end + 1;
    const columns: Record<string, (number | bigint | null)[]> = {};
    for (const c of head.columns) {
      const width = c.type === "bool" ? 1 : 8;
      const mask = at + head.rows * width;
      columns[c.id] = Array.from({ length: head.rows }, (_, i) => {
        if (c.missing && (bytes[mask + (i >> 3)]! >> (i & 7)) & 1) return null;
        if (c.type === "bool") return bytes[at + i]!;
        return c.type === "i64" ? bytes.readBigInt64LE(at + i * 8) : bytes.readDoubleLE(at + i * 8);
      });
      at = mask + (c.missing ? Math.ceil(head.rows / 8) : 0);
    }
    out.push({ rows: head.rows, ...(head.for === undefined ? {} : { for: head.for }), columns });
  }
  return out;
}

const plain = (frames: Frame[]) =>
  frames.map((f) => ({
    rows: f.rows,
    ...(f.for === undefined ? {} : { for: f.for }),
    columns: Object.fromEntries(
      f.columns.map((c) => [
        c.id,
        Array.from(c.values as ArrayLike<number | bigint>, (v, i) => (c.missing?.[i] ? null : v)),
      ]),
    ),
  }));

const CASES = join(FIXTURES, "api");

for (const name of readdirSync(CASES, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()) {
  test(`api/${name}`, async () => {
    const steps: Step[] = JSON.parse(readFileSync(join(CASES, name, "case.json"), "utf8")).steps;
    let step: Step;
    const fake = await service(() => answerOf(step.response));
    const client = pbrClient({ base: fake.base });
    let writing: PbrWriting | undefined;
    let ran = 0;
    for (step of steps) {
      const { request: s, response: r } = step;
      // a write without its header is the service's to refuse: the client always sends it
      if (s.method !== "GET" && s.headers?.["Paperboat-Pbr"] === null) continue;
      const before = fake.asked.length;
      const run = async () => {
        if (s.method === "POST" && s.path === "write") {
          writing = await client.write(s.body);
          return { json: { id: writing.id, path: writing.path, root: writing.root } };
        }
        return call(client, s, () => writing!);
      };
      if (r.status >= 400) {
        await assert.rejects(run, (e: unknown) => {
          assert.ok(e instanceof PbrServiceError, String(e));
          assert.equal(e.status, r.status);
          assert.equal(e.reason, r.json.error.code);
          if (r.json.error.part) assert.equal(e.part, r.json.error.part);
          return true;
        });
      } else {
        const got: any = await run();
        const want = answerOf(r);
        if (got.frames) assert.deepEqual(plain(got.frames), plainFrames(want.body as Buffer), s.path);
        else if (got.bytes) assert.deepEqual(Buffer.from(got.bytes), Buffer.from(want.body as Buffer));
        else if (got.text !== undefined) assert.equal(got.text, Buffer.from(want.body!).toString());
        else assert.deepEqual(got.json, JSON.parse(String(want.body)), `${s.method} ${s.path}`);
        if (r.headers?.ETag) assert.equal(`"${got.etag}"`, r.headers.ETag);
      }
      assert.equal(fake.asked.length, before + 1);
      assertAsked(fake.asked.at(-1)!, s, writing?.id ?? "");
      ran++;
    }
    assert.ok(ran > 0);
    fake.close();
  });
}

// ── the routes no case asks for ──

test("a write: parts, sources, records, columns frames and a stop, the root named for kept runs", async () => {
  const fake = await service((a) => ({
    body: JSON.stringify(a.path === "write" ? { id: "w1", path: "runs/a.pbr", root: "spool:simplicial" } : {}),
  }));
  const client = pbrClient({ base: fake.base });
  const writing = await client.write({
    kind: "results",
    manifest: { origin: { app: "x" } },
    name: "a",
    spool: "simplicial",
    keep: 3,
  });
  await writing.part("views/a.json", "{}", { type: "application/json", role: "note" });
  await writing.append("log.txt", "one\n");
  await writing.source("flow.json", "flow");
  await writing.events([{ t: 0, kind: "start" }]);
  await writing.parameters([{ name: "k", value: 1 }]);
  await writing.log([{ t: 0, message: "go" }]);
  await writing.rows("main", [
    { id: "t", type: "f64", values: Float64Array.of(0, 0.5) },
    { id: "n", type: "i64", values: BigInt64Array.of(7n, 0n), missing: Uint8Array.of(0, 1) },
    { id: "on", type: "bool", values: Uint8Array.of(1, 0) },
  ]);
  await writing.finish({ results: { run: { status: "finished" } } });
  await writing.stop();
  assert.deepEqual(
    fake.asked.map((a) => `${a.method} ${a.path} ${new URLSearchParams(a.query)}`),
    [
      "POST write ",
      "PUT write/w1/part root=spool%3Asimplicial&part=views%2Fa.json&type=application%2Fjson&role=note",
      "POST write/w1/append root=spool%3Asimplicial&part=log.txt",
      "POST write/w1/source root=spool%3Asimplicial&from=flow.json&role=flow",
      "POST write/w1/results/events root=spool%3Asimplicial",
      "POST write/w1/results/parameters root=spool%3Asimplicial",
      "POST write/w1/results/log root=spool%3Asimplicial",
      "POST write/w1/results/rows root=spool%3Asimplicial&table=main",
      "POST write/w1/finish root=spool%3Asimplicial",
      "DELETE write/w1 root=spool%3Asimplicial",
    ],
  );
  assert.equal(fake.asked[1]!.headers["content-type"], "application/json");
  assert.equal(fake.asked[2]!.body.toString(), "one\n");
  assert.deepEqual(JSON.parse(fake.asked[4]!.body.toString()), { rows: [{ t: 0, kind: "start" }] });
  assert.equal(fake.asked[7]!.headers["content-type"], "application/vnd.paperboat.columns");
  const [frame] = plain(await all(readFrames(new Uint8Array(fake.asked[7]!.body))));
  assert.deepEqual(frame, { rows: 2, columns: { t: [0, 0.5], n: [7n, null], on: [1, 0] } });
  assert.match(
    fake.asked[7]!.body.toString("latin1"),
    /^\{"columns":\[\{"id":"t","type":"f64"\},\{"id":"n","type":"i64","missing":true\},/,
  );
  assert.deepEqual(JSON.parse(fake.asked[8]!.body.toString()), {
    manifest: { results: { run: { status: "finished" } } },
  });
  fake.close();
});

test("export, import, compare and difference, a kept run's find, and a client with a root of its own", async () => {
  const fake = await service((a) => {
    if (a.path === "export" && a.method === "GET")
      return {
        headers: { "content-disposition": "attachment; filename=\"a__.csv\"; filename*=UTF-8''a%C3%A9.csv" },
        body: "t,x\n",
      };
    if (a.path === "results/difference")
      return { body: writeFrame([{ id: "t", type: "f64", values: Float64Array.of(1) }]) };
    return { body: JSON.stringify({ files: [] }) };
  });
  const client = pbrClient({ base: `${fake.base}/`, root: "r1" });
  const out = await client.export("runs/a.pbr", { as: "csv", signals: ["x", "y"], from: 0, to: 1 });
  assert.equal(out.name, "aé.csv");
  assert.equal(await out.blob.text(), "t,x\n");
  await client.exportInto({ path: "runs/a.pbr", as: "mat", target: { name: "a", dir: "exports" } });
  await client.import({
    as: "csv",
    target: "runs/in.pbr",
    file: new TextEncoder().encode("t,x\n0,1\n"),
    title: "In",
    units: { x: "m" },
  });
  await client.import({
    as: "mat",
    target: "runs/om.pbr",
    from: "build/a_res.mat",
    init: "build/a_init.xml",
    app: "articula",
  });
  await client.compare("a.pbr", "b.pbr");
  assert.equal((await all(client.difference("a.pbr", "b.pbr", "x", { buckets: 100 })))[0]!.rows, 1);
  await client.find({ spool: "julix", deep: true });
  assert.deepEqual(
    fake.asked.map(
      (a) => `${a.method} ${a.path} ${decodeURIComponent(String(new URLSearchParams(a.query))).replaceAll("+", " ")}`,
    ),
    [
      "GET export root=r1&path=runs/a.pbr&as=csv&signals=x,y&from=0&to=1",
      "POST export root=r1",
      'POST import root=r1&as=csv&target=runs/in.pbr&title=In&units={"x":"m"}',
      "POST import root=r1&as=mat&target=runs/om.pbr&from=build/a_res.mat&init=build/a_init.xml&app=articula",
      "GET compare root=r1&a=a.pbr&b=b.pbr",
      "GET results/difference root=r1&a=a.pbr&b=b.pbr&signal=x&buckets=100",
      "GET find root=spool:julix&deep=true",
    ],
  );
  assert.equal(fake.asked[2]!.body.toString(), "t,x\n0,1\n");
  assert.equal(fake.asked[2]!.headers["content-type"], "application/octet-stream");
  assert.equal(fake.asked[3]!.body.length, 0);
  fake.close();
});

test("kept runs: counted by group, saved into the folder where nothing is, and removed", async () => {
  const fake = await service((a) => {
    if (a.path === "write") return { body: '{"id":"w1","path":"5f1d/a.pbr","root":"spool:articula"}' };
    if (a.path === "runs") return { body: '{"removed":["5f1d/a.pbr"]}' };
    return { status: 409, body: '{"error":{"code":"exists","message":"runs/a.pbr is there already"}}' };
  });
  const client = pbrClient({ base: fake.base });
  const runs = client.spool("articula");
  const manifest = { origin: { app: "articula" } };
  await client.write({ kind: "results", manifest, name: "a", spool: "articula", keep: 20, group: "Tank.Level" });
  await assert.rejects(
    client.subset({
      app: "articula",
      source: { spool: "articula", run: "5f1d/a.pbr" },
      to: { path: "runs/a.pbr", over: false },
      drop_parameters: ["variable"],
    }),
    (e: PbrServiceError) => e.reason === "exists" && e.status === 409 && e.message === "runs/a.pbr is there already",
  );
  assert.deepEqual(await runs.removeRuns({ path: "5f1d/a.pbr" }), ["5f1d/a.pbr"]);
  await runs.removeRuns({ group: "" });
  assert.deepEqual(
    fake.asked.map((a) => `${a.method} ${a.path} ${new URLSearchParams(a.query)}`),
    [
      "POST write ",
      "POST subset ",
      "DELETE runs root=spool%3Aarticula&path=5f1d%2Fa.pbr",
      "DELETE runs root=spool%3Aarticula&group=",
    ],
  );
  assert.equal(JSON.parse(fake.asked[0]!.body.toString()).group, "Tank.Level");
  assert.deepEqual(JSON.parse(fake.asked[1]!.body.toString()).to, { path: "runs/a.pbr", over: false });
  assert.equal(fake.asked[2]!.headers["paperboat-pbr"], "0");
  fake.close();
});

test("events: each of the service's names, told with what it says, until closed", () => {
  const listeners: Record<string, (e: { data: string }) => void> = {};
  let url = "";
  let closed = false;
  const client = pbrClient({
    eventSource: (u) => {
      url = u;
      return {
        addEventListener: (type, l) => {
          listeners[type] = l;
        },
        close: () => {
          closed = true;
        },
        onerror: null,
      };
    },
  });
  const heard: unknown[] = [];
  const stop = client.events({ dir: "runs" }, (e) => heard.push(e));
  assert.equal(url, "/__paperboat/pbr/events?dir=runs");
  assert.deepEqual(Object.keys(listeners).sort(), [
    "pbr.current",
    "pbr.edited",
    "pbr.finished",
    "pbr.grew",
    "pbr.removed",
    "pbr.renamed",
    "pbr.stale",
    "pbr.stopped",
    "pbr.writing",
  ]);
  listeners["pbr.grew"]!({ data: '{"path":"runs/a.pbr","kind":"results","tables":[{"id":"main","rows":2,"t":1}]}' });
  assert.deepEqual(heard, [
    { event: "grew", path: "runs/a.pbr", kind: "results", tables: [{ id: "main", rows: 2, t: 1 }] },
  ]);
  stop();
  assert.equal(closed, true);
});

/** Event sources as the client makes them, for a test to raise events and errors on. */
function eventSources() {
  const made: { url: string; closed: boolean; say(event: string, path: string): void; fail(state: number): void }[] =
    [];
  const make = (url: string) => {
    const listeners = new Map<string, (e: { data: string }) => void>();
    let readyState = 0;
    const source = {
      get readyState() {
        return readyState;
      },
      addEventListener: (type: string, l: (e: { data: string }) => void) => void listeners.set(type, l),
      close: () => {
        one.closed = true;
      },
      onerror: null as ((e: unknown) => void) | null,
    };
    const one = {
      url,
      closed: false,
      say: (event: string, path: string) =>
        listeners.get(event === "open" ? event : `pbr.${event}`)?.({ data: JSON.stringify({ path }) }),
      fail: (state: number) => {
        readyState = state;
        source.onerror?.(state);
      },
    };
    made.push(one);
    return source;
  };
  return { make, made, urls: () => made.map((s) => s.url.replace("/__paperboat/pbr/events?", "")) };
}

test("events: the watched files of a folder share one stream, each told of its own file alone", () => {
  const { make, made, urls } = eventSources();
  const client = pbrClient({ eventSource: make });
  const heard: string[] = [];
  const watch = (name: string, path: string) =>
    client.events({ path }, (e) => heard.push(`${name} ${e.event} ${e.path}`));
  const a = watch("a", "runs/a.pbr");
  const b = watch("b", "runs/b.pbr");
  const again = watch("a again", "runs/a.pbr");
  watch("top", "c.pbr");
  client.spool("articula").events({ path: "g/d.pbr" }, () => {});
  client.spool("articula").events({ path: "g/e.pbr" }, () => {});
  assert.deepEqual(urls(), ["dir=runs", "dir=", "root=spool%3Aarticula&dir=g"]);

  made[0]!.say("grew", "runs/b.pbr");
  made[0]!.say("finished", "runs/a.pbr");
  made[0]!.say("finished", "runs/not-watched.pbr");
  assert.deepEqual(heard, ["b grew runs/b.pbr", "a finished runs/a.pbr", "a again finished runs/a.pbr"]);

  a();
  a();
  b();
  assert.equal(made[0]!.closed, false);
  again();
  assert.equal(made[0]!.closed, true);
  watch("a", "runs/a.pbr");
  assert.equal(made.length, 4);
  assert.equal(made[3]!.closed, false);
});

test("events: a folder the service refuses leaves each of its files a stream of its own", () => {
  const { make, made, urls } = eventSources();
  const client = pbrClient({ eventSource: make });
  const heard: string[] = [];
  const failed: unknown[] = [];
  const stop = client.events(
    { path: "later/a.pbr" },
    (e) => heard.push(e.path),
    (e) => failed.push(e),
  );
  client.events({ path: "later/b.pbr" }, () => {});
  made[0]!.fail(2);
  assert.deepEqual(urls(), ["dir=later", "path=later%2Fa.pbr", "path=later%2Fb.pbr"]);
  assert.deepEqual(failed, [2]);
  made[1]!.say("finished", "later/a.pbr");
  assert.deepEqual(heard, ["later/a.pbr"]);
  stop();
  assert.equal(made[1]!.closed, true);
  assert.equal(made[2]!.closed, false);
  client.events({ path: "later/c.pbr" }, () => {});
  assert.equal(urls()[3], "dir=later");
});

test("events: a folder's stream that drops is kept, and one given up is asked for anew by the next watch", () => {
  const { make, made, urls } = eventSources();
  const client = pbrClient({ eventSource: make });
  const stop = client.events({ path: "runs/a.pbr" }, () => {});
  made[0]!.say("open", "");
  made[0]!.fail(0); // a browser asks again by itself
  client.events({ path: "runs/b.pbr" }, () => {});
  assert.equal(made.length, 1);
  made[0]!.fail(2);
  assert.equal(made.length, 1); // it had opened: no stream for each file, which would be one held for each
  client.events({ path: "runs/c.pbr" }, () => {});
  assert.deepEqual(urls(), ["dir=runs", "dir=runs"]);
  stop();
  assert.equal(made[1]!.closed, false);
});

test("columns frames arrive in any pieces, and one cut short is an error", async () => {
  const columns: FrameColumn[] = [
    { id: "t", type: "f64", values: Float64Array.of(0, -0, Number.NaN, Number.POSITIVE_INFINITY, 1e-300) },
    { id: "x", type: "f64", values: Float64Array.of(1, 2, 3, 4, 5), missing: Uint8Array.of(0, 1, 0, 0, 1) },
  ];
  const one = writeFrame(columns);
  const two = new Uint8Array(one.length * 2);
  two.set(one);
  two.set(one, one.length);
  for (const size of [1, 3, 17, two.length]) {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (let at = 0; at < two.length; at += size) c.enqueue(two.slice(at, at + size));
        c.close();
      },
    });
    const frames = await all(readFrames(body));
    assert.equal(frames.length, 2, `pieces of ${size}`);
    const [t, x] = frames[1]!.columns;
    assert.ok(Object.is(t!.values[1], -0) && Number.isNaN(t!.values[2]) && t!.values[4] === 1e-300);
    assert.deepEqual([...x!.missing!], [0, 1, 0, 0, 1]);
    assert.equal(x!.values[1], 0, "a missing row's slot holds zeros");
  }
  await assert.rejects(all(readFrames(one.slice(0, -1))), /cut short/);
  await assert.rejects(all(readFrames(one.slice(0, 10))), /cut short/);
});
