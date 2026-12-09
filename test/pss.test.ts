// The subsystem and story file check (paperboat-ui#162, moved from simplicial's web/test/pss.test.ts): Simplicial
// opening a .pss and Malachite drawing one in a note say the same thing about a damaged file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePss, PSS_FORMAT } from "../src/flowfile.ts";

const inside = {
  nodes: [
    { id: "pid", type: "pid", params: { kp: { var: "kp" }, ki: 0.8 }, pos: [0, 0] },
    { id: "sat", type: "saturation", params: { upper: { expr: "valve_max * 2" }, lower: 0 } },
  ],
  edges: [{ from: ["pid", "y"], to: ["sat", "u"] }],
};
const bad = (data: unknown) => {
  try {
    parsePss(typeof data === "string" ? data : JSON.stringify(data));
  } catch (e) {
    return (e as Error).message;
  }
  assert.fail("expected an error");
};

test("a .pss reads as it was written", () => {
  const f = {
    paperboat: PSS_FORMAT,
    kind: "subsystem",
    name: "level",
    version: "0.2.0",
    note: "a level loop",
    toolkits: [{ name: "fluids", version: "^0.3.1" }],
    params: [
      { name: "kp", type: "number", value: 2, label: "Gain", min: 0 },
      { name: "kd", type: "number", expr: "kp / 4" },
    ],
    flow: inside,
  };
  assert.deepEqual(parsePss(JSON.stringify(f, null, 2)), f);
  assert.equal(
    parsePss(JSON.stringify({ paperboat: 1, kind: "story", name: "spin", flow: inside, seconds: 2 })).kind,
    "story",
  );
});

test("a file that isn't one, or is newer, says so", () => {
  assert.equal(bad("{"), "it isn't a subsystem file (not JSON)");
  assert.equal(bad({}), 'it isn\'t a subsystem file (no "paperboat" version)');
  assert.equal(
    bad({ paperboat: 0, kind: "story", name: "a", flow: inside }),
    'its "paperboat" version must be a whole number from 1',
  );
  assert.equal(
    bad({ paperboat: PSS_FORMAT + 1, kind: "story", name: "a", flow: inside }),
    "it was saved by a newer Simplicial (subsystem format 2; this one reads 1)",
  );
});

test("a damaged .pss names the first thing wrong", () => {
  const f = { paperboat: 1, kind: "subsystem", name: "a", flow: inside };
  assert.equal(bad({ ...f, kind: "frame" }), 'it is damaged: kind must be "subsystem" or "story"');
  assert.equal(bad({ ...f, name: "" }), "it is damaged: it needs a name");
  assert.equal(bad({ ...f, note: 3 }), "it is damaged: note must be text");
  assert.equal(bad({ ...f, toolkits: {} }), "it is damaged: toolkits must be a list");
  assert.equal(bad({ ...f, toolkits: [{}] }), "it is damaged: toolkits[0] needs a name");
  assert.equal(bad({ ...f, params: [{ name: "x" }] }), "it is damaged: params[0] needs a name and a type");
  // a default never refers to a variable: that is the flow's to set, on an instance
  assert.equal(
    bad({ ...f, params: [{ name: "kd", type: "number", value: { var: "kd_live" } }] }),
    "it is damaged: params[0]: its value must be a number, true or false, or text",
  );
  assert.equal(
    bad({ ...f, params: [{ name: "kd", type: "number", expr: 3 }] }),
    "it is damaged: params[0]: its expr must be a formula",
  );
  // the flow inside is checked as a flow file's is
  assert.equal(bad({ ...f, flow: { nodes: [] } }), "it is damaged: flow.edges must be a list");
  assert.equal(
    bad({ ...f, flow: { nodes: [{ id: "a" }], edges: [] } }),
    "it is damaged: flow.nodes[0] needs an id and a type",
  );
});
