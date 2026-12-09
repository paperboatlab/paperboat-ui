// A .pbr's kind and origin app, read from its first entry (paperboat docs/pbr/container.md 6.1): what Files' icon
// (fileIconFor) and the app it opens in (resultsOwner) come from. Each fixture in both forms; null for a file that isn't
// a container this reader opens.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pbrHead } from "../../src/pbr/container.ts";
import { diskFolder, FIXTURES } from "./fixtures.ts";

const forms = (c: string) => {
  const dir = join(FIXTURES, "read", c);
  return [diskFolder(join(dir, "folder")), new Blob([readFileSync(join(dir, "file.pbr"))])];
};

test("results: its kind and the app that wrote it, from the zip and from the folder", async () => {
  for (const f of forms("results/minimal")) assert.deepEqual(await pbrHead(f), { kind: "results", app: "simplicial" });
});

test("a kind this library doesn't know still names itself and its app", async () => {
  for (const f of forms("container/unknown-kind"))
    assert.deepEqual(await pbrHead(f), { kind: "sketch", app: "script" });
});

test("not a container, or one a newer Paperboat made: null", async () => {
  assert.equal(await pbrHead(new Blob([readFileSync(join(FIXTURES, "read/container/not-first/file.pbr"))])), null);
  assert.equal(await pbrHead(new Blob([readFileSync(join(FIXTURES, "read/container/newer-major/file.pbr"))])), null);
  assert.equal(await pbrHead(new Blob(["a,b\n1,2\n"])), null);
});
