// The canonical manifest (paperboat docs/pbr/container.md 2.7): every manifest in the conformance fixtures, read and
// written again, gives its own bytes back; and the writer's rules one by one.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { byUtf8, readManifest, tomlDouble, tomlString, writeManifest } from "../../src/pbr/manifest.ts";
import { FIXTURES, notRun } from "./fixtures.ts";

function manifests(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...manifests(p));
    else if (name === "manifest.toml") out.push(p);
  }
  return out;
}

const all = manifests(FIXTURES).filter((p) => !notRun(relative(FIXTURES, p)));

test("the fixtures hold manifests", () => assert.ok(all.length > 40, `${all.length}`));

// The one manifest that isn't TOML 1.0 is refused, so there is nothing to write again.
const TOML_1_1 = "read/container/toml-1-1/";

for (const path of all) {
  const name = relative(FIXTURES, path);
  const text = () => readFileSync(path, "utf8");
  if (name.startsWith(TOML_1_1))
    test(`refused: ${name}`, () => assert.throws(() => readManifest(text()), { reason: "not-container" }));
  else test(`read and written again: ${name}`, () => assert.equal(writeManifest(readManifest(text())), text()));
}

test("the container's keys come in the spec's order, whatever order they are given in", () => {
  const text = writeManifest({
    extensions: { app: { b: 1n } },
    part: [
      { role: "table", path: "tables/b.csv", type: "text/csv", sha256: "00", bytes: 2 },
      { path: "tables/a.csv", type: "text/csv", bytes: 1n, sha256: "11", role: "table" },
    ],
    results: { run: { status: "finished" } },
    other: { k: "v" },
    zzz: 1.5,
    created: new Date("2026-12-09T14:42:09Z"),
    origin: { app: "script", engine_version: "julia 1.11.2" },
    format: "paperboat",
    kind: "results",
    state: "complete",
    version: "1.0",
    kind_version: "1.0",
  });
  assert.equal(
    text,
    `format = "paperboat"
kind = "results"
version = "1.0"
kind_version = "1.0"
state = "complete"
created = 2026-12-09T14:42:09Z
zzz = 1.5

[origin]
app = "script"
engine_version = "julia 1.11.2"

[[part]]
path = "tables/a.csv"
type = "text/csv"
bytes = 1
sha256 = "11"
role = "table"

[[part]]
path = "tables/b.csv"
type = "text/csv"
bytes = 2
sha256 = "00"
role = "table"

[results.run]
status = "finished"

[other]
k = "v"

[extensions.app]
b = 1
`,
  );
});

test("a kind's layout orders its section, writes its doubles as doubles and its inline keys inline", () => {
  const layout = {
    keys: ["a", "run", "t"],
    sub: { run: { keys: ["start", "stop"], doubles: ["start", "stop"] } },
    inline: ["tol"],
  };
  const text = writeManifest(
    {
      format: "paperboat",
      kind: "k",
      k: { t: [{ z: 1n }], tol: { atol: 1e-9 }, run: { stop: 5n, start: 0 }, a: true },
    },
    layout,
  );
  assert.equal(
    text,
    `format = "paperboat"
kind = "k"

[k]
a = true
tol = { atol = 1e-9 }

[k.run]
start = 0.0
stop = 5.0

[[k.t]]
z = 1
`,
  );
});

test("strings, keys, doubles and dates are spelt one way", () => {
  assert.equal(tomlString('a "b" \\ c\nd\te\u0001\u007f'), '"a \\"b\\" \\\\ c\\nd\\te\\u0001\\u007F"');
  assert.deepEqual([0, -0, 5, 1e20, 1e-7, 1e21, 0.000001, NaN, Infinity, -Infinity].map(tomlDouble), [
    "0.0",
    "-0.0",
    "5.0",
    "100000000000000000000.0",
    "1e-7",
    "1e+21",
    "0.000001",
    "nan",
    "inf",
    "-inf",
  ]);
  const text = writeManifest({
    "motor.w": "rpm",
    d: new Date("2026-12-09T14:42:08.250Z"),
    e: [],
    f: {},
    g: [1n, "x"],
    h: [{}],
  });
  // an empty table keeps its header, so it reads back as a table
  assert.equal(text, `"motor.w" = "rpm"\nd = 2026-12-09T14:42:08.250Z\ne = []\ng = [1, "x"]\n\n[f]\n\n[[h]]\n`);
  assert.equal(JSON.stringify(readManifest(text).h), "[{}]");
});

test("paths sort by their UTF-8 bytes", () => {
  // U+FF21 (3 bytes in UTF-8) before U+10000 (4 bytes), though UTF-16 orders them the other way
  assert.deepEqual(["\u{10000}", "Ａ", "a", "B"].sort(byUtf8), ["B", "a", "Ａ", "\u{10000}"]);
});

test("a manifest that isn't TOML is refused", () => {
  assert.throws(() => readManifest("format = "), { name: "PbrError", reason: "manifest" } as object);
});
