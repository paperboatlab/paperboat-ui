// Zips that broke paperboat's C++ reader (paperboat#614, paperboat#618), the same bytes: a reader refuses each with a
// PbrError, never another error, a hang, or a read past what it holds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readPbr } from "../../src/pbr/container.ts";
import { PbrError } from "../../src/pbr/error.ts";
import { writeZip } from "../../src/pbr/zip.ts";

const regressions = join(import.meta.dirname, "..", "fixtures", "pbr-regressions");
const refused = async (file: string, message: RegExp) => {
  await assert.rejects(readPbr(new Uint8Array(readFileSync(join(regressions, file)))), (e: unknown) => {
    assert.ok(e instanceof PbrError, `${file}: ${String(e)}`);
    assert.equal(e.reason, "zip");
    assert.match(e.message, message);
    return true;
  });
};

test("a Zip64 central directory whose size wraps past 2^64 is refused (paperboat#614)", async () => {
  await refused("zip-directory-size-wraps.pbr", /its directory is past its end/);
});

test("a Zip64 extra field that runs past its entry's extra field is refused, never read past (paperboat#618)", async () => {
  await refused("zip-extra-field-past-end.pbr", /a damaged central directory/);
});

/** A container whose zip says that `name` has `size` bytes, whatever it holds. */
async function saying(name: string, size: number, deflate: boolean): Promise<Uint8Array> {
  const parts: Record<string, string> = {
    "manifest.toml":
      'format = "paperboat"\nkind = "other"\nversion = "1.0"\nkind_version = "1.0"\nstate = "complete"\ncreated = 2026-12-14T09:12:03Z\n',
    "notes.txt": "0".repeat(300_000),
  };
  const entries = Object.entries(parts).map(([at, text]) => {
    const bytes = new TextEncoder().encode(text);
    return { name: at, size: bytes.length, deflate, open: async () => new Blob([bytes]).stream() };
  });
  const zip = new Uint8Array(await new Response(writeZip(entries)).arrayBuffer());
  const view = new DataView(zip.buffer);
  for (let p = 0; p + 46 < zip.length; p++) {
    if (view.getUint32(p, true) !== 0x02014b50) continue;
    const at = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + view.getUint16(p + 28, true)));
    if (at === name) view.setUint32(p + 24, size, true);
  }
  return zip;
}
const wrongSize = (message: RegExp) => (e: unknown) => {
  assert.ok(e instanceof PbrError, String(e));
  assert.equal(e.reason, "zip");
  assert.match(e.message, message);
  return true;
};

for (const deflate of [true, false])
  test(`an entry ${deflate ? "deflated" : "stored"} is read to the size the zip says, never past it`, async () => {
    const whole = await readPbr(await saying("notes.txt", 300_000, deflate));
    assert.equal((await whole.bytes("notes.txt")).length, 300_000);
    const long = await readPbr(await saying("notes.txt", 1000, deflate));
    let got = 0;
    await assert.rejects(
      async () => {
        for await (const chunk of await long.open("notes.txt")) got += chunk.length;
      },
      wrongSize(/notes\.txt is longer than the zip says/),
    );
    assert.ok(got <= 1000, `${got} bytes came`);
    const short = await readPbr(await saying("notes.txt", 300_001, deflate));
    await assert.rejects(short.bytes("notes.txt"), wrongSize(/notes\.txt is shorter than the zip says/));
    await assert.rejects(readPbr(await saying("manifest.toml", 10, deflate)), wrongSize(/manifest\.toml is longer/));
  });
