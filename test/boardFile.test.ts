import assert from "node:assert/strict";
import { test } from "node:test";
import { BoardInvalid, boardFile, isBoardFile, type KeptBoard, parseToml, TomlError } from "../src/board/boardFile.js";
import { type FigureCard, figureFiles, type RunCard, runFiles } from "./boardApps.ts";

// A Board as the file it is kept in (moved from Julix, paperboat-ui#378): the TOML the files are in, a Board written and
// read back the same to the byte, what is not a Board said with its card and field, the names files get; for two apps
// whose cards hold other things.

const { parseBoard, writeBoard } = figureFiles;
type Board = KeptBoard<FigureCard>;

/** A Board's file as a person may write it. */
const DESIGN = `name = "Compare damping"
columns = 6

[[card]]
id = "c1"
kind = "figure"          # figure, plot (one plot of a figure, after a split) or variable
script = "pendulum.jl"   # a figure or plot follows figure n of this script's latest run
figure = 1
plot = 2                 # plot cards only: which plot of the figure
size = "L"
at = [0, 0]              # absent: the automatic order

[[card]]
id = "c2"
kind = "variable"
name = "θ"
show = "plot"            # number, table or plot
pinned = "2026-12-14T14:02:11Z"   # the run it keeps; absent: live
`;

const FULL: Board = {
  name: 'Compare "damping" — été\ttab\n\\ end 𝛉 \u0001',
  columns: 4,
  cards: [
    { id: "c1", kind: "figure", script: "sub dir/pendulum 1.jl", figure: 2, size: "XL", at: [0, 3] },
    { id: "c2", kind: "plot", script: "pendulum.jl", figure: 1, plot: 2, size: "S" },
    { id: "c3", kind: "variable", name: "θ", show: "table", size: "M", pinned: "2026-12-14T14:02:11Z" },
    { id: "ça va", kind: "variable", name: "ω'", size: "L", at: [2, 0] },
    { id: "c5", kind: "figure", script: "a.jl", figure: 1, size: "L", at: [0, 6], span: [3, 2] },
  ],
};

test("a file made by hand reads as the Board it holds", () => {
  const b = parseBoard(DESIGN);
  assert.deepEqual(b, {
    name: "Compare damping",
    columns: 6,
    cards: [
      { id: "c1", kind: "figure", script: "pendulum.jl", figure: 1, size: "L", at: [0, 0] }, // `plot` is a plot card's
      { id: "c2", kind: "variable", name: "θ", show: "plot", size: "M", pinned: "2026-12-14T14:02:11Z" },
    ],
  });
});

test("a Board written and read back is the Board: every field, quotes, accents, control characters, no Board's cards", () => {
  const text = writeBoard(FULL);
  assert.match(
    text,
    /^name = "Compare \\"damping\\" — été\\ttab\\n\\\\ end 𝛉 \\u0001"\ncolumns = 4\n\n\[\[card\]\]\nid = "c1"/,
  );
  assert.deepEqual(parseBoard(text), { ...FULL, name: FULL.name.trim() });
  const empty: Board = { name: "Empty", columns: 6, cards: [] };
  assert.equal(writeBoard(empty), 'name = "Empty"\ncolumns = 6\n');
  assert.deepEqual(parseBoard(writeBoard(empty)), empty);
  // written twice, the same: a file in git doesn't change for nothing
  assert.equal(writeBoard(parseBoard(text)), writeBoard(parseBoard(writeBoard(FULL))));
});

test("a Console figure's card keeps its run in the file; a run that isn't an id is refused", () => {
  const b: Board = {
    name: "B",
    columns: 6,
    cards: [{ id: "c1", kind: "figure", script: "console", figure: 1, run: "r-3_a", size: "L" }],
  };
  const text = writeBoard(b);
  assert.match(text, /script = "console"\nfigure = 1\nrun = "r-3_a"\n/);
  assert.deepEqual(parseBoard(text), b);
  assert.throws(() => parseBoard(text.replace("r-3_a", "../x")), /run must be a run's id/);
});

test("a lone surrogate (which TOML can't hold) is written as the replacement character", () => {
  const b: Board = { name: "a\ud800b", columns: 6, cards: [] };
  assert.equal(parseBoard(writeBoard(b)).name, "a\ufffdb");
});

test("the TOML a hand-edited file may have: comments, other strings, lists, inline and dotted tables, dates, numbers", () => {
  const t = parseToml(`# a Board
title = 'lit\\eral'   # no escapes in this one
long = """
first line \\
   joined
second"""
raw = '''
a 'quote'
b'''
n = 1_000
neg = -5
hex = 0xFF
pi = 3.14e0
yes = true
when = 2026-12-14 14:02:11
day = 2026-12-14
list = [ 1, [2, 3], "x",   # inside
  { a = 1, b.c = "d" },
]
a.b.c = 1
"quoted key" = "ü"
[t]
x = 1
[[t2]]
k = 1
[[t2]]
k = 2
[t2.sub]
z = 1
`);
  assert.equal(t.title, "lit\\eral");
  assert.equal(t.long, "first line joined\nsecond");
  assert.equal(t.raw, "a 'quote'\nb");
  assert.deepEqual([t.n, t.neg, t.hex, t.pi, t.yes], [1000, -5, 255, 3.14, true]);
  assert.equal(t.when, "2026-12-14 14:02:11");
  assert.equal(t.day, "2026-12-14");
  assert.equal(JSON.stringify(t.list), JSON.stringify([1, [2, 3], "x", { a: 1, b: { c: "d" } }]));
  assert.equal(JSON.stringify(t.a), '{"b":{"c":1}}');
  assert.equal(t["quoted key"], "ü");
  assert.equal(JSON.stringify(t.t), '{"x":1}');
  assert.equal(JSON.stringify(t.t2), '[{"k":1},{"k":2,"sub":{"z":1}}]');
  assert.equal(parseToml("\ufeffa = 1\r\nb = 2\r\n").b, 2); // a byte order mark, Windows line ends
});

test("a file that isn't TOML says where it stopped", () => {
  const bad = (text: string, line: number, why: RegExp) =>
    assert.throws(
      () => parseToml(text),
      (e: unknown) => e instanceof TomlError && e.message.startsWith(`line ${line}: `) && why.test(e.message),
      text,
    );
  bad("a = 1\nb = \n", 2, /value is expected/);
  bad("a = 1\na = 2\n", 2, /set twice/);
  bad('a = "x\nb = 1', 1, /isn't closed/);
  bad("a = 1 b = 2", 1, /follows the value/);
  bad("a = nope", 1, /isn't a value/);
  bad("[a\nb = 1", 1, /\] is expected/);
  bad("[a]\n[a]\n", 2, /twice/);
  bad('a = "\\q"', 1, /isn't an escape/);
  bad('a = "\\ud800"', 1, /isn't a character/);
  bad("a = [1, 2", 1, /comma or \]/);
  bad("= 1", 1, /key is expected/);
  bad("a = 1\nb.c = 2\nb = 3\n", 3, /set twice/);
  bad("a = 1\n[a]\n", 2, /not a table/);
  bad('a = "x\u0001"', 1, /control character/);
});

test("what is not a Board is said as such, with the card and the field", () => {
  const bad = (text: string, why: RegExp) =>
    assert.throws(
      () => parseBoard(text),
      (e: unknown) => e instanceof BoardInvalid && why.test(e.message),
      text,
    );
  bad("columns = 6\n", /name is missing/);
  bad('name = "  "\n', /name must be text/);
  bad("name = 5\n", /name must be text/);
  bad('name = "x"\ncolumns = 0\n', /columns must be a whole number from 1 to 24/);
  bad('name = "x"\ncolumns = 2.5\n', /columns must be a whole number/);
  bad('name = "x"\ncard = 3\n', /cards must be a list/);
  bad('name = "x"\n[[card]]\nkind = "variable"\nname = "a"\n', /card 1: id is missing/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "chart"\n', /card 1: kind must be figure, plot, variable/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "variable"\n', /card 1: name is missing/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "figure"\nscript = "a.jl"\n', /card 1: figure is missing/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "plot"\nscript = "a.jl"\nfigure = 1\n', /card 1: plot is missing/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\nsize = "XXL"\n', /size must be S, M, L, XL/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\nat = [1]\n', /at must be \[column, row\]/);
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\nat = [0, -1]\n', /at must be/);
  bad(
    'name = "x"\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\nspan = [0, 2]\n',
    /span must be \[columns, rows\]/,
  );
  bad('name = "x"\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\nspan = [2, 25]\n', /span must be/);
  bad(
    'name = "x"\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\n[[card]]\nid = "a"\nkind = "variable"\nname = "b"\n',
    /two cards are called a/,
  );
  // a field it doesn't know is left out, and a Board without columns or size gets the usual
  assert.deepEqual(
    parseBoard('name = "x"\nfuture = 1\n[[card]]\nid = "a"\nkind = "variable"\nname = "a"\nglow = true\n'),
    { name: "x", columns: 6, cards: [{ id: "a", kind: "variable", name: "a", size: "M" }] },
  );
});

test("a Board's file: made from its name, accents kept; what can be a file's name", () => {
  assert.equal(boardFile("Compare damping"), "compare-damping");
  assert.equal(boardFile("  Été à la plage!  "), "été-à-la-plage");
  assert.equal(boardFile("Ñandú · 2"), "ñandú-2");
  assert.equal(boardFile("Café".normalize("NFD")), "café".normalize("NFC")); // composed, whatever the keyboard sent
  assert.equal(boardFile("日本語 ボード"), "日本語-ボード");
  assert.equal(boardFile("???"), "board");
  assert.equal(boardFile("../etc/passwd"), "etc-passwd");
  assert.ok(boardFile("x".repeat(500)).length <= 80);
  for (const ok of ["compare-damping", "été", "My board", "Mon Café 2", "a.b"]) assert.equal(isBoardFile(ok), true, ok);
  for (const no of [
    "",
    ".hidden",
    "a/b",
    "a\\b",
    "..",
    "a\0b",
    "a:b",
    "x ",
    "x.",
    "é".normalize("NFD"),
    "x".repeat(121),
  ])
    assert.equal(isBoardFile(no), false, JSON.stringify(no));
});

test("the file's text, to the byte: a Board made by an app of before is written the same", () => {
  assert.equal(
    writeBoard({
      name: "Compare damping",
      columns: 6,
      cards: [
        // the order of the fields is the file's, whatever the card's
        { size: "L", at: [0, 0], figure: 1, plot: 2, script: "pendulum.jl", kind: "plot", id: "c1" },
        {
          id: "c2",
          kind: "figure",
          script: "console",
          figure: 1,
          run: "r3",
          size: "L",
          span: [3, 2],
          pinned: "2026-12-14T14:02:11Z",
        },
        { id: "c3", kind: "variable", name: "θ", show: "table", size: "M" },
      ],
    }),
    `name = "Compare damping"
columns = 6

[[card]]
id = "c1"
kind = "plot"
script = "pendulum.jl"
figure = 1
plot = 2
size = "L"
at = [0, 0]

[[card]]
id = "c2"
kind = "figure"
script = "console"
figure = 1
run = "r3"
size = "L"
span = [3, 2]
pinned = "2026-12-14T14:02:11Z"

[[card]]
id = "c3"
kind = "variable"
name = "θ"
show = "table"
size = "M"
`,
  );
});

test("another app's cards: runs in a list, kept and read back; what isn't one of its cards is said", () => {
  const b: KeptBoard<RunCard> = {
    name: "Heavier load",
    columns: 6,
    cards: [
      { id: "c1", model: "Drive", runs: ["r1", 'r "2"'], show: ["load.w"], size: "L", at: [0, 0], pinned: "r1" },
      { id: "c2", model: "Drive", runs: [], size: "M" },
    ],
  };
  const text = runFiles.writeBoard(b);
  assert.match(text, /model = "Drive"\nruns = \["r1", "r \\"2\\""\]\nshow = \["load.w"\]\nsize = "L"\n/);
  assert.deepEqual(runFiles.parseBoard(text), b);
  assert.throws(() => runFiles.parseBoard(text.replace('["load.w"]', "[1]")), /card 1: show must be a list of names/);
  assert.throws(() => figureFiles.parseBoard(text), /card 1: kind is missing/);
});
