// Writing a container against the conformance fixtures (write/container-minimal, write/binary-part, write/rewrite):
// every part's bytes, the manifest's included, are the expected folder's; the zip opens in this library's reader and
// passes `unzip -t` (its own bytes are not compared: each deflate differs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readPbr } from "../../src/pbr/container.ts";
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { memoryStore, PbrWriter, rewritePbr } from "../../src/pbr/write.ts";
import { crc32, readZipDirectory, writeZip } from "../../src/pbr/zip.ts";
import { memoryBytes } from "../../src/pbr/bytes.ts";
import { diskFolder, FIXTURES, fromInput } from "./fixtures.ts";
import { sameAsExpected, unzipTest } from "./written.ts";

for (const name of ["container-minimal", "binary-part"]) {
  test(`write/${name}`, async () => {
    const dir = join(FIXTURES, "write", name);
    const input = JSON.parse(readFileSync(join(dir, "input.json"), "utf8"));
    const store = memoryStore();
    const w = new PbrWriter({ manifest: fromInput(input.manifest) as TomlTable, store });
    for (const p of input.parts)
      await w.add(
        p.path,
        { type: p.type, role: p.role, extra: p.extra && (fromInput(p.extra) as TomlTable) },
        p.text ?? Buffer.from(p.base64, "base64"),
      );
    await sameAsExpected(await w.finish(), join(dir, "folder"), store);
  });
}

test("write/rewrite: a title and a view, every unknown key, part and column as it went in", async () => {
  const dir = join(FIXTURES, "write/rewrite");
  const input = JSON.parse(readFileSync(join(dir, "input.json"), "utf8"));
  for (const from of [diskFolder(join(dir, "source")), new Blob([readFileSync(join(dir, "source.pbr"))])]) {
    const store = memoryStore();
    const w = await rewritePbr(
      await readPbr(from),
      {
        manifest: (m) => {
          m.title = input.title;
          const results = m.results as TomlTable;
          results.view = [...((results.view as TomlTable[]) ?? []), fromInput(input.add_view) as TomlTable];
        },
      },
      store,
    );
    await sameAsExpected(w, join(dir, "folder"), store);
  }
});

test("while it runs the manifest says writing and lists each part without its hash", async () => {
  const store = memoryStore();
  const w = new PbrWriter({
    manifest: { kind: "notes", kind_version: "1.0", created: new Date(0), origin: { app: "script" } },
    store,
  });
  const part = await w.part("a.txt", { type: "text/plain", role: "note" });
  await part.append("one\n");
  const during = new TextDecoder().decode(store.bytes("manifest.toml"));
  assert.match(during, /^state = "writing"$/m);
  assert.match(during, /\[\[part\]\]\npath = "a.txt"\ntype = "text\/plain"\nrole = "note"\n$/);
  const back = await readPbr({
    list: async () => [...store.files.keys()].map((path) => ({ path, size: store.bytes(path).length })),
    open: (path) => store.open(path),
  });
  assert.equal(back.state, "writing");
  await part.append("two");
  const done = await w.finish();
  assert.match(done.manifest, /^state = "complete"$/m);
  await assert.rejects(w.part("b.txt", { type: "text/plain", role: "note" }), { reason: "io" } as object);
});

test("a writer refuses a path the container forbids", async () => {
  const w = new PbrWriter({ manifest: { kind: "notes", kind_version: "1.0" } });
  for (const bad of ["../x", "a/aux.txt", "a\\b", "x.", "manifest.toml"])
    await assert.rejects(w.part(bad, { type: "text/plain", role: "x" }), { reason: "path" } as object, bad);
  await w.part("Notes.txt", { type: "text/plain", role: "x" });
  await assert.rejects(w.part("notes.txt", { type: "text/plain", role: "x" }), { reason: "path" } as object);
});

test("Zip64 records, forced on small entries, read back here and by unzip", async () => {
  const data = new TextEncoder().encode("t,x\n0,1\n");
  const manifest = new TextEncoder().encode(
    'format = "paperboat"\nkind = "notes"\nversion = "1.0"\nkind_version = "1.0"\nstate = "complete"\n',
  );
  const stream = writeZip(
    [
      { name: "manifest.toml", size: manifest.length, deflate: false, open: async () => new Blob([manifest]).stream() },
      { name: "a.csv", size: data.length, deflate: true, open: async () => new Blob([data]).stream() },
    ],
    { zip64: true },
  );
  const zip = new Uint8Array(await new Response(stream).arrayBuffer());
  const entries = await readZipDirectory(memoryBytes(zip));
  assert.deepEqual(
    entries.map((e) => [e.name, e.size]),
    [
      ["manifest.toml", manifest.length],
      ["a.csv", data.length],
    ],
  );
  assert.equal(entries[1].crc, crc32(data));
  assert.deepEqual(await (await readPbr(zip)).bytes("a.csv"), data);
  unzipTest(zip);
});
