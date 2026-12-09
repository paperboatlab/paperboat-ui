// A 300 MB results file read in Chromium by HTTP Range (paperboat-ui#305): a generated table, stored in the zip, read
// row by row through `readResults(url)`; every row comes through, its hash checks, and the heap the page holds (sampled
// after a full collection) stays under a bound far below the file's size, so the file was never held whole. Skipped
// where no Chromium is installed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { test } from "node:test";
import { writeManifest } from "../../src/pbr/manifest.ts";
import { writeZip } from "../../src/pbr/zip.ts";
import { RESULTS_LAYOUT } from "../../src/results/resultsLayout.ts";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

const SIZE = 300 * 1024 * 1024;
// the heap in use while it reads (after a full collection), sampled every 1 Mi rows: about 20 MiB in Chromium 158
const BOUND = 64 * 1024 * 1024;

/** The table's text, made again on each call in chunks: `t,x` then rows of a step count and a value, to `SIZE`. */
function table(): { rows: number; open: () => ReadableStream<Uint8Array> } {
  // fixed-width rows, so the row count for SIZE is known before the text is made
  const row = (i: number) => `${(1e9 + i) / 1000},${i % 1000}.25\n`; // 1000000.001,7.25: 20 bytes until i reaches 9e9
  const head = "t,x\n";
  const width = row(0).length;
  const rows = Math.floor((SIZE - head.length) / width);
  const enc = new TextEncoder();
  const open = () => {
    let i = 0;
    return new ReadableStream<Uint8Array>({
      pull(c) {
        if (i >= rows) return c.close();
        let s = i === 0 ? head : "";
        const end = Math.min(rows, i + 8192);
        for (; i < end; i++) s += row(i);
        c.enqueue(enc.encode(s));
      },
    });
  };
  return { rows, open };
}

async function makeFile(path: string): Promise<{ rows: number; sum: number; last: number }> {
  const { rows, open } = table();
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const c of open()) {
    hash.update(c);
    bytes += c.length;
  }
  const manifest = writeManifest(
    {
      format: "paperboat",
      kind: "results",
      version: "1.0",
      kind_version: "1.0",
      state: "complete",
      created: new Date("2026-12-09T14:42:09Z"),
      origin: { app: "script" },
      part: [
        { path: "tables/main.csv", type: "text/csv", bytes: BigInt(bytes), sha256: hash.digest("hex"), role: "table" },
      ],
      results: {
        table: [{ id: "main", part: "tables/main.csv", kind: "variable", rows: BigInt(rows) }],
        signal: [{ id: "x", table: "main" }],
      },
    },
    RESULTS_LAYOUT,
  );
  const m = new TextEncoder().encode(manifest);
  const zip = writeZip([
    { name: "manifest.toml", size: m.length, deflate: false, open: async () => new Blob([m]).stream() },
    { name: "tables/main.csv", size: bytes, deflate: false, open: async () => open() },
  ]);
  await zip.pipeTo(Writable.toWeb(createWriteStream(path)));
  let sum = 0;
  for (let i = 0; i < rows; i++) sum += (i % 1000) + 0.25;
  return { rows, sum, last: (1e9 + rows - 1) / 1000 };
}

test("a 300 MB results file read by Range, row by row, its heap under a bound", {
  skip: NO_CHROMIUM,
  timeout: 170_000,
}, async () => {
  const page = await openChromium("pbr-range", { args: ["--enable-precise-memory-info", "--js-flags=--expose-gc"] });
  const server = createServer((req, res) => {
    const file = join(page.dir, (req.url ?? "/").split("?")[0]);
    let size: number;
    try {
      size = statSync(file).size;
    } catch {
      res.writeHead(404);
      return res.end();
    }
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
    if (!range) {
      res.writeHead(200, { "Content-Length": size });
      return Readable.from(createReadStream(file)).pipe(res);
    }
    const start = Number(range[1]);
    const end = Math.min(Number(range[2]), size - 1);
    res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    createReadStream(file, { start, end }).pipe(res);
  });
  try {
    await page.bundle("test/pbr/bigRange.page.tsx");
    const want = await makeFile(join(page.dir, "big.pbr"));
    assert.ok(statSync(join(page.dir, "big.pbr")).size > SIZE);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    await page.navigate(`${base}/page.html`);
    const got = await page.ev<{
      rows: number;
      sum: number;
      last: number;
      peak: number;
      samples: number[];
      hash: string;
    }>(`window.readBig(${JSON.stringify(`${base}/big.pbr`)})`);
    assert.equal(got.rows, want.rows);
    assert.equal(got.sum, want.sum);
    assert.equal(got.last, want.last);
    assert.equal(got.hash, "ok");
    assert.ok(got.peak > 0, "the page's heap was sampled");
    assert.ok(got.samples.length > 10, "sampled all along the read");
    assert.ok(
      got.peak < BOUND,
      `the heap's peak, ${(got.peak / 2 ** 20).toFixed(1)} MiB, is under ${BOUND / 2 ** 20} MiB`,
    );
  } finally {
    server.close();
    await page.close();
  }
});
