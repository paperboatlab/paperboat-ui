// A library's own find (paperboat-ui#171): the list through the one search, its name first and the other fields as
// its sentence. Articula's library and Simplicial's block library rank so.
import assert from "node:assert/strict";
import { test } from "node:test";
import { rank } from "../src/commands/rank.ts";

type Block = { name: string; group: string; note?: string; ports: string[] };
const blocks: Block[] = [
  { name: "Rad to deg", group: "math", ports: ["u", "y"] },
  { name: "Gain", group: "math", ports: ["u", "y"] },
  { name: "Sine wave", group: "signal", note: "a sine of time", ports: ["y"] },
  { name: "Integrator", group: "continuous", ports: ["u", "y"] },
  { name: "Pulse gain", group: "signal", ports: ["next"] },
  { name: "gain", group: "math", ports: ["k"] },
];
const fields = (b: Block) => [b.name, b.group, b.note, b.ports];
const names = (q: string, opts?: Parameters<typeof rank<Block>>[3]) => rank(blocks, q, fields, opts).map((b) => b.name);

test("the name typed, then one that has the words; then the other fields", () => {
  assert.deepEqual(names("gain"), ["Gain", "gain", "Pulse gain"]);
  assert.deepEqual(names("g"), ["Gain", "gain"], "one letter: the names that begin with it");
  assert.deepEqual(names("deg"), ["Rad to deg"]);
  assert.deepEqual(names("integrtor"), ["Integrator"], "a slip");
  assert.deepEqual(names("time"), ["Sine wave"], "the note");
  assert.deepEqual(names("next"), ["Pulse gain"], "a port, from a list field");
  assert.deepEqual(names("nothing"), []);
});

test("case and the query's outer spaces don't count; an empty query keeps every item in order", () => {
  assert.deepEqual(names("  SINE "), ["Sine wave"]);
  assert.deepEqual(
    names("  "),
    blocks.map((b) => b.name),
  );
});

test("ties keep the items' order unless told; a limit cuts the list", () => {
  assert.deepEqual(names("math"), ["Rad to deg", "Gain", "gain"]);
  assert.deepEqual(names("math", { tie: (a, b) => a.name.length - b.name.length }), ["Gain", "gain", "Rad to deg"]);
  assert.deepEqual(names("gain", { limit: 2 }), ["Gain", "gain"]);
});

test("a word starts after a space, a dot, a hyphen or an underscore; the middle of one is not found", () => {
  const items = ["Modelica.Electrical.Resistor", "heat_capacitor", "step-response", "presto"];
  const r = (q: string) => rank(items, q, (s) => [s]);
  assert.deepEqual(r("res"), ["Modelica.Electrical.Resistor", "step-response"]);
  assert.deepEqual(r("cap"), ["heat_capacitor"]);
});

test("a filtered list keeps every item that has the words, however weak", () => {
  const items = [{ name: "Gain" }, ...Array.from({ length: 12 }, (_, i) => ({ name: `Part ${i}`, note: "a gain" }))];
  assert.equal(rank(items, "gain", (x) => [x.name, "note" in x ? x.note : undefined]).length, 13);
});

test("the same list handed anew gives its own items; a changed one is read again", () => {
  const make = (name: string) => [{ name }, { name: "Sum" }];
  const first = make("Gain");
  assert.equal(rank(first, "gain", (x) => [x.name])[0], first[0]);
  const again = make("Gain");
  assert.equal(rank(again, "gain", (x) => [x.name])[0], again[0]);
  assert.deepEqual(
    rank(make("Delay"), "gain", (x) => [x.name]),
    [],
  );
});
