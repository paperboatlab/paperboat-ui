// Ranked search for lists (paperboat-ui#171): a name equal to the query, starting with it, a word of it starting with
// it, containing it; then the other fields containing it. Articula's library and Simplicial's block library rank so.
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

test("exact, then the start, a word's start, inside; then the other fields, in their order", () => {
  assert.deepEqual(names("gain"), ["Gain", "gain", "Pulse gain"]);
  assert.deepEqual(
    names("g"),
    ["Gain", "gain", "Pulse gain", "Rad to deg", "Integrator", "Sine wave"],
    "a word's start, inside a name, then the group",
  );
  assert.deepEqual(names("deg"), ["Rad to deg"]);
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
  assert.deepEqual(names("in"), ["Integrator", "Gain", "Sine wave", "Pulse gain", "gain"]);
  assert.deepEqual(names("in", { tie: (a, b) => a.name.length - b.name.length }), [
    "Integrator",
    "Gain",
    "gain",
    "Sine wave",
    "Pulse gain",
  ]);
  assert.deepEqual(names("g", { limit: 2 }), ["Gain", "gain"]);
});

test("a word starts after a space, a dot, a hyphen or an underscore", () => {
  const items = ["Modelica.Electrical.Resistor", "heat_capacitor", "step-response", "presto"];
  const r = (q: string) => rank(items, q, (s) => [s]);
  assert.deepEqual(r("res"), ["Modelica.Electrical.Resistor", "step-response", "presto"]);
  assert.deepEqual(r("cap"), ["heat_capacitor"]);
});
