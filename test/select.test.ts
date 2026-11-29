// Every dropdown the kit draws is the kit Select (a well, a chevron and the kit Menu): no native <select> in its
// components, which read as text fields in a well (paperboat-ui#94) and open the OS's own list.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const SRC = path.resolve(import.meta.dirname, "../src");
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);

test("the kit renders no native <select>: every dropdown is Select", () => {
  const native = files(SRC).filter((f) => /<select[\s>]/.test(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, "")));
  assert.deepEqual(native.map((f) => path.relative(SRC, f)), []);
});
