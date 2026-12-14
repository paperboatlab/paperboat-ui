// Deep folders and folder icons, the pure half (src/files/tree.ts, emoji.ts; paperboat-ui#358, #359): the indent, the
// middle cut, compact folders, the band's folders, the open folders kept on this machine, and the emoji set's search.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EMOJI, EMOJI_GROUPS, findEmoji } from "../src/files/emoji.ts";
import {
  bandChain,
  compactFolders,
  type FileEntry,
  indentOf,
  keepOpen,
  keptOpen,
  midCut,
  parentsOf,
  splitName,
  visible,
} from "../src/files/tree.ts";

const E = (path: string, kind: "file" | "folder" = "file", more: Partial<FileEntry> = {}): FileEntry => ({
  path,
  name: path.split("/").pop()!,
  depth: path.split("/").length - 1,
  kind,
  ...more,
});

test("the indent: 14 px a level for the first three levels, as before, then 6 px", () => {
  assert.deepEqual([0, 1, 2].map(indentOf), [0, 14, 28], "a shallow tree works as today");
  assert.deepEqual([3, 4, 8].map(indentOf), [34, 40, 64]);
});

test("a name cut in the middle keeps its end and extension", () => {
  assert.equal(midCut("README.md", 20), "README.md", "a name that fits is whole");
  assert.equal(midCut("thermocouple-calibration-results-final.csv", 17), "thermocou…nal.csv");
  assert.equal(midCut("thermocouple-calibration-results-final.csv", 11), "thermo….csv");
  assert.equal(midCut("thermocouple-array-north", 13), "thermoc…north");
  assert.equal(midCut("thermocouple-calibration-results-final.csv", 8), "the….csv");
  assert.equal(midCut("abcdefgh", 4), "abc…");
  for (const n of [5, 9, 14, 30]) assert.ok(midCut("a-long-name-of-a-results-file.csv", n).length <= n, `at most ${n}`);
  // the CSS split, before a row is measured: the tail keeps the extension
  assert.deepEqual(splitName("short.md"), ["short.md", ""]);
  assert.deepEqual(splitName("thermocouple-calibration-results-final.csv"), [
    "thermocouple-calibration-results-fi",
    "nal.csv",
  ]);
  assert.deepEqual(splitName("thermocouple-array-north"), ["thermocouple-array-", "north"]);
});

test("compact folders: a chain of folders that each hold only the next is one row, what it holds moves up", () => {
  const rows = [
    E("a", "folder"),
    E("a/b", "folder"),
    E("a/b/c", "folder"),
    E("a/b/c/x.md"),
    E("a/b/c/d", "folder"),
    E("a/b/c/d/y.md"),
    E("e", "folder"),
    E("e/f", "folder"),
    E("e/g.md"),
    E("h", "folder"),
    E("h/i", "folder"),
    E("z.md"),
  ];
  const out = compactFolders(rows);
  assert.deepEqual(
    out.map((e) => [e.path, e.name, e.depth]),
    [
      ["a/b/c", "a/b/c", 0],
      ["a/b/c/x.md", "x.md", 1],
      ["a/b/c/d", "d", 1],
      ["a/b/c/d/y.md", "y.md", 2],
      ["e", "e", 0],
      ["e/f", "f", 1],
      ["e/g.md", "g.md", 1],
      ["h/i", "h/i", 0],
      ["z.md", "z.md", 0],
    ],
  );
  assert.equal(compactFolders(rows)[0].kind, "folder", "the row stands for the last folder");
  // an empty folder (a lazy host's, not listed yet) isn't joined to anything below; one with its own icon isn't joined
  assert.deepEqual(
    compactFolders([E("a", "folder"), E("b.md")]).map((e) => e.name),
    ["a", "b.md"],
  );
  const icons = compactFolders([E("a", "folder"), E("a/b", "folder", { icon: "📚" }), E("a/b/c.md")]);
  assert.deepEqual(
    icons.map((e) => e.name),
    ["a", "b", "c.md"],
  );
  // a closed joined row hides what its last folder holds
  assert.deepEqual(
    visible(out, (p) => p === "a/b/c").map((e) => e.path),
    ["a/b/c", "e", "e/f", "e/g.md", "h/i", "z.md"],
  );
});

test("the band: the folders holding the first row in view, once the innermost is on the third level", () => {
  const rows = [
    E("p", "folder"),
    E("p/q", "folder"),
    E("p/q/note.md"),
    E("p/q/r", "folder"),
    E("p/q/r/s.md"),
    E("p/q/r/t", "folder"),
    E("p/q/r/t/u.md"),
  ];
  const parents = parentsOf(rows);
  const at = (p: string) =>
    bandChain(
      parents,
      rows.find((e) => e.path === p),
    ).map((f) => f.path);
  assert.deepEqual(at("p/q"), [], "the top level's rows: nothing");
  assert.deepEqual(at("p/q/note.md"), [], "two levels: nothing new");
  assert.deepEqual(at("p/q/r/s.md"), ["p", "p/q", "p/q/r"]);
  assert.deepEqual(at("p/q/r/t/u.md"), ["p", "p/q", "p/q/r", "p/q/r/t"]);
  assert.deepEqual(bandChain(parents, undefined), []);
});

test("the open folders are kept per key on this machine, and nothing without a key", () => {
  const store = new Map<string, string>();
  const was = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  };
  try {
    assert.equal(keptOpen("hub-1"), null, "nothing kept yet: the tree starts closed");
    keepOpen("hub-1", new Set(["b", "a", "a/x"]));
    assert.deepEqual([...(keptOpen("hub-1") ?? [])], ["a", "a/x", "b"]);
    assert.equal(keptOpen("hub-2"), null, "another hub keeps its own");
    keepOpen(undefined, new Set(["c"]));
    assert.equal(store.size, 1);
    store.set("pb-tree-open:bad", "{not json");
    assert.equal(keptOpen("bad"), null);
  } finally {
    (globalThis as { localStorage?: unknown }).localStorage = was;
  }
  assert.equal(keptOpen("hub-1"), null, "no storage: nothing kept, nothing thrown");
});

test("the emoji set: a few hundred, each named, in groups; search by any words of the name", () => {
  assert.ok(EMOJI.length >= 300, `${EMOJI.length}`);
  assert.equal(new Set(EMOJI.map((e) => e[0])).size, EMOJI.length, "each emoji once");
  for (const [e, name, group] of EMOJI) {
    assert.ok(e && name && /^[a-z0-9 '-]+$/.test(name), `${e} ${name}`);
    assert.ok(EMOJI_GROUPS.includes(group));
  }
  assert.deepEqual(
    findEmoji("rocket").map((e) => e[0]),
    ["🚀"],
  );
  assert.ok(
    findEmoji("BOOK").some((e) => e[0] === "📚"),
    "any case",
  );
  assert.ok(
    findEmoji("folder open").some((e) => e[1] === "open file folder"),
    "words in any order",
  );
  assert.equal(findEmoji("").length, EMOJI.length);
  assert.deepEqual(findEmoji("no such thing"), []);
});

test("cuts by grapheme: a joined emoji or a flag is never split; `more` tells siblings apart", async () => {
  const { graphemes } = await import("../src/files/tree.ts");
  assert.deepEqual(graphemes("👨‍👩‍👧‍👦a🇫🇷"), ["👨‍👩‍👧‍👦", "a", "🇫🇷"]);
  const fam = midCut("👨‍👩‍👧‍👦 family 🇫🇷", 6);
  assert.ok(fam.startsWith("👨‍👩‍👧‍👦") && fam.endsWith("🇫🇷") && graphemes(fam).length <= 6, fam);
  for (const n of [3, 4, 6, 9])
    for (const g of graphemes(midCut("👨‍👩‍👧‍👦 family reunion 🇫🇷 photos", n)))
      assert.ok(!g.startsWith("‍") && !g.endsWith("‍"), `n ${n}: ${g}`);
  const a = midCut("thermocouple-readings-north-wing-draft.csv", 9),
    b = midCut("thermocouple-readings-north-wing-final.csv", 9);
  assert.equal(a, b, "alike at 9");
  assert.notEqual(
    midCut("thermocouple-readings-north-wing-draft.csv", 9, 1),
    midCut("thermocouple-readings-north-wing-final.csv", 9, 1),
  );
  assert.ok(midCut("thermocouple-readings-north-wing-draft.csv", 9, 1).endsWith("t.csv"));
  assert.equal(midCut("a-long-name.md", 5), "a….md", "the extension kept while a character fits before it");
});

test("the open folders follow a rename; those gone from the entries are stale, unless their folder isn't listed", async () => {
  const { movedTurned, staleTurned } = await import("../src/files/tree.ts");
  const t = new Set(["Research", "Research/Projects", "Other"]);
  assert.deepEqual([...movedTurned(t, "Research", "R2")].sort(), ["Other", "R2", "R2/Projects"]);
  assert.equal(movedTurned(t, "None", "X"), t, "the same set when nothing moved");
  const entries = [{ path: "R2" }, { path: "R2/Projects" }, { path: "Other" }, { path: "Lazy" }];
  assert.deepEqual(staleTurned(new Set(["Research", "R2", "Lazy/inner", "Other/gone"]), entries), ["Research"]);
  assert.deepEqual(staleTurned(new Set(["Research"]), []), [], "no entries yet: nothing is stale");
});
