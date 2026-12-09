// The canonical number spelling against conformance/numbers.csv: every `both` row written and read back by its bits,
// every `read` row read, every `refuse` row refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDouble, parseDouble, readDouble } from "../../src/pbr/numbers.ts";
import { fixtureText, fromBits, sameDouble } from "./fixtures.ts";

// numbers.csv is small and fixed: its rows split here without the library's own CSV reader.
function rows(text: string): string[][] {
  const out: string[][] = [];
  for (const line of text.split("\n").slice(1)) {
    if (!line) continue;
    const cells: string[] = [];
    let i = 0;
    while (i <= line.length) {
      if (line[i] === '"') {
        let cell = "";
        i++;
        while (i < line.length) {
          if (line[i] === '"' && line[i + 1] === '"') {
            cell += '"';
            i += 2;
          } else if (line[i] === '"') break;
          else cell += line[i++];
        }
        cells.push(cell);
        i += 2;
      } else {
        const end = line.indexOf(",", i);
        cells.push(line.slice(i, end < 0 ? line.length : end));
        i = end < 0 ? line.length + 1 : end + 1;
      }
    }
    out.push(cells);
  }
  return out;
}

const table = rows(fixtureText("numbers.csv"));

test("numbers.csv has every kind of row", () => {
  for (const use of ["both", "read", "refuse"])
    assert.ok(
      table.some((r) => r[3] === use),
      use,
    );
});

for (const [bits, , text, use, note] of table) {
  const name = `${use} ${JSON.stringify(text)}${note ? ` (${note})` : ""}`;
  test(name, () => {
    if (use === "both") {
      assert.equal(formatDouble(fromBits(bits)), text);
      assert.ok(sameDouble(parseDouble(text), bits), `${text} reads as ${bits}`);
    } else if (use === "read") {
      assert.ok(sameDouble(parseDouble(text), bits), `${text} reads as ${bits}`);
    } else {
      assert.equal(readDouble(text), undefined);
      assert.throws(() => parseDouble(text), { name: "PbrError", reason: "number" } as object);
    }
  });
}
