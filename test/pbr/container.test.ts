// Reading a container against the conformance fixtures (read/container, read/tables): each case in each of its forms,
// the folder on disk and the zip as a Blob, opens or is refused as expected.json says; its manifest's values, its parts'
// listing and hashes, its unknown keys and its state agree. The tables are the results kind's (results tests).
import "../ownFolders.ts";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { type Pbr, readPbr, sourceState } from "../../src/pbr/container.ts";
import { PbrError } from "../../src/pbr/error.ts";
import { asExpected, casesOf, diskFolder, FIXTURES } from "./fixtures.ts";

type Expected = {
  forms: ("folder" | "zip")[];
  opens: "kind" | "container" | false;
  refusal?: string;
  needs?: string;
  state?: string;
  manifest?: unknown;
  parts?: Record<string, { listed: boolean; hash: string }>;
  unknown?: string[];
  stopped?: boolean;
};

const open = (dir: string, form: "folder" | "zip") =>
  readPbr(form === "folder" ? diskFolder(join(dir, "folder")) : new Blob([readFileSync(join(dir, "file.pbr"))]), {
    kinds: { results: "1.0" },
  });

async function agrees(pbr: Pbr, want: Expected) {
  assert.equal(pbr.opens, want.opens);
  assert.equal(pbr.state, want.state);
  assert.equal(pbr.state === "writing", !!want.stopped);
  assert.deepEqual(asExpected(pbr.manifest), want.manifest);
  const parts: Record<string, { listed: boolean; hash: string }> = {};
  for (const p of pbr.parts) parts[p.path] = { listed: p.listed, hash: await pbr.check(p.path) };
  assert.deepEqual(parts, want.parts);
  // the container's own unknown keys; a part's role, a table, a signal and a column are the kind's to count
  const mine = (want.unknown ?? []).filter((u) => u.startsWith("key ") && !u.startsWith(`key ${pbr.kind}`));
  assert.deepEqual(pbr.unknown, mine);
}

for (const group of ["read/container", "read/tables"]) {
  for (const name of casesOf(group)) {
    const dir = join(FIXTURES, group, name);
    const want = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as Expected;
    for (const form of want.forms) {
      test(`${group}/${name}, the ${form} form`, async () => {
        if (want.opens === false) {
          await assert.rejects(open(dir, form), (e: unknown) => {
            assert.ok(e instanceof PbrError, String(e));
            assert.equal(e.reason, want.refusal, e.message);
            assert.equal(e.needs, want.needs);
            return true;
          });
        } else await agrees(await open(dir, form), want);
      });
    }
    if (!want.forms.includes("zip"))
      test(`${group}/${name} has no zip`, () => assert.ok(!existsSync(join(dir, "file.pbr"))));
  }
}

test("a zip read from a URL by Range; a server that ignores Range is refused", async () => {
  const data = readFileSync(join(FIXTURES, "read/results/made-of/file.pbr"));
  const asked: string[] = [];
  const server = createServer((req, res) => {
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? "");
    if (req.url === "/plain" || !range) {
      res.writeHead(200, { "Content-Length": data.length });
      return res.end(data);
    }
    asked.push(req.headers.range ?? "");
    const [start, end] = [Number(range[1]), Math.min(Number(range[2]), data.length - 1)];
    res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${data.length}`, "Content-Length": end - start + 1 });
    res.end(data.subarray(start, end + 1));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  try {
    const pbr = await readPbr(`http://127.0.0.1:${port}/file.pbr`, { kinds: { results: "1.0" } });
    assert.equal(pbr.form, "zip");
    assert.equal(pbr.opens, "kind");
    assert.match(await pbr.text("sources/flows/motor-control.psf"), /\S/);
    assert.equal(await pbr.check("sources/flows/motor-control.psf"), "ok");
    assert.ok(asked.length >= 3, "each read is a Range request"); // a big file's: the browser test
    await assert.rejects(readPbr(`http://127.0.0.1:${port}/plain`), { name: "PbrError", reason: "io" } as object);
  } finally {
    server.close();
  }
});

test("the stale rule: the primary source's hash against the file now", async () => {
  const dir = join(FIXTURES, "read/results/made-of");
  const pbr = await readPbr(diskFolder(join(dir, "folder")), { kinds: { results: "1.0" } });
  const flow = pbr.primarySource(["flow", "model", "script", "cell"]);
  assert.equal(flow?.path, "flows/motor-control.psf");
  const now = readFileSync(join(dir, "folder/sources/flows/motor-control.psf"));
  assert.equal(sourceState(flow ?? {}, now), "current");
  assert.equal(sourceState(flow ?? {}, new TextEncoder().encode("changed")), "stale");
  assert.equal(sourceState(flow ?? {}, undefined), "missing");
});

test("a writing container's text parts end at their last whole line", async () => {
  const pbr = await readPbr(diskFolder(join(FIXTURES, "read/container/writing/folder")));
  const raw = readFileSync(join(FIXTURES, "read/container/writing/folder/tables/main.csv"), "utf8");
  assert.ok(!raw.endsWith("\n"));
  assert.equal(await pbr.text("tables/main.csv"), raw.slice(0, raw.lastIndexOf("\n") + 1));
  assert.equal(pbr.opens, "container");
});

test("the folder of a run with its writer's mark: the mark is no part (container.md 1.6)", async () => {
  const folder = diskFolder(join(FIXTURES, "read/results/crashed/folder"));
  const marked = {
    list: async () => [...(await folder.list()), { path: ".writer", size: 16 }],
    open: folder.open,
  };
  const pbr = await readPbr(marked, { kinds: { results: "1.0" } });
  assert.deepEqual(
    pbr.parts.map((p) => p.path),
    ["tables/main.csv"],
  );
  await assert.rejects(pbr.bytes(".writer"), (e) => e instanceof PbrError && e.reason === "missing");
});
