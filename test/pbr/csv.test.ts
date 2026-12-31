// The container's CSV dialect (paperboat docs/pbr/container.md 3.1, 3.4): the fixtures' tables read cell by cell,
// whatever the chunks they come in; cells quoted only when they must be; a row cut short dropped while writing.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CsvParser, csvCell, csvFileRows, csvLine, parseCsv } from "../../src/pbr/csv.ts";
import { Sha256, sha256Hex } from "../../src/pbr/sha256.ts";
import { fixtureText } from "./fixtures.ts";

const quoting = fixtureText("read/tables/quoting/folder/tables/main.csv");

test("a quoted cell holds a comma, a quote, a line break and its spaces", () => {
  assert.deepEqual(parseCsv(quoting), [
    ["t", "label", "m[1,1]", "m[1,2]"],
    ["0", "a,b", "1", "-1"],
    ["1", 'say "hi"', "2", "-2"],
    ["2", "two\nlines", "3", "-3"],
    ["3", " lead", "4", "-4"],
    ["4", "trail ", "5", "-5"],
    ["5", "plain", "6", "-6"],
  ]);
});

test("written again, each row is the same bytes", () => {
  assert.equal(parseCsv(quoting).map(csvLine).join(""), quoting);
});

test("the same rows whatever the chunks", () => {
  const want = parseCsv(quoting);
  for (let size = 1; size < 9; size++) {
    const p = new CsvParser();
    const got = [];
    for (let i = 0; i < quoting.length; i += size) got.push(...p.push(quoting.slice(i, i + size)));
    got.push(...p.end(true));
    assert.deepEqual(got, want, `chunks of ${size}`);
  }
});

test("missing, NaN and the empty string are three things", () => {
  assert.deepEqual(parseCsv(fixtureText("read/tables/missing/folder/tables/main.csv")), [
    ["t", "x", "note"],
    ["0", null, null],
    ["1", null, ""],
    ["2", "NaN", "a"],
    ["3", "1", null],
  ]);
  assert.equal(csvLine(["1", null, "", "a b", " a"]), '1,,"",a b," a"\n');
});

test("\\r\\n reads as \\n, split across chunks too", () => {
  const crlf = fixtureText("read/tables/crlf/folder/tables/main.csv");
  assert.ok(crlf.includes("\r\n"));
  const p = new CsvParser();
  const got = [...p.push(crlf.slice(0, 3)), ...p.push(crlf.slice(3, 4)), ...p.push(crlf.slice(4)), ...p.end(false)];
  assert.deepEqual(got, [
    ["t", "x"],
    ["0", "1"],
    ["0.5", "0.5"],
    ["1", "0.25"],
  ]);
  assert.deepEqual(parseCsv('"a\r\nb",c\r\n'), [["a\nb", "c"]]);
});

test("a last row without its newline: whole in a complete container, cut short while writing", () => {
  assert.deepEqual(parseCsv("t,x\n0,1\n1,0.", true), [
    ["t", "x"],
    ["0", "1"],
    ["1", "0."],
  ]);
  assert.deepEqual(parseCsv("t,x\n0,1\n1,0.", false), [
    ["t", "x"],
    ["0", "1"],
  ]);
  assert.deepEqual(parseCsv('t,x\n0,"a\n', false), [["t", "x"]]);
});

test("a stray quote is refused, naming the line", () => {
  assert.throws(() => parseCsv('t,x\n0,a"b\n'), { name: "PbrError", reason: "csv", message: /line 2/ } as object);
  assert.throws(() => parseCsv('t,x\n0,"a"b\n'), { reason: "csv" } as object);
  assert.throws(() => parseCsv('t,x\n0,"ab\n'), { reason: "csv" } as object);
});

test("a cell is quoted only when it must be", () => {
  assert.deepEqual(["", "a", "a,b", 'a"b', "a\nb", "a\rb", " a", "a ", "a b", "R[1,2]"].map(csvCell), [
    '""',
    "a",
    '"a,b"',
    '"a""b"',
    '"a\nb"',
    '"a\rb"',
    '" a"',
    '"a "',
    "a b",
    '"R[1,2]"',
  ]);
});

test("SHA-256 in chunks of any size is the platform's", () => {
  const data = new Uint8Array(1000);
  for (let i = 0; i < data.length; i++) data[i] = (i * 7 + 3) & 255;
  for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const want = createHash("sha256").update(data.subarray(0, n)).digest("hex");
    assert.equal(sha256Hex(data.subarray(0, n)), want, `${n} bytes`);
    const h = new Sha256();
    for (let i = 0; i < n; i += 13) h.update(data.subarray(i, Math.min(n, i + 13)));
    assert.equal(h.hex(), want, `${n} bytes in chunks`);
  }
});

const rows = (text: string) => [...csvFileRows(text)];
const cells = (text: string) => rows(text).map((r) => r.cells);

test("a file somebody has: the byte order mark, CRLF, quotes, a comma and a line break inside them", () => {
  assert.deepEqual(rows('\ufeff"time","R[1,1]","say ""hi""","two\r\nlines"\r\n0,1,a,b\r\n'), [
    { line: 1, cells: ["time", "R[1,1]", 'say "hi"', "two\nlines"] },
    { line: 3, cells: ["0", "1", "a", "b"] },
  ]);
});

test("a file's empty lines and rows of nothing are left out, and each row knows its line", () => {
  assert.deepEqual(rows("t,x\n\n0,1\n,\n   \n1,\n\n\n"), [
    { line: 1, cells: ["t", "x"] },
    { line: 3, cells: ["0", "1"] },
    { line: 6, cells: ["1", ""] },
  ]);
  assert.deepEqual(rows(""), []);
  assert.deepEqual(rows("\ufeff\r\n"), []);
});

test("a file's last line needs no newline, and the spaces round a cell go, quoted or not", () => {
  assert.deepEqual(cells(' t , "R[1,1]" ,\t"a, ""b"" " \n 0 ,1, "" '), [
    ["t", "R[1,1]", 'a, "b"'],
    ["0", "1", ""],
  ]);
  // what stands inside quotes is left as it is, but for the spaces at its ends
  assert.deepEqual(cells('"x, ""y"" ,z"\n'), [['x, "y" ,z']]);
});

test("a file's quote out of place is refused, naming the line", () => {
  for (const text of ['t,x\n0,6"\n', 't,x\n0,"a"b\n', 't,x\n0,"a" "b"\n', 't,x\n0,"a\n'])
    assert.throws(() => rows(text), { name: "PbrError", reason: "csv", message: /line [23]/ } as object, text);
});

test("a CSV Articula writes: each heading of a matrix's element is one cell", () => {
  // `articula simulate --csv` of a 2 by 2 matrix `R` that turns a vector `x` by an angle `phi`, byte for byte
  const read = [
    ...csvFileRows(readFileSync(new URL("../fixtures/import/articula-matrix.csv", import.meta.url), "utf8")),
  ];
  const [head, ...data] = read.map((r) => r.cells);
  assert.deepEqual(head, [
    "t (s)",
    "R[1,1]",
    "R[1,2]",
    "R[2,1]",
    "R[2,2]",
    "der(phi) (Hz)",
    "phi (rad)",
    "x[1] (m)",
    "x[2] (m)",
  ]);
  assert.equal(data.length, 22);
  for (const cells of data) assert.equal(cells.length, head!.length);
  assert.equal(read.at(-1)!.line, 23);
});

test("a file is read no further than it is asked for", () => {
  assert.deepEqual(csvFileRows('t,x\n0,a"b\n').next().value?.cells, ["t", "x"]);
});

test("the spaces round quotes are a file's only: the container's dialect refuses them", () => {
  assert.throws(() => parseCsv('t, "x"\n'), { reason: "csv" } as object);
  assert.throws(() => parseCsv('t,"x" \n'), { reason: "csv" } as object);
});
