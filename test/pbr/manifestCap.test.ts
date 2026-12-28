// A manifest is at most 16 MiB (container.md 1.5): about 100,000 variables with their units and descriptions, more with
// less said of each. One byte more is refused; a results file of 150,000 variables opens and its table reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readPbr } from "../../src/pbr/container.ts";
import { MANIFEST_MAX } from "../../src/pbr/manifest.ts";
import { writeZip } from "../../src/pbr/zip.ts";
import { readResults } from "../../src/results/resultsRead.ts";

const utf8 = new TextEncoder();
const HEAD = `format = "paperboat"
version = "1.0"
kind_version = "1.0"
state = "complete"
created = 2026-12-14T09:12:03Z
`;

async function zipped(files: Record<string, string>): Promise<Uint8Array> {
  const entries = Object.entries(files).map(([name, text]) => {
    const bytes = utf8.encode(text);
    return { name, size: bytes.length, deflate: false, open: async () => new Blob([bytes]).stream() };
  });
  return new Uint8Array(await new Response(writeZip(entries)).arrayBuffer());
}

/** A manifest of `size` bytes, most of them one comment. */
const padded = (size: number) => {
  const head = `${HEAD}kind = "other"\n#`;
  return `${head}${"x".repeat(size - head.length - 1)}\n`;
};

test("a manifest of 16 MiB is read, one byte more is refused: the zip form and the folder form", async () => {
  assert.equal(MANIFEST_MAX, 16 * 1024 * 1024);
  const folder = (text: string) => ({
    list: async () => [{ path: "manifest.toml", size: text.length }],
    open: async () => new Blob([text]).stream(),
  });
  for (const form of [
    async (text: string) => zipped({ "manifest.toml": text }),
    async (text: string) => folder(text),
  ]) {
    assert.equal((await readPbr(await form(padded(MANIFEST_MAX)))).kind, "other");
    await assert.rejects(readPbr(await form(padded(MANIFEST_MAX + 1))), {
      reason: "manifest",
      message: "manifest.toml is larger than 16 MiB",
    });
  }
});

test("a results file of 150,000 variables opens, and its table reads each under its name", async () => {
  const ids = Array.from({ length: 150_000 }, (_, i) => `x${i}`);
  const signals = ids.map((id) => `\n[[results.signal]]\nid = "${id}"\ntable = "main"\n`).join("");
  const results = await readResults(
    await zipped({
      "manifest.toml": `${HEAD}kind = "results"\n\n[[results.table]]\nid = "main"\n${signals}`,
      "tables/main.csv": `t,${ids.join(",")}\n0,${ids.map((_, i) => i).join(",")}\n`,
    }),
  );
  assert.equal(results.signals.length, ids.length);
  const columns = await results.readTable("main");
  assert.deepEqual(
    [columns.x0!.values[0], columns.x149999!.values[0], Object.keys(columns).length],
    [0, 149_999, ids.length + 1],
  );
});
