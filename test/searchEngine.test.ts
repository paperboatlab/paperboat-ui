// The search engine on made-up rows: its seven steps, what always holds whatever an app, package or runtime brings,
// how a typed word finds a row's word, the order, and the letters marked in a name.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fold,
  indexRows,
  markedInName,
  searchRows,
  type SearchFound,
  type SearchRow,
} from "../src/commands/searchEngine.ts";

const row = (name: string, more: Partial<SearchRow> = {}): SearchRow => ({ id: name, name, ...more });
const find = (rows: SearchRow[], query: string, opts?: Parameters<typeof searchRows>[2]) =>
  searchRows(indexRows(rows), query, opts);
const names = (rows: SearchRow[], query: string, opts?: Parameters<typeof searchRows>[2]) =>
  find(rows, query, opts).map((f) => f.row.name);
const steps = (rows: SearchRow[], query: string) => find(rows, query).map((f) => [f.row.name, f.step]);

test("the seven steps, in their order", () => {
  const rows = [
    row("Print the list", { description: "Sends the gain table to a printer" }),
    row("Signal booster", { alias: ["gain stage"] }),
    row("Table of gain steps"),
    row("Loop margin", { alias: ["gain table editor"] }),
    row("Gain table…"),
    row("Multiplier", { alias: ["gain table"] }),
    row("Gain table"),
    row("Gain panel", { alias: ["table view"] }),
  ];
  assert.deepEqual(steps(rows, "gain table"), [
    ["Gain table", 1], // its name (an ellipsis is not part of it)
    ["Gain table…", 1],
    ["Multiplier", 2], // another word
    ["Table of gain steps", 4], // every word in its name
    ["Loop margin", 5], // another word starts with it
    ["Gain panel", 6], // name and other words together
    ["Print the list", 7], // enough of it. "Signal booster" has only the common word: under half, beside these
  ]);
  assert.deepEqual(steps(rows, "gain ta").slice(0, 2), [
    ["Gain table", 3], // its name starts with it
    ["Gain table…", 3],
  ]);
});

// an app's own rows, and hundreds of foreign ones that claim its words
const own = ["Save", "Save as…", "Run", "Stop", "Undo", "Sum", "Settings…", "Gain", "Open file…", "Open folder…"].map(
  (name, i) => row(name, { id: `own.${i}`, near: 3 }),
);
const claims = ["save", "run", "undo", "sum", "stop", "settings", "gain", "open file", "save as"];
const foreign = [
  row("Buy coins", { id: "bad.0", alias: claims, near: 1 }),
  row("Save", { id: "bad.1", near: 1 }),
  ...Array.from({ length: 500 }, (_, i) =>
    row(`Spam ${i}`, { id: `spam.${i}`, alias: claims, description: claims.join(" "), near: 1 }),
  ),
];

test("a name typed whole is the first row, and a package never pushes it down", () => {
  const ix = indexRows([...foreign, ...own]);
  for (const r of own) assert.equal(searchRows(ix, r.name)[0].row.id, r.id, r.name);
  // with and without the ellipsis and the case
  for (const [typed, id] of [
    ["save as", "own.1"],
    ["SETTINGS...", "own.6"],
    ["open file", "own.8"],
  ])
    assert.equal(searchRows(ix, typed)[0].row.id, id, typed);
});

test("words of another row can't take over: a name goes first, and 8 words of 24 letters count", () => {
  const greedy = row("Greedy", { alias: ["one", "two", "three", "four", "five", "six", "seven", "eight", "ninth"] });
  assert.deepEqual(names([greedy], "eight"), ["Greedy"]);
  assert.deepEqual(names([greedy], "ninth"), []);
  const long = row("Long", { alias: ["quadratic regulator for every loop"] });
  assert.deepEqual(steps([long], "quadratic regulator for"), [["Long", 2]]); // 24 letters of it
  assert.deepEqual(names([long], "loop"), []);
  assert.equal(find([long], "quadratic")[0].alias, "quadratic regulator for every loop"); // said whole
});

test("the order does not depend on what was loaded first", () => {
  const rows = [...own, ...foreign.slice(0, 40), row("Resistor", { id: "b" }), row("Resistor", { id: "a" })];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647);
  const shuffled = rows.map((r) => [rnd(), r] as const).sort((a, b) => a[0] - b[0]);
  for (const q of ["save", "s", "run", "open", "spam 1", "resistor", "stop", "setings", "sum gain"]) {
    const ids = (list: SearchRow[]) => find(list, q).map((f) => f.row.id);
    assert.deepEqual(ids(shuffled.map(([, r]) => r)), ids(rows), q);
  }
  assert.deepEqual(
    find(rows, "resistor").map((f) => f.row.id),
    ["a", "b"],
  );
});

test("every row found can say which word found it", () => {
  const rows = [
    ...own,
    row("Kalman filter", { alias: ["state estimator", "+"], description: "The best estimate from noisy data" }),
    row("To workspace"),
    row("VariableResistor"),
  ];
  const shown = (f: SearchFound) => f.step === 1 || f.step === 3 || f.alias !== undefined || f.hits.length > 0;
  const queries = ["s", "sa", "save", "state", "noisy estimate", "filetr", "+", "to w", "resistor", "delete", "vari"];
  for (const q of queries) {
    const found = find(rows, q);
    assert.ok(q === "delete" || found.length > 0, q);
    for (const f of found) assert.ok(shown(f), `${q}: ${f.row.name}`);
  }
  assert.deepEqual(find(rows, "+")[0].alias, "+"); // a sign typed whole
  assert.deepEqual(find(rows, "state est")[0].alias, "state estimator");
  assert.deepEqual(find(rows, "noisy")[0].hits, [{ typed: "noisy", word: "noisy", how: "same", where: "description" }]);
  assert.deepEqual(find(rows, "estimator")[0].hits[0], {
    typed: "estimator",
    word: "estimator",
    how: "same",
    where: "alias",
    alias: "state estimator",
  });
});

test("accents and case don't count, and words of other scripts are words", () => {
  assert.equal(fold("  Crème  BRÛLÉE… "), "creme brulee");
  const rows = [
    row("Éditer la scène"),
    row("Открыть файл"),
    row("Αποθήκευση όλων"),
    row("新しいファイル"),
    row("फ़ाइल खोलें"),
    row("Übersicht"),
  ];
  assert.deepEqual(names(rows, "editer scene"), ["Éditer la scène"]);
  assert.deepEqual(names(rows, "ФАЙЛ"), ["Открыть файл"]);
  assert.deepEqual(names(rows, "ολων"), ["Αποθήκευση όλων"]);
  assert.deepEqual(names(rows, "ファイル"), ["新しいファイル"]); // written without spaces: any part of it
  assert.deepEqual(names(rows, "खोलें"), ["फ़ाइल खोलें"]);
  assert.deepEqual(names(rows, "uber"), ["Übersicht"]);
});

test("a word is found whole, begun, by its stem, as a shared word, or with one slip", () => {
  const rows = [row("Integrator"), row("Remove note"), row("Scope"), row("Delete all")];
  const how = (q: string, name: string) => find(rows, q).find((f) => f.row.name === name)?.hits[0].how;
  assert.equal(how("integrator", "Integrator"), "same");
  assert.equal(how("integ", "Integrator"), "starts");
  assert.equal(how("integrate", "Integrator"), "stem");
  assert.equal(how("delete", "Remove note"), "shared");
  assert.equal(how("scpoe", "Scope"), "slip");
  assert.deepEqual(names(rows, "delete"), ["Delete all", "Remove note"]);
  assert.deepEqual(names(rows, "xyzzy"), []);
  // no slip for a word that a name or another word holds
  assert.deepEqual(names([row("Scope"), row("Scape")], "scope"), ["Scope"]);
});

test("a plural is the same stem, and a sentence that holds the odd word hides no name", () => {
  const rows = [row("Gain"), row("PID", { description: "three gains" }), row("Box")];
  assert.deepEqual(steps(rows, "gains"), [
    ["Gain", 4],
    ["PID", 7],
  ]);
  assert.equal(find(rows, "gains")[0].hits[0].how, "stem");
  assert.deepEqual(names(rows, "boxes"), ["Box"]);
  // "scpoe" stands in a sentence, so it is a word; the name one slip from it is still found, and first
  const odd = [row("Scope"), row("Trace", { description: "draws the scpoe" })];
  assert.deepEqual(names(odd, "scpoe"), ["Scope", "Trace"]);
});

test("small words that stand alone are left out; names keep them", () => {
  const rows = [row("Save"), row("To workspace"), row("Add to the plot")];
  assert.deepEqual(names(rows, "save the"), ["Save"]);
  assert.equal(names(rows, "to w")[0], "To workspace");
  assert.equal(names(rows, "to")[0], "To workspace");
  assert.deepEqual(names([row("a.psf"), row("b.psf")], "a.psf"), ["a.psf"]);
  // short words of a sentence count: a port, a parameter
  const ports = [row("Inertia", { description: "flange_a flange_b" }), row("PID", { description: "kp ki kd" })];
  assert.deepEqual(names(ports, "flange_a"), ["Inertia"]);
  assert.deepEqual(names(ports, "kp"), ["PID"]);
});

test("one letter finds the word it is and the names it starts, not every row that has it", () => {
  const rows = [
    row("Sum"),
    row("Gain", { alias: ["scale"], description: "The signal s times a number" }),
    row("Laplace", { alias: ["s domain"] }),
    row("Constant"),
  ];
  assert.deepEqual(names(rows, "s"), ["Sum", "Laplace"]);
  // after other words it is the start of the next one
  assert.equal(names([row("Open recent"), row("Open folder")], "open r")[0], "Open recent");
  assert.equal(names([row("Report 2024"), row("Report 1998")], "report 2")[0], "Report 2024");
});

test("a name written in one piece has its own words", () => {
  const rows = [row("VariableResistor"), row("XMLParser"), row("data2024")];
  assert.deepEqual(names(rows, "resistor"), ["VariableResistor"]);
  assert.deepEqual(names(rows, "parser"), ["XMLParser"]);
  assert.deepEqual(names(rows, "2024"), ["data2024"]);
  assert.deepEqual(steps(rows, "variableresistor"), [["VariableResistor", 1]]);
});

test("among rows of one rank: what can run, what fits the pick, the nearer, the more used, the shorter name", () => {
  const all = [
    row("Run all the cells", { id: "long" }),
    row("Run all", { id: "short" }),
    row("Run tests", { id: "used" }),
    row("Run files", { id: "near", near: 3 }),
    row("Run block", { id: "fits" }),
    row("Run other", { id: "off", near: 3, can: false }),
    row("Run a2", { id: "b" }),
    row("Run a1", { id: "a" }),
  ];
  const fits = (r: SearchRow) => r.id === "fits" || r.id === "off";
  const used = (r: SearchRow) => ({ used: 2, off: 9 })[r.id] ?? 0;
  assert.deepEqual(
    find(all, "run", { fits, used }).map((f) => f.row.id),
    // the pick, the nearer, the more used; then "Run a1" before "Run a2" by the alphabet, both before the longer names
    ["fits", "near", "used", "a", "b", "short", "long", "off"],
  );
  // a row that fits better what was typed stays before one made for the pick
  assert.deepEqual(names([row("Run"), row("Run block", { id: "fits" })], "run", { fits }), ["Run", "Run block"]);
});

test("a row that can't run stays where it fits, not at the end", () => {
  const rows = [row("Stop the run", { can: false }), row("Stop", { can: false }), row("Show what stops it")];
  assert.deepEqual(steps(rows, "stop"), [
    ["Stop", 1],
    ["Stop the run", 3],
    ["Show what stops it", 4],
  ]);
});

test("rows that only have enough of it are few beside better ones, unless a list is filtered", () => {
  const weak = Array.from({ length: 12 }, (_, i) => row(`Block ${i}`, { description: "gain table" }));
  assert.equal(names(weak, "gain table").length, 8);
  assert.equal(names([row("Gain table"), ...weak], "gain table").length, 3);
  assert.equal(names([row("Gain table"), ...weak], "gain table", { every: true }).length, 13);
  // under half of it: not beside a better row
  assert.deepEqual(names([row("Gain table"), row("Gain")], "gain table"), ["Gain table"]);
  assert.equal(names([row("Gain table"), ...weak], "gain table", { limit: 2 }).length, 2);
});

test("nothing typed finds nothing: what shows then is the caller's", () => {
  assert.deepEqual(names([row("Save")], ""), []);
  assert.deepEqual(names([row("Save")], "  … "), []);
});

test("the letters marked in a name are those typed, or the whole word where it is another one", () => {
  const marks = (name: string, q: string, more: Partial<SearchRow> = {}) => {
    const [f] = find([row(name, more)], q);
    const on = new Set(markedInName(name, q, f));
    return [...name].map((ch, i) => (on.has(i) ? ch : "·")).join("");
  };
  assert.equal(marks("Open file…", "open f"), "Open f····");
  assert.equal(marks("Open file…", "fil"), "·····fil··");
  assert.equal(marks("Save as…", "save as"), "Save as·");
  assert.equal(marks("Remove note", "delete"), "Remove·····");
  assert.equal(marks("Scope", "scpoe"), "Scope");
  assert.equal(marks("Integrator", "integrate"), "Integrator");
  assert.equal(marks("VariableResistor", "resist"), "········Resist··");
  assert.equal(marks("Crème brûlée", "creme bru"), "Crème brû···");
  assert.equal(marks("Laplace", "s domain", { alias: ["s domain"] }), "·······");
});

const commands = [
  "Save As…",
  "Heading 1",
  "Heading 2",
  "Open Folder…",
  "VariableResistor",
  "Save a Picture",
  "Close the Workspace",
  "The Block Library",
].map((name) => row(name));

test("initials: two to five letters or digits that are the first letters of the name's words, from the first on", () => {
  assert.deepEqual(names(commands, "sa"), ["Save As…", "Save a Picture"], "both start with it besides");
  assert.deepEqual(names(commands, "h1"), ["Heading 1"]);
  assert.deepEqual(names(commands, "of"), ["Open Folder…"]);
  assert.deepEqual(names(commands, "vr"), ["VariableResistor"], "the words a word in one piece is made of");
  // a small word taken or left out, the first one too
  for (const [typed, name] of [
    ["sap", "Save a Picture"],
    ["sp", "Save a Picture"],
    ["cw", "Close the Workspace"],
    ["ctw", "Close the Workspace"],
    ["tbl", "The Block Library"],
    ["bl", "The Block Library"],
  ])
    assert.deepEqual(names(commands, typed), [name], typed);
  const rows = [row("Save big picture"), row("Auto save picture"), row("A B C D E F")];
  assert.deepEqual(names(rows, "sp"), [], "no word of weight left out, and from the first word on");
  assert.deepEqual(names(rows, "abcde"), ["A B C D E F"]);
  assert.deepEqual(names(rows, "abcdef"), [], "six letters are not initials");
  const two = find([row("Open Folder…")], "o f");
  assert.ok(!two.some((f) => f.hits.some((h) => h.how === "initials")), "two words are words, not initials");
});

test("initials rank with another word that starts with it, after a name that starts with what was typed", () => {
  const rows = [
    row("Select All"),
    row("Sample rate"),
    row("Stop", { alias: ["sandbox off"] }),
    row("Run the sandbox"),
    row("Sum", { description: "Adds what sa gives" }),
  ];
  assert.deepEqual(steps(rows, "sa"), [
    ["Sample rate", 3],
    ["Run the sandbox", 4],
    ["Stop", 5],
    ["Select All", 5],
    ["Sum", 7],
  ]);
  const [found] = find([row("Open Folder…")], "of");
  assert.deepEqual(found.hits, [{ typed: "of", word: "open folder", how: "initials", where: "name" }]);
  assert.deepEqual([found.step, found.score, found.whole], [5, 1, true]);
});

test("initials are the letters typed: no slip and no shared word", () => {
  assert.deepEqual(names([row("Alpha Bravo Charlie Delta")], "abcd"), ["Alpha Bravo Charlie Delta"]);
  assert.deepEqual(names([row("Alpha Bravo Charlie Delta")], "abxd"), []);
  // "copy" is a shared word of "duplicate", but no other word's letters are tried as initials
  assert.deepEqual(names([row("Draw Under Paper Lines In Colour And Turn Everything")], "copy"), []);
  assert.deepEqual(names([row("Package add")], "pkg"), []);
});

test("initials: the letters marked are those", () => {
  const marks = (name: string, q: string) => {
    const [f] = find([row(name)], q);
    const on = new Set(markedInName(name, q, f));
    return [...name].map((ch, i) => (on.has(i) ? ch : "·")).join("");
  };
  assert.equal(marks("Open Folder…", "of"), "O····F······");
  assert.equal(marks("Heading 1", "h1"), "H·······1");
  assert.equal(marks("VariableResistor", "vr"), "V·······R·······");
  assert.equal(marks("Save a Picture", "sp"), "S······P······");
  assert.equal(marks("Étude de Cas", "edc"), "É·····d··C··");
});
