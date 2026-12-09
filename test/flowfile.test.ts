// The flow file check (moved from simplicial's project.test.ts): what a damaged file says, where.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FLOW_FORMAT, graphProblem, parseFlow } from "../src/flowfile.ts";

const flow = {
  nodes: [
    { id: "gain-1", type: "gain", params: { k: 2 }, pos: [10, 20] },
    { id: "sum-1", type: "sum", pos: [200, 20] },
  ],
  edges: [{ from: ["gain-1", "y"], to: ["sum-1", "a"] }],
};
const bad = (data: unknown) => {
  try {
    parseFlow(typeof data === "string" ? data : JSON.stringify(data));
  } catch (e) {
    return (e as Error).message;
  }
  assert.fail("expected an error");
};

test("a flow file reads as it was written, format 1 and 0", () => {
  const f = {
    paperboat: FLOW_FORMAT,
    station: { name: "b", version: "0.1.0", path: "../b.pst" },
    flow: { ...flow, flow: "step", groups: [{ id: "g", kind: "story", label: "Spin", nodes: ["gain-1"] }] },
    overrides: { objects: { "rig-1": { props: { m: 1 } } } },
  };
  assert.deepEqual(parseFlow(JSON.stringify(f)), f);
  assert.equal(parseFlow(JSON.stringify({ paperboat: 0, station: "b", flow })).paperboat, 0);
});

test("a file that isn't one, or is newer, says so", () => {
  assert.match(bad("{nope"), /not JSON/);
  assert.match(bad([1, 2]), /no "paperboat" version/);
  assert.match(
    bad({ paperboat: FLOW_FORMAT + 1, station: "b", flow }),
    /newer Simplicial \(flow format 2; this one reads 1\)/,
  );
  assert.match(bad({ paperboat: "0", station: "b", flow }), /whole number/);
  assert.match(bad({ paperboat: 0, flow }), /which station/);
  assert.match(bad({ paperboat: 1, station: "b", flow }), /which station/);
});

test("a damaged file names the first thing wrong", () => {
  const base = { paperboat: 1, station: { name: "b" } };
  assert.match(
    bad({ ...base, flow: { nodes: [{ id: "a" }], edges: [] } }),
    /^it is damaged: flow\.nodes\[0\] needs an id and a type$/,
  );
  assert.match(bad({ ...base, flow: { nodes: [], edges: [{ from: ["a"], to: ["b", "c"] }] } }), /flow\.edges\[0\]/);
  assert.match(
    bad({ ...base, flow: { nodes: [{ id: "a", type: "t", pos: [1] }], edges: [] } }),
    /pos must be two numbers/,
  );
  assert.match(
    bad({ ...base, flow: { nodes: [], edges: [], groups: [{ id: "g", kind: "weird", nodes: [] }] } }),
    /flow\.groups\[0\]/,
  );
  assert.match(
    bad({ ...base, flow: { ...flow, flow: "liquid" } }),
    /flow\.flow must be one of signal, step, state, model/,
  );
  assert.match(bad({ paperboat: 1, station: { name: "b", path: 3 }, flow }), /station\.path/);
  assert.match(bad({ ...base, flow, overrides: { added: [{ id: "x" }] } }), /overrides\.added\[0\]/);
  assert.match(bad({ ...base, flow, variables: [{ name: "x", type: "color" }] }), /variables\[0\]/);
  assert.match(bad({ ...base, flow, run: { duration: "long" } }), /run\.duration/);
});

test("a graph alone (a station's starter flow) is checked the same way", () => {
  assert.equal(graphProblem(flow), null);
  assert.equal(graphProblem({ nodes: [{ id: "a" }], edges: [] }), "flow.nodes[0] needs an id and a type");
});
