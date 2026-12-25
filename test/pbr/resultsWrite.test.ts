// Writing results against the conformance fixtures (write/minimal … write/series): given input.json, the writer
// writes the expected folder byte for byte, the canonical manifest included; the zip reads back and passes unzip -t.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { memoryStore } from "../../src/pbr/write.ts";
import { Followed } from "../../src/pbr/secrets.ts";
import { readResults } from "../../src/results/resultsRead.ts";
import { signalColumns, textTypeOf } from "../../src/results/resultsLayout.ts";
import { ResultsWriter } from "../../src/results/resultsWrite.ts";
import { FIXTURES, fromBits, fromInput } from "./fixtures.ts";
import { sameAsExpected } from "./written.ts";

const CASES = [
  "minimal",
  "two-rates",
  "changes",
  "events",
  "numbers",
  "types",
  "blanks",
  "made-of",
  "series",
  "secrets",
  "secrets-again",
  "times",
];
const nullable = (v: unknown) => (v === null ? null : fromBits(v as string));

for (const name of CASES) {
  test(`write/${name}`, async () => {
    const dir = join(FIXTURES, "write", name);
    const input = JSON.parse(readFileSync(join(dir, "input.json"), "utf8"));
    const manifest = fromInput(input.manifest) as TomlTable;
    const store = memoryStore();
    const w = new ResultsWriter({ manifest, store });
    for (const s of input.sources ?? []) await w.source(s.path, s.text, s.copied);
    const types = new Map<string, string>([["t", "f64"]]);
    for (const s of input.manifest.results.signal)
      for (const c of signalColumns(s.id, s.shape)) types.set(c, s.type ?? "f64");
    for (const [id, columns] of Object.entries(input.tables as Record<string, Record<string, unknown[]>>)) {
      const ids = Object.keys(columns);
      const table = await w.table(id, ids);
      const n = columns.t.length;
      for (let i = 0; i < n; i++)
        await table.row(
          ids.map((c) => {
            const v = columns[c][i];
            if (v === null) return null;
            const type = types.get(c);
            return type === "f64"
              ? fromBits(v as string)
              : type === "i64"
                ? BigInt(v as string)
                : (v as string | boolean);
          }),
        );
    }
    for (const e of input.events ?? []) await w.event({ ...e, t: fromBits(e.t) });
    for (const p of input.parameters ?? []) await w.parameter(p);
    for (const l of input.log ?? []) await w.log({ ...l, t: nullable(l.t) });
    const written = await w.finish();
    await sameAsExpected(written, join(dir, "folder"), store);
    const back = await readResults(await new Response(written.zip()).blob());
    assert.equal(back.opens, "kind");
    assert.deepEqual(back.unknown, []);
  });
}

test("the log keeps its first 10 000 lines and its last 1 000, and says how many it left out", async () => {
  const store = memoryStore();
  const w = new ResultsWriter({
    manifest: {
      created: new Date(0),
      origin: { app: "script" },
      results: { table: [{ id: "main", kind: "variable" }], signal: [{ id: "x", table: "main" }] },
    },
    store,
  });
  for (let i = 0; i < 12_000; i++)
    await w.log({ wall: new Date(i * 1000), t: i, level: "info", source: "run", text: `line ${i}` });
  await (await w.table("main", ["t", "x"])).row([0, 1]);
  const r = await readResults(await new Response((await w.finish()).zip()).blob());
  await assert.rejects(w.finish(), { reason: "io" } as object);
  const log = await r.log();
  assert.equal(log.length, 11_001);
  assert.equal(log[9_999].text, "line 9999");
  assert.deepEqual(log[10_000], {
    wall: new Date(10_000_000).toISOString().replace(".000Z", "Z"),
    t: null,
    level: "info",
    source: "log",
    text: "1000 lines left out",
  });
  assert.equal(log[10_001].text, "line 11000");
  assert.equal(log[11_000].text, "line 11999");
});

test("a source past the copy limit, or binary, is listed by its hash only", async () => {
  const w = new ResultsWriter({ manifest: { results: {} }, copyLimit: 10 });
  await w.source("flows/a.psf", "0123456789");
  await w.source("flows/b.psf", "more");
  await w.source("stations/s.wasm", new Uint8Array([0, 97, 115, 109]));
  const done = await w.finish();
  assert.deepEqual(
    done.parts.map((p) => p.path),
    ["sources/flows/a.psf"],
  );
  assert.match(done.manifest, /path = "flows\/b.psf"\nsha256 = "sha256:[0-9a-f]{64}"\nbytes = 4\n/);
  assert.match(done.manifest, /path = "stations\/s.wasm"\nsha256 = "sha256:[0-9a-f]{64}"\nbytes = 4\n/);
});

test("a password stands in no part, also while the file is written, and a private key over several log lines neither", async () => {
  const store = memoryStore();
  const secret = `abc${4711}xyz`; // composed, so that no file of the repository holds one
  const w = new ResultsWriter({
    manifest: {
      created: new Date(0),
      title: `Run with password=${secret}`,
      results: { table: [{ id: "main", kind: "changes" }], signal: [{ id: "said", table: "main", type: "text" }] },
    },
    store,
  });
  await w.source("boards/a.jl", `login("me"; password = "${secret}")\n`);
  const table = await w.table("main", ["t", "said"]);
  await table.row([0, `password=${secret}`]);
  const key = ["-----BEGIN PRIVATE", "KEY-----"].join(" ");
  const lines = ["before", key, "MIIEvQIBADANBgkqhkiG", "-----END PRIVATE KEY----- after"];
  for (const text of lines) await w.log({ wall: new Date(1000), level: "info", source: "run", text });
  await w.flush();
  const everywhere = () =>
    [...store.files.keys()].map((path) => new TextDecoder().decode(store.bytes(path))).join("\n");
  assert.equal(everywhere().includes(secret), false);
  const back = await readResults(await new Response((await w.finish()).zip()).blob());
  assert.equal(everywhere().includes(secret), false);
  assert.deepEqual(
    (await back.log()).map((l) => l.text),
    [
      "before",
      "[removed]",
      "[removed]",
      "[removed] after",
      "boards/a.jl not copied: it holds what looks like a secret",
      "3 secrets removed",
    ],
  );
  assert.deepEqual([...store.files.keys()].sort(), ["log.csv", "manifest.toml", "tables/main.csv"]);
});

test("a value removed for its name is followed, from 8 characters with a letter and a digit", async () => {
  const key = ["k3y-", "7f2a9c1e4b"].join(""); // made of pieces, so that no scanner takes this file for a leak
  const store = memoryStore();
  const w = new ResultsWriter({
    manifest: {
      created: new Date(0),
      results: {
        table: [{ id: "main", kind: "changes" }],
        signal: ["state", "api_token"].map((id) => ({ id, table: "main", type: "text" })),
      },
    },
    store,
  });
  // a cell looked at before the value was known is looked at again, though it is the same
  const table = await w.table("main", ["t", "state", "api_token"]);
  for (const [t, token] of ["letters-only", key, key].entries()) await table.row([t, `x ${key}`, token]);
  await w.finish();
  assert.deepEqual(new TextDecoder().decode(store.bytes("tables/main.csv")).split("\n"), [
    "t,state,api_token",
    `0,x ${key},[removed]`,
    `1,x ${key},[removed]`,
    "2,x [removed],[removed]",
    "",
  ]);

  const followed = new Followed();
  const short = ["letters-only", "12345678", "a1b2c3"];
  const many = Array.from({ length: 40 }, (_, i) => `tok-${String(i).padStart(4, "0")}-abc`);
  for (const value of [...many, "abc12345", "abc12345xyz", ...short]) followed.note(value);
  assert.equal(followed.count, 42);
  const went = followed.take("x abc12345xyz abc12345 tok-0031-abc letters-only 12345678 a1b2c3");
  assert.deepEqual([went.text, went.n], ["x [removed] [removed] [removed] letters-only 12345678 a1b2c3", 3]); // longest first
});

test("a copy's media type is by its extension, as container.md 4.1 says", () => {
  assert.deepEqual(
    ["a.csv", "b.TOML", "c.json", "d.ndjson", "e.svg", "f.md", "g.psf", "main.cpp", "Makefile", "dir.x/file"].map(
      textTypeOf,
    ),
    [
      "text/csv",
      "application/toml",
      "application/json",
      "application/x-ndjson",
      "image/svg+xml",
      "text/plain",
      "text/plain",
      "text/plain",
      "text/plain",
      "text/plain",
    ],
  );
});
