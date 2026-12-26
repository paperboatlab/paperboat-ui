// React Flow's node lookup read into the wire routing (src/canvas/nodeLookupRoutes.ts): the ports' centres in whole
// pixels, the parts as obstacles, and what stands in for what is not measured yet.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReactFlowState } from "@xyflow/react";
import { nodeGeometry, routeFromNodeLookup } from "../../src/canvas/nodeLookupRoutes.ts";

type Box = { id?: string | null; x: number; y: number; position: string };
type Part = {
  at: [number, number];
  size?: [number, number];
  source?: Box[];
  target?: Box[];
  bounds?: boolean;
  hidden?: boolean;
};
/** A node lookup as React Flow keeps it: each part's place, size and port boxes (8 px squares). */
const lookup = (parts: Record<string, Part>) =>
  new Map(
    Object.entries(parts).map(([id, p]) => [
      id,
      {
        id,
        hidden: p.hidden,
        position: { x: p.at[0], y: p.at[1] },
        measured: p.size ? { width: p.size[0], height: p.size[1] } : {},
        internals: {
          positionAbsolute: { x: p.at[0], y: p.at[1] },
          handleBounds:
            p.bounds === false
              ? undefined
              : {
                  source: (p.source ?? []).map((b) => ({ ...b, width: 8, height: 8 })),
                  target: (p.target ?? []).map((b) => ({ ...b, width: 8, height: 8 })),
                },
        },
      },
    ]),
  ) as unknown as ReactFlowState["nodeLookup"];

const two = () =>
  lookup({
    a: { at: [0, 0], size: [100, 40], source: [{ id: "out", x: 96, y: 16, position: "right" }] },
    b: { at: [300, 20], size: [100, 40], target: [{ id: "in", x: -4, y: 16, position: "left" }] },
  });
const wire = { id: "w", source: "a", sourceHandle: "out", target: "b", targetHandle: "in" };

test("a wire runs from port centre to port centre", () => {
  const r = routeFromNodeLookup(two(), [wire]).get("w");
  assert.deepEqual(r?.points[0], [100, 20]);
  assert.deepEqual(r?.points.at(-1), [300, 40]);
});

test("ports are taken at whole pixels", () => {
  const nodes = lookup({
    a: { at: [0.4, 0], size: [100, 40], source: [{ id: "out", x: 96, y: 16, position: "right" }] },
    b: { at: [300, 20], size: [100, 40], target: [{ id: "in", x: -4, y: 16, position: "left" }] },
  });
  assert.deepEqual(routeFromNodeLookup(nodes, [wire]).get("w")?.points[0], [100, 20]);
});

test("a wire whose port is not measured is left out, unless a size stands in", () => {
  const nodes = lookup({
    a: { at: [0, 0], size: [100, 40], bounds: false },
    b: { at: [300, 0], size: [100, 40], bounds: false },
  });
  assert.equal(routeFromNodeLookup(nodes, [wire]).size, 0);
  const r = routeFromNodeLookup(nodes, [wire], { unmeasured: { width: 190, height: 130 } }).get("w");
  assert.deepEqual(r?.points[0], [100, 20]); // the part's right edge, halfway down
  assert.deepEqual(r?.points.at(-1), [300, 20]); // its left edge
});

test("a port id not found takes the first port only when a size stands in", () => {
  const nodes = lookup({
    a: { at: [0, 0], size: [100, 40], source: [{ id: "x", x: 96, y: 16, position: "right" }] },
    b: { at: [300, 0], size: [100, 40], target: [{ id: "y", x: -4, y: 16, position: "left" }] },
  });
  assert.equal(routeFromNodeLookup(nodes, [wire]).size, 0);
  assert.equal(routeFromNodeLookup(nodes, [wire], { unmeasured: { width: 1, height: 1 } }).size, 1);
});

test("an acausal wire may end on either square of a port", () => {
  const nodes = lookup({
    a: { at: [0, 0], size: [100, 40], target: [{ id: "p", x: 96, y: 16, position: "right" }] },
    b: { at: [300, 0], size: [100, 40], target: [{ id: "q", x: -4, y: 16, position: "left" }] },
  });
  const w = { id: "w", source: "a", sourceHandle: "p", target: "b", targetHandle: "q" };
  assert.equal(routeFromNodeLookup(nodes, [w]).size, 0);
  assert.equal(routeFromNodeLookup(nodes, [w], { acausal: true }).size, 1);
});

test("a step wire is routed as one", () => {
  assert.equal(routeFromNodeLookup(two(), [{ ...wire, step: true }]).get("w")?.kind, "step");
});

test("a part that is hidden is in no wire's way", () => {
  const a: Part = { at: [0, 0], size: [100, 40], source: [{ id: "out", x: 96, y: 16, position: "right" }] };
  const b: Part = { at: [180, 100], size: [100, 40], target: [{ id: "in", x: -4, y: 16, position: "left" }] };
  const alone = routeFromNodeLookup(lookup({ a, b }), [wire]).get("w")?.points;
  // one of a closed group's, not measured, just in front of the port and between the two
  const inner: Part = { at: [127, 70], hidden: true };
  assert.deepEqual(routeFromNodeLookup(lookup({ a, b, inner }), [wire]).get("w")?.points, alone);
  assert.notEqual(nodeGeometry(lookup({ a, b, inner })), nodeGeometry(lookup({ a, b, inner: { at: [127, 70] } })));
});

test("the geometry string changes with a part's place, size or ports", () => {
  const a = nodeGeometry(two());
  assert.equal(a, nodeGeometry(two()));
  const moved = lookup({
    a: { at: [0, 5], size: [100, 40], source: [{ id: "out", x: 96, y: 16, position: "right" }] },
    b: { at: [300, 20], size: [100, 40], target: [{ id: "in", x: -4, y: 16, position: "left" }] },
  });
  assert.notEqual(a, nodeGeometry(moved));
  const turned = lookup({
    a: { at: [0, 0], size: [100, 40], source: [{ id: "out", x: 96, y: 16, position: "bottom" }] },
    b: { at: [300, 20], size: [100, 40], target: [{ id: "in", x: -4, y: 16, position: "left" }] },
  });
  assert.notEqual(a, nodeGeometry(turned));
});
