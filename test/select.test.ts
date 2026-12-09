// Every dropdown the kit draws is the kit Select (a well, a chevron and the kit Menu): no native <select> in its
// components, which read as text fields in a well (paperboat-ui#94) and open the OS's own list.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const SRC = path.resolve(import.meta.dirname, "../src");
const files = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [],
    );

test("the kit renders no native <select>: every dropdown is Select", () => {
  const native = files(SRC).filter((f) => /<select[\s>]/.test(fs.readFileSync(f, "utf8").replace(/\/\/.*$/gm, "")));
  assert.deepEqual(
    native.map((f) => path.relative(SRC, f)),
    [],
  );
});

test("letters typed pick by name, as a native select's: the next match, a repeated letter cycles", async () => {
  const { typeAhead } = await import("../src/typeAhead.ts");
  const o = ["Standard", "Vim", "Helix", "Vertical"].map((l) => ({ value: l, label: l }));
  assert.equal(typeAhead(o, "v", 0), 1);
  assert.equal(typeAhead(o, "v", 1), 3, "the next V after the one chosen");
  assert.equal(typeAhead(o, "vv", 3), 1, "a repeated letter goes round");
  assert.equal(typeAhead(o, "ve", 0), 3);
  assert.equal(typeAhead(o, "x", 0), -1);
  assert.equal(
    typeAhead(
      [
        { value: 1, label: "Vim", disabled: true },
        { value: 2, label: "Vi" },
      ],
      "v",
      1,
    ),
    1,
    "never a disabled one",
  );
});
