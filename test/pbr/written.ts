// Shared by the pbr writing tests: a container written is the expected folder byte for byte, and its zip opens in this
// library's reader and passes `unzip -t` (the zip's own bytes are not compared: each deflate differs).
import "../ownFolders.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memoryBytes } from "../../src/pbr/bytes.ts";
import { readPbr } from "../../src/pbr/container.ts";
import type { memoryStore, PbrWritten } from "../../src/pbr/write.ts";
import { readZipDirectory } from "../../src/pbr/zip.ts";
import { filesOf } from "./fixtures.ts";

const HAS_UNZIP = spawnSync("unzip", ["-v"]).status === 0;

/** `unzip -t` passes the zip, where unzip is installed (CI's runner has it). */
export function unzipTest(zip: Uint8Array) {
  if (!HAS_UNZIP) return;
  const dir = mkdtempSync(join(tmpdir(), "pbr-zip-"));
  try {
    writeFileSync(join(dir, "file.pbr"), zip);
    const r = spawnSync("unzip", ["-t", join(dir, "file.pbr")], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

/** The written folder is the expected one, byte for byte; its zip reads back to the same parts and passes unzip -t. */
export async function sameAsExpected(w: PbrWritten, expected: string, store: ReturnType<typeof memoryStore>) {
  const want = filesOf(expected);
  assert.deepEqual([...store.files.keys()].sort(), [...want.keys()].sort());
  for (const [path, bytes] of want)
    assert.equal(Buffer.from(store.bytes(path)).toString("latin1"), Buffer.from(bytes).toString("latin1"), path);
  const zip = new Uint8Array(await new Response(w.zip()).arrayBuffer());
  const back = await readPbr(zip);
  assert.equal(back.manifestText, w.manifest);
  for (const [path, bytes] of want) {
    if (path === "manifest.toml") continue;
    assert.deepEqual(await back.bytes(path), new Uint8Array(bytes), path);
    assert.equal(await back.check(path), "ok", path);
  }
  const names = (await readZipDirectory(memoryBytes(zip))).map((e) => e.name);
  assert.equal(names[0], "manifest.toml");
  unzipTest(zip);
}
