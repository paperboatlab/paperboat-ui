// Zips that broke paperboat's C++ reader (paperboat#614, paperboat#618), the same bytes: a reader refuses each with a
// PbrError, never another error, a hang, or a read past what it holds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readPbr } from "../../src/pbr/container.ts";
import { PbrError } from "../../src/pbr/error.ts";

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
