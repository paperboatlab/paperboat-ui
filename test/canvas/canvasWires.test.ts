// What a canvas works out about its wires (src/canvas/canvasWiresModel.ts): their routes, the dots where they part, the
// cache that keeps a big canvas quick, and where a branch or a moved end starts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReactFlowState } from "@xyflow/react";
import {
  bothWays,
  branchAnchor,
  canvasWireSteps,
  noDirection,
  reconnectAnchor,
  routeCache,
  routeCanvasWires,
  wholePixels,
  type ShownWire,
} from "../../src/canvas/canvasWiresModel.ts";
import { keepApart } from "../../src/canvas/wireApart.ts";
import { joinNets, underParts } from "../../src/canvas/wireNets.ts";

const wire = (s: string, t: string, more: Partial<ShownWire> = {}): ShownWire => ({
  id: `${s}-${t}`,
  source: s,
  sourceHandle: "out",
  target: t,
  targetHandle: "in",
  ...more,
});

type Box = { id: string; x: number; y: number; position: string };
/** A node lookup as React Flow keeps it: each part's place, size and port boxes (8 px squares). */
const lookup = (parts: Record<string, { at: [number, number]; source?: Box[]; target?: Box[] }>) =>
  new Map(
    Object.entries(parts).map(([id, p]) => [
      id,
      {
        id,
        position: { x: p.at[0], y: p.at[1] },
        measured: { width: 100, height: 60 },
        internals: {
          positionAbsolute: { x: p.at[0], y: p.at[1] },
          handleBounds: {
            source: (p.source ?? []).map((b) => ({ ...b, width: 8, height: 8 })),
            target: (p.target ?? []).map((b) => ({ ...b, width: 8, height: 8 })),
          },
        },
      },
    ]),
  ) as unknown as ReactFlowState["nodeLookup"];
const out = { id: "out", x: 96, y: 26, position: "right" };
const into = { id: "in", x: -4, y: 26, position: "left" };

test("a wire is routed from its source port to its target port", () => {
  const two = lookup({ a: { at: [0, 0], source: [out] }, b: { at: [300, 0], target: [into] } });
  const r = routeCanvasWires(two, [wire("a", "b")]).get("a-b")!;
  assert.deepEqual(r.points[0], [100, 30]);
  assert.deepEqual(r.points.at(-1), [300, 30]);
  assert.equal(routeCanvasWires(two, [wire("a", "gone")]).size, 0); // an end that isn't measured: not routed
});

test("wires out of one port part at a dot; saved bends are taken for where they run", () => {
  const three = lookup({
    a: { at: [0, 100], source: [out] },
    b: { at: [300, 0], target: [into] },
    c: { at: [300, 200], target: [into] },
  });
  const routes = routeCanvasWires(three, [wire("a", "b"), wire("a", "c")]);
  assert.equal(routes.get("a-b")!.branches!.length, 1);
  assert.deepEqual(routes.get("a-b")!.branches, routes.get("a-c")!.branches);
  const bent = routeCanvasWires(three, [
    wire("a", "b", {
      bends: [
        [150, 130],
        [150, 30],
      ],
    }),
    wire("a", "c", {
      bends: [
        [150, 130],
        [150, 230],
      ],
    }),
  ]);
  assert.deepEqual(bent.get("a-b")!.branches, [[150, 130]]);
});

/** A physical port: a source and a target square in one place. */
const both = (id: string, x: number, y: number, position: string) => ({
  source: [{ id, x, y, position }],
  target: [{ id, x, y, position }],
});

test("a physical port's wires leave it as one line and part at a dot, whichever end stands there", () => {
  const circuit = lookup({
    r: { at: [0, 100], ...both("n", 96, 26, "right") },
    c: { at: [300, 0], ...both("p", -4, 26, "left") },
    d: { at: [300, 200], ...both("p", -4, 26, "left") },
    e: { at: [300, 300], ...both("p", -4, 26, "left") },
  });
  const net = (s: string, sh: string, t: string, th: string) => ({
    ...wire(s, t, { kind: "net-12" }),
    sourceHandle: sh,
    targetHandle: th,
  });
  // two of the three name the shared port second
  const routes = routeCanvasWires(circuit, [net("r", "n", "c", "p"), net("d", "p", "r", "n"), net("e", "p", "r", "n")]);
  const trunkEnd = (id: string) => {
    const points = routes.get(id)!.points;
    return id.startsWith("r-") ? [points[0], points[1]] : [points.at(-1), points.at(-2)];
  };
  // each runs out of r's port along the same line to the same corner
  const [port, corner] = trunkEnd("r-c");
  assert.deepEqual(port, [100, 130]);
  for (const id of ["d-r", "e-r"]) assert.deepEqual(trunkEnd(id), [port, corner], id);
  // a wire that names it second still runs from its own source port
  assert.deepEqual(routes.get("d-r")!.points[0], [300, 230]);
  assert.deepEqual(routes.get("r-c")!.branches, [corner]);
  assert.equal(routes.get("d-r")!.branches!.length, 2); // where c's leaves it, and where e's does
});

test("a wire between two physical ports that have more wires has its dots at both ends", () => {
  const circuit = lookup({
    a: { at: [0, 0], ...both("p", 96, 26, "right") },
    b: { at: [400, 0], ...both("p", -4, 26, "left") },
    c: { at: [400, 200], ...both("p", -4, 26, "left") },
    d: { at: [0, 200], ...both("p", 96, 26, "right") },
  });
  const net = (s: string, t: string) => ({ ...wire(s, t, { kind: "net-20" }), sourceHandle: "p", targetHandle: "p" });
  const routes = routeCanvasWires(circuit, [net("a", "b"), net("a", "c"), net("d", "b")]);
  const dots = routes.get("a-b")!.branches!;
  assert.equal(dots.length, 2, `${JSON.stringify(dots)}`);
  assert.ok(routes.get("a-c")!.branches!.length > 0);
  assert.ok(routes.get("d-b")!.branches!.length > 0);
});

test("a port beside the trunk, facing across it, is reached from the trunk itself, not from a line 1 px off", () => {
  // the top port's centre is at x = 201, the trunk halfway from r's port (100) to c's (300) would be at 200
  const circuit = lookup({
    r: { at: [0, 100], ...both("n", 96, 26, "right") },
    c: { at: [300, 200], ...both("p", -4, 26, "left") },
    g: { at: [151, 330], ...both("p", 46, -4, "top") },
  });
  const net = (s: string, sh: string, t: string, th: string) => ({
    ...wire(s, t, { kind: "net-12" }),
    sourceHandle: sh,
    targetHandle: th,
  });
  const routes = routeCanvasWires(circuit, [net("r", "n", "c", "p"), net("g", "p", "r", "n")]);
  const turn = (id: string) => routes.get(id)!.points.find(([x, y]) => x !== 100 && y === 130)![0];
  assert.equal(turn("g-r"), turn("r-c"));
  // and where the side port's wire leaves that line, a dot
  assert.deepEqual(routes.get("r-c")!.branches, [[201, 230]]);
});

test("in a gap with no room for two stubs a wire turns in the middle of it, between parts side by side or one above the other", () => {
  const side = lookup({ a: { at: [0, 0], source: [out] }, b: { at: [124, 90], target: [into] } });
  assert.deepEqual(routeCanvasWires(side, [wire("a", "b")]).get("a-b")!.points, [
    [100, 30],
    [112, 30],
    [112, 120],
    [124, 120],
  ]);
  // and both parts mirrored, the wire leaving to the left
  const mirrored = lookup({
    a: { at: [124, 0], source: [{ ...out, x: -4, position: "left" }] },
    b: { at: [0, 90], target: [{ ...into, x: 96, position: "right" }] },
  });
  assert.deepEqual(routeCanvasWires(mirrored, [wire("a", "b")]).get("a-b")!.points, [
    [124, 30],
    [112, 30],
    [112, 120],
    [100, 120],
  ]);
  const down = { id: "out", x: 46, y: 56, position: "bottom" };
  const top = { id: "in", x: 46, y: -4, position: "top" };
  const stacked = lookup({ a: { at: [0, 0], source: [down] }, b: { at: [200, 84], target: [top] } });
  assert.deepEqual(routeCanvasWires(stacked, [wire("a", "b")]).get("a-b")!.points, [
    [50, 60],
    [50, 72],
    [250, 72],
    [250, 84],
  ]);
});

test("two ports' lines that turn in one narrow gap run beside each other, clear of both sides", () => {
  const four = lookup({
    a: { at: [0, 0], source: [out] },
    b: { at: [0, 100], source: [out] },
    c: { at: [124, 0], target: [into] },
    d: { at: [124, 100], target: [into] },
  });
  const routes = routeCanvasWires(four, [wire("a", "d"), wire("b", "c")]);
  const uprights = ["a-d", "b-c"].map((id) => {
    const { points } = routes.get(id)!;
    assert.equal(points.length, 4, `${id}: ${JSON.stringify(points)}`);
    return points[1][0];
  });
  assert.ok(Math.abs(uprights[0] - uprights[1]) >= 4, `${uprights}`);
  assert.ok(
    uprights.every((x) => x > 104 && x < 120),
    `${uprights}`,
  );
});

test("a loop parts from its port's other wire in the middle of a narrow gap, at a dot", () => {
  const three = lookup({
    sum: { at: [0, 0], target: [into] },
    plant: { at: [200, 0], source: [out] },
    graph: { at: [324, 0], target: [into] },
  });
  const routes = routeCanvasWires(three, [wire("plant", "graph"), wire("plant", "sum")]);
  assert.deepEqual(routes.get("plant-sum")!.points[1], [312, 30]);
  assert.deepEqual(routes.get("plant-graph")!.branches, [[312, 30]]);
  assert.deepEqual(routes.get("plant-sum")!.branches, [[312, 30]]);
});

test("where saved bends part two wires right at a port, the dot stands beside the port, on the piece they share", () => {
  const three = lookup({
    sum: { at: [0, 0], target: [into] },
    plant: { at: [200, 0], source: [out] },
    graph: { at: [324, 0], target: [into] },
  });
  const routes = routeCanvasWires(three, [
    wire("plant", "graph"),
    wire("plant", "sum", {
      bends: [
        [324, 30],
        [324, 100],
        [-24, 100],
        [-24, 30],
      ],
    }),
  ]);
  assert.deepEqual(routes.get("plant-graph")!.branches, [[314, 30]]);
  assert.deepEqual(routes.get("plant-sum")!.branches, [[314, 30]]);
});

/** A wire between the physical ports `p` of two parts. */
const between = (s: string, t: string) => ({ ...wire(s, t, { kind: "net-12" }), sourceHandle: "p", targetHandle: "p" });

test("a wire that would run on another's line again after leaving it shares it from the port instead", () => {
  // led on their own, these two made a closed box, and one of its two joins had no dot
  const circuit = lookup({
    a: { at: [660, 316], ...both("p", 96, 26, "right") },
    c: { at: [692, 150], ...both("p", -4, 26, "left") },
    d: { at: [692, 16], ...both("p", -4, 26, "left") },
  });
  const routes = routeCanvasWires(circuit, [between("d", "a"), between("a", "c")]);
  assert.deepEqual(routes.get("d-a")!.points, [
    [692, 46],
    [676, 46],
    [676, 263],
    [776, 263],
    [776, 346],
    [760, 346],
  ]);
  assert.deepEqual(routes.get("d-a")!.branches, [[676, 180]]);
  assert.deepEqual(routes.get("a-c")!.branches, [[676, 180]]);
});

/** A route as its steps of 1 px, each written the same from either end. */
const steps = (points: [number, number][]) =>
  points.slice(1).flatMap(([x, y], i) => {
    const [px, py] = points[i];
    const [dx, dy] = [Math.sign(x - px), Math.sign(y - py)];
    return Array.from({ length: Math.abs(x - px) + Math.abs(y - py) }, (_, k) => {
      const [ax, ay] = [px + dx * k, py + dy * k];
      return `${Math.min(ax, ax + dx)},${Math.min(ay, ay + dy)},${dx ? "h" : "v"}`;
    });
  });

test("wherever the parts stand, the wires of a port part once, and every place three ways meet has its dot", () => {
  let seed = 11;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const sides = { left: [-4, 26], right: [96, 26], top: [46, -4], bottom: [46, 56] } as const;
  const names = Object.keys(sides) as (keyof typeof sides)[];
  for (let layout = 0; layout < 400; layout++) {
    const taken = new Set<string>();
    const parts: Parameters<typeof lookup>[0] = {};
    for (let i = 0; i < 4; ) {
      const cell = [rnd(4), rnd(4)];
      if (taken.has(`${cell}`)) continue;
      taken.add(`${cell}`);
      const side = names[rnd(4)];
      parts[`n${i++}`] = {
        at: [cell[0] * 220 + rnd(3) * 16, cell[1] * 150 + rnd(3) * 16],
        ...both("p", sides[side][0], sides[side][1], side),
      };
    }
    // three wires at n0's port, each naming it first or second
    const wires = ["n1", "n2", "n3"].map((n) => (rnd(2) ? between(n, "n0") : between("n0", n)));
    const routes = routeCanvasWires(lookup(parts), wires);
    const drawn = wires.map((w) => {
      const { points } = routes.get(w.id)!;
      return steps(w.source === "n0" ? points : [...points].reverse());
    });
    for (const [i, a] of drawn.entries())
      for (const b of drawn.slice(i + 1)) {
        let together = 0;
        while (together < a.length && a[together] === b[together]) together++;
        const apart = new Set(b.slice(together));
        assert.ok(!a.slice(together).some((s) => apart.has(s)), `layout ${layout}: two wires meet again`);
      }
    const all = new Set(drawn.flat());
    const dots = wires.flatMap((w) => routes.get(w.id)!.branches ?? []);
    for (const [x, y] of wires.flatMap((w) => routes.get(w.id)!.points)) {
      const ways = [`${x},${y},h`, `${x - 1},${y},h`, `${x},${y},v`, `${x},${y - 1},v`].filter((s) => all.has(s));
      if (ways.length >= 3)
        assert.ok(
          dots.some(([dx, dy]) => Math.abs(dx - x) + Math.abs(dy - y) < 6),
          `layout ${layout}: no dot at ${x},${y}`,
        );
    }
  }
});

test("two elements of one array port don't look joined", () => {
  const circuit = lookup({
    r: { at: [0, 100], ...both("p", 96, 26, "right") },
    x: { at: [300, 0], ...both("p", -4, 26, "left") },
    y: { at: [300, 200], ...both("p", -4, 26, "left") },
  });
  const [toX, toY] = [between("r", "x"), between("r", "y")];
  // each leaves the port beside the other, and no dot says they meet
  const apart = routeCanvasWires(circuit, [
    { ...toX, sourceName: "R[1]" },
    { ...toY, sourceName: "R[2]" },
  ]);
  assert.deepEqual(apart.get("r-x")!.points[0], [100, 130]);
  assert.deepEqual(apart.get("r-y")!.points[0], [100, 135]);
  assert.equal(apart.get("r-x")!.branches, undefined);
  assert.equal(apart.get("r-y")!.branches, undefined);
  // the wires of one element are one line, whichever end of each names it
  const one = routeCanvasWires(circuit, [
    { ...toX, sourceName: "R[1]" },
    { ...between("y", "r"), targetName: "R[1]" },
  ]);
  assert.deepEqual(one.get("r-x")!.points[0], [100, 130]);
  assert.deepEqual(one.get("y-r")!.points.at(-1), [100, 130]);
  assert.deepEqual(one.get("r-x")!.branches, [[200, 130]]);
  assert.deepEqual(one.get("y-r")!.branches, [[200, 130]]);
  // and a new name is a new route
  const cache = routeCache();
  cache.routes(circuit, [toX, toY], "one place");
  cache.routes(circuit, [{ ...toX, sourceName: "R[1]" }, toY], "one place");
  assert.equal(cache.passes, 2);
});

type Points = [number, number][];
/** How far `p` is from the run from `a` to `b`, along and across. */
const off = ([x, y]: [number, number], a: [number, number], b: [number, number]) =>
  Math.max(Math.min(a[0], b[0]) - x, x - Math.max(a[0], b[0]), 0) +
  Math.max(Math.min(a[1], b[1]) - y, y - Math.max(a[1], b[1]), 0);
/** Every px of `a` that runs closer than `near` px beside a run of `b`; a lone px is where the two cross. */
const beside = (a: Points, b: Points, near: number) =>
  a.slice(1).flatMap((q, i) =>
    b.slice(1).flatMap((s, j) => {
      const [p, r] = [a[i], b[j]];
      const k = p[1] === q[1] ? 0 : 1;
      if (r[1 - k] !== s[1 - k] || Math.abs(p[1 - k] - r[1 - k]) >= near) return [];
      const from = Math.max(Math.min(p[k], q[k]), Math.min(r[k], s[k]));
      const to = Math.min(Math.max(p[k], q[k]), Math.max(r[k], s[k]));
      return Array.from({ length: to - from > 1 ? Math.ceil(to - from) : 0 }, (_, n): [number, number] =>
        k === 0 ? [from + n + 0.5, p[1]] : [p[0], from + n + 0.5],
      );
    }),
  );
/** Do the wires of two names read as two: no line of one on the other's, and no dot, but within `reach` of `ports`? */
function twoWires(
  routes: ReturnType<typeof routeCanvasWires>,
  [a, b]: [string, string],
  ports: [number, number][],
  reach: number,
  what = "",
  near = 4,
) {
  const [one, two] = [routes.get(a)!, routes.get(b)!];
  const far = (p: [number, number]) => ports.every(([x, y]) => Math.abs(p[0] - x) + Math.abs(p[1] - y) > reach);
  const shared = beside(one.points, two.points, near).filter(far);
  assert.equal(shared.length, 0, `${what} ${a} and ${b} run as one at ${shared[0]}`);
  for (const [x, other] of [
    [one, two],
    [two, one],
  ])
    for (const dot of x.branches ?? [])
      assert.ok(
        other.points.slice(1).every((q, i) => off(dot, other.points[i], q) >= 4),
        `${what} a dot of ${x.id} at ${dot} lies on ${other.id}`,
      );
}

test("the wires of two elements of an array port never run on each other, nor lies a dot of one on the other", () => {
  const circuit = lookup({
    r: { at: [0, 200], ...both("p", 96, 26, "right") },
    b0: { at: [500, 0], ...both("p", -4, 26, "left") },
    b1: { at: [300, 200], ...both("p", -4, 26, "left") },
    b2: { at: [500, 300], ...both("p", -4, 26, "left") },
  });
  const of = (to: string, sourceName: string) => ({ ...between("r", to), sourceName });
  // R[2]'s wire ran 88 px along R[1]'s line, which read as one wire with a branch
  const two = routeCanvasWires(circuit, [of("b0", "R[1]"), of("b1", "R[2]")]);
  twoWires(two, ["r-b0", "r-b1"], [[100, 230]], 16);
  // and R[1]'s dot lay on R[2]'s line
  const three = routeCanvasWires(circuit, [of("b2", "R[1]"), of("b0", "R[1]"), of("b1", "R[2]")]);
  assert.equal(three.get("r-b0")!.branches!.length, 1);
  for (const id of ["r-b0", "r-b2"]) twoWires(three, [id, "r-b1"], [[100, 230]], 16);
});

test("the members of a bus turn off their port one after another, each on a line of its own", () => {
  for (const members of [2, 3, 8, 17]) {
    const parts: Parameters<typeof lookup>[0] = { a: { at: [0, 200], ...both("p", 96, 26, "right") } };
    const wires = Array.from({ length: members }, (_, i) => {
      parts[`b${i}`] = { at: [400, i * 100], ...both("p", -4, 26, "left") };
      return { ...between("a", `b${i}`), sourceName: `v[${i + 1}]` };
    });
    const routes = routeCanvasWires(lookup(parts), wires);
    // so many leave the port a pixel or two apart: side by side only until each has turned, 4 px after the last (and
    // their lanes are up to 8 px off the port's middle, from which this is measured)
    const reach = members < 6 ? 16 : 16 + 4 * (members - 1) + 8;
    for (const [i, a] of wires.entries())
      for (const b of wires.slice(i + 1)) {
        twoWires(routes, [a.id, b.id], [[100, 230]], reach, `${members} members:`);
        twoWires(routes, [a.id, b.id], [[100, 230]], 16, `${members} members:`, 1);
      }
  }
});

/** Random canvases of four parts, each with one physical port on any side, three wires at the first one's. */
function* canvases(seed: number, count: number) {
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const sides = { left: [-4, 26], right: [96, 26], top: [46, -4], bottom: [46, 56] } as const;
  const names = Object.keys(sides) as (keyof typeof sides)[];
  for (let n = 0; n < count; n++) {
    const taken = new Set<string>();
    const parts: Parameters<typeof lookup>[0] = {};
    for (let i = 0; i < 4; ) {
      const cell = [rnd(4), rnd(4)];
      if (taken.has(`${cell}`)) continue;
      taken.add(`${cell}`);
      const side = names[rnd(4)];
      parts[`n${i++}`] = {
        at: [cell[0] * 220 + rnd(3) * 16, cell[1] * 150 + rnd(3) * 16],
        ...both("p", sides[side][0], sides[side][1], side),
      };
    }
    // of which one is of R[1], one of R[2] and the third of either
    const elements = ["R[1]", "R[2]", `R[${1 + rnd(2)}]`];
    const wires = ["n1", "n2", "n3"].map((other, i) =>
      rnd(2)
        ? { ...between(other, "n0"), targetName: elements[i] }
        : { ...between("n0", other), sourceName: elements[i] },
    );
    yield { n, parts, wires, elements };
  }
}

test("wherever the parts stand, the wires of two elements read as two", () => {
  for (const { n, parts, wires, elements } of canvases(5, 600)) {
    const routes = routeCanvasWires(lookup(parts), wires);
    const ends = wires.map((w) => routes.get(w.id)!.points.at(w.source === "n0" ? 0 : -1)!);
    for (const [i, a] of wires.entries())
      for (const [j, b] of wires.entries())
        if (i < j && elements[i] !== elements[j]) {
          // the port's short piece, where they leave it side by side
          const at = ends[i];
          twoWires(routes, [a.id, b.id], [[at[0], at[1]]], 16 + 5, `layout ${n}:`);
        }
  }
});

/** A bus of `members` from `a` to `b`, and a third part `m` beside its way. */
function busToBus(members: number, b: [number, number], m: [number, number]) {
  const parts = {
    a: { at: [0, 332] as [number, number], ...both("p", 96, 26, "right") },
    b: { at: b, ...both("p", -4, 26, "left") },
    m: { at: m, ...both("p", -4, 26, "left") },
  };
  const wires = Array.from({ length: members }, (_, i) => ({
    ...between("a", "b"),
    id: `v${i + 1}`,
    sourceName: `v[${i + 1}]`,
    targetName: `w[${i + 1}]`,
  }));
  const routes = routeCanvasWires(lookup(parts), wires);
  // side by side only where they leave a port
  const ports: [number, number][] = [
    [100, 362],
    [b[0], b[1] + 30],
  ];
  const reach = (members < 6 ? 16 : 16 + 4 * (members - 1)) + 8;
  for (const [i, one] of wires.entries())
    for (const two of wires.slice(i + 1)) twoWires(routes, [one.id, two.id], ports, reach, `b at ${b}, m at ${m}:`);
}

test("a line moved aside lands on no other name's, also not on one that moves after it", () => {
  busToBus(4, [692, 326], [430, 262]);
  busToBus(4, [692, 332], [330, 300]);
  // one element's line, moved off the plain wire's, came to lie on the other element's
  const circuit = lookup({
    n0: { at: [440, 300], ...both("p", 96, 26, "right") },
    n1: { at: [660, 482], ...both("p", -4, 26, "left") },
    n2: { at: [660, 150], ...both("p", -4, 26, "left") },
    n3: { at: [692, 300], ...both("p", -4, 26, "left") },
  });
  const routes = routeCanvasWires(circuit, [
    { ...between("n1", "n0"), targetName: "R[1]" },
    { ...between("n2", "n0"), targetName: "R[2]" },
    between("n0", "n3"),
  ]);
  twoWires(routes, ["n1-n0", "n2-n0"], [[540, 330]], 16 + 5);
});

test("two names get a line each, also where one of them can only have it with a ring", () => {
  type Side = "left" | "top" | "bottom";
  const ports = { left: [-4, 26], top: [46, -4], bottom: [46, 56] };
  const part = (x: number, y: number, side: Side) => ({
    at: [x, y] as [number, number],
    ...both("p", ports[side][0], ports[side][1], side),
  });
  const one = (to: string, name: string) => ({ ...between("n0", to), sourceName: name });
  const other = (from: string, name: string) => ({ ...between(from, "n0"), targetName: name });
  for (const { parts, wires, port } of [
    {
      parts: {
        n0: part(472, 0, "left"),
        n1: part(32, 32, "top"),
        n2: part(456, 300, "bottom"),
        n3: part(0, 300, "bottom"),
      },
      wires: [one("n1", "R[1]"), other("n2", "R[2]"), one("n3", "R[1]")],
      port: [472, 30] as [number, number],
    },
    {
      parts: {
        n0: part(472, 16, "left"),
        n1: part(252, 0, "left"),
        n2: part(660, 150, "bottom"),
        n3: part(456, 182, "bottom"),
        n4: part(220, 316, "top"),
      },
      wires: [other("n1", "R[1]"), other("n2", "R[2]"), one("n3", "R[1]"), other("n4", "R[2]")],
      port: [472, 46] as [number, number],
    },
  ]) {
    const routes = routeCanvasWires(lookup(parts), wires);
    const element = (w: { sourceName?: string; targetName?: string }) => w.sourceName ?? w.targetName;
    for (const a of wires)
      for (const b of wires)
        if (element(a) === "R[1]" && element(b) === "R[2]") twoWires(routes, [a.id, b.id], [port], 16 + 5);
  }
});

test("a line moved aside closes no ring with its own element's lines", () => {
  const down = both("p", 46, 56, "bottom");
  const circuit = lookup({
    n0: { at: [32, 482], ...down },
    n1: { at: [692, 150], ...both("p", 96, 26, "right") },
    n2: { at: [692, 32], ...down },
    n3: { at: [32, 32], ...down },
  });
  const routes = routeCanvasWires(circuit, [
    { ...between("n0", "n1"), sourceName: "R[1]" },
    { ...between("n2", "n0"), targetName: "R[2]" },
    { ...between("n0", "n3"), sourceName: "R[2]" },
  ]);
  // the two wires of R[2] part once
  const dots = ["n2-n0", "n0-n3"].flatMap((id) => routes.get(id)!.branches ?? []);
  assert.equal(new Set(dots.map(String)).size, 1, JSON.stringify(dots));
});

test("wherever a part stands beside a bus, its members read as so many lines", () => {
  for (const members of [4, 8]) {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let n = 0; n < 200; n++) busToBus(members, [692, 150 + rnd(20) * 16], [220 + rnd(8) * 30, 150 + rnd(20) * 16]);
  }
});

test("no wire runs on along its own line the way it came", () => {
  // the output below its block, two inputs below theirs and one on the side
  const below = { id: "out", x: 46, y: 56, position: "bottom" };
  const circuit = lookup({
    n0: { at: [472, 150], source: [below] },
    n1: { at: [32, 482], target: [{ ...below, id: "in" }] },
    n2: { at: [16, 182], target: [{ ...into, x: 96, position: "right" }] },
    n3: { at: [456, 450], target: [{ ...below, id: "in" }] },
  });
  for (const route of routeCanvasWires(circuit, [wire("n0", "n1"), wire("n0", "n2"), wire("n0", "n3")]).values())
    for (const [i, c] of route.points.slice(2).entries()) {
      const [a, b] = [route.points[i], route.points[i + 1]];
      assert.ok((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) >= 0, `${route.id} turns back at ${b}`);
    }
});

/** Parts with a signal input and output, the input on the left unless `turned`. */
const blocks = (at: Record<string, [number, number]>, turned: string[] = []) =>
  lookup(
    Object.fromEntries(
      Object.entries(at).map(([id, where]) => [
        id,
        turned.includes(id)
          ? {
              at: where,
              source: [{ ...out, x: -4, position: "left" }],
              target: [{ ...into, x: 96, position: "right" }],
            }
          : { at: where, source: [out], target: [into] },
      ]),
    ),
  );

/** Random block diagrams: half the blocks mirrored, one output feeding most inputs, its own block's too. */
function* diagrams(seed: number, count: number) {
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let n = 0; n < count; n++) {
    const taken = new Set<string>();
    const at: Record<string, [number, number]> = {};
    const turned: string[] = [];
    const size = 3 + rnd(4);
    while (Object.keys(at).length < size) {
      const cell = [rnd(4), rnd(4)];
      if (taken.has(`${cell}`)) continue;
      taken.add(`${cell}`);
      const id = `n${Object.keys(at).length}`;
      at[id] = [cell[0] * 220 + rnd(3) * 16, cell[1] * 150 + rnd(3) * 16];
      if (rnd(2)) turned.push(id);
    }
    const most = `n${rnd(size)}`;
    const wires = Object.keys(at)
      .filter((id) => id === most || rnd(3))
      .map((id) => wire(most, id));
    yield { n, at, turned, wires };
  }
}

test("no tree, and no line moved aside, goes under a part that the wire's own route keeps out of", () => {
  for (const { n, at, turned, wires } of diagrams(23, 1000)) {
    const parts = blocks(at, turned);
    const obstacles = Object.entries(at).map(([id, [x, y]]) => ({ id, x, y, width: 100, height: 60 }));
    const under = underParts(obstacles);
    // each routed as if it were the only one, then joined and kept apart as the canvas does
    const alone = wires.map((w) => ({
      id: w.id,
      ports: [`${w.source}>`, `${w.target}<`] as const,
      handles: [`${w.source}>`, `${w.target}<`] as const,
      points: routeCanvasWires(parts, [w]).get(w.id)!.points,
    }));
    const tree = joinNets(alone, obstacles);
    const joined = alone.map((w) => ({ ...w, points: tree.get(w.id) ?? w.points }));
    const apart = keepApart(joined, obstacles, 16);
    for (const [i, w] of joined.entries()) {
      const had = under(alone[i].points);
      for (const part of under(apart.get(w.id) ?? w.points)) assert.ok(had.includes(part), `layout ${n}: ${w.id}`);
    }
  }
});

test("the wires of one output close no box that a dot stands at each corner of", () => {
  const circuit = blocks({ n0: [660, 450], n2: [252, 332], n3: [660, 150], n4: [472, 466], n5: [236, 0] });
  const wires = [wire("n2", "n0"), wire("n0", "n3"), wire("n2", "n4"), wire("n2", "n5")];
  const routes = routeCanvasWires(circuit, wires);
  const drawn = wires.filter((w) => w.source === "n2").map((w) => routes.get(w.id)!.points);
  // where its lines turn or end, and the stretches between those places (lines that only cross don't meet there)
  const places = new Map(drawn.flat().map((p) => [`${p}`, p]));
  const stretches = new Set(
    drawn.flatMap((points) =>
      points.slice(1).flatMap((b, i) => {
        const on = [...places.values()]
          .filter((p) => off(p, points[i], b) === 0)
          .sort(([x, y], [u, v]) => x - u || y - v);
        return on.slice(1).map((p, j) => `${on[j]}|${p}`);
      }),
    ),
  );
  // a tree has one place more than it has stretches
  assert.equal(places.size, stretches.size + 1);
});

test("a wire from a block to itself goes round it, also where another of its wires would lead it through", () => {
  // the middle one is mirrored: its output on the left, its input on the right
  const circuit = blocks({ n0: [456, 300], n1: [660, 466], n2: [472, 466] }, ["n2"]);
  const routes = routeCanvasWires(circuit, [wire("n2", "n1"), wire("n2", "n2")]);
  const { points } = routes.get("n2-n2")!;
  const through = points.slice(1).some((b, i) => {
    const a = points[i];
    return Math.max(a[0], b[0]) > 473 && Math.min(a[0], b[0]) < 571 && a[1] === b[1] && a[1] > 467 && a[1] < 525;
  });
  // out of one side and into the other, never from one to the other across the block
  assert.ok(!through || points.length > 3, JSON.stringify(points));
  assert.ok(Math.min(...points.map(([, y]) => y)) < 466, JSON.stringify(points));
});

test("a signal wire has a direction; a net wire has none", () => {
  assert.equal(noDirection("net-12"), true);
  assert.equal(noDirection("net-12d"), true);
  assert.equal(noDirection("signal"), false);
  assert.equal(noDirection(undefined), false);
});

test("moving a wire's end anchors the other end", () => {
  const w = { id: "w", source: "sine", sourceHandle: "y", target: "scope", targetHandle: "a" };
  assert.deepEqual(reconnectAnchor(w, "target"), { nodeId: "sine", handleId: "y", type: "source" });
  assert.deepEqual(reconnectAnchor(w, "source"), { nodeId: "scope", handleId: "a", type: "target" });
  assert.deepEqual(reconnectAnchor({ ...w, sourceHandle: undefined }, "target"), {
    nodeId: "sine",
    handleId: null,
    type: "source",
  });
});

test("a branch starts at a signal's output; of a wire with no direction, at the nearer port", () => {
  const points: [number, number][] = [
    [0, 0],
    [200, 0],
  ];
  const atOutput = { nodeId: "a", handleId: "out", type: "source" };
  assert.deepEqual(branchAnchor(wire("a", "b"), points, [190, 0]), atOutput);
  assert.deepEqual(branchAnchor(wire("a", "b", { kind: "net-12" }), points, [190, 0]), {
    nodeId: "b",
    handleId: "in",
    type: "source",
  });
  assert.deepEqual(branchAnchor(wire("a", "b", { kind: "net-12" }), points, [40, 0]), atOutput);
});

test("a port that is a source and a target square in one place has no direction", () => {
  const node = lookup({
    a: {
      at: [0, 0],
      source: [{ id: "x", x: 96, y: 26, position: "right" }],
      target: [{ id: "x", x: -4, y: 26, position: "left" }],
    },
    b: { at: [300, 0], ...both("p", -4, 26, "left") },
  });
  assert.equal(bothWays(node.get("b"), "p"), true);
  assert.equal(bothWays(node.get("a"), "x"), false); // an input and an output of one name
  assert.equal(bothWays(undefined, "p"), false);
});

// Opening a canvas of 200 blocks took minutes: every render, and every one of the 200 measures of a block's ports,
// worked every route out again. What is counted is the routes worked out, never the time they took.
test("routes are worked out again only when the wires or the geometry changed", () => {
  const nodes = new Map() as never;
  // biome-ignore lint/correctness/useYield: a pass of no steps
  function* route() {
    return new Map();
  }
  const cache = routeCache(route as never);
  // the wires shown are a new array, with new wire objects, on every render
  const wires = () => [wire("a", "b"), wire("b", "c")];
  const first = cache.routes(nodes, wires(), "a@0,0");
  for (let i = 0; i < 50; i++) assert.equal(cache.routes(nodes, wires(), "a@0,0"), first);
  assert.equal(cache.passes, 1);
  cache.routes(nodes, wires(), "a@10,0");
  assert.equal(cache.passes, 2, "a part moved");
  cache.routes(nodes, [wire("a", "b")], "a@10,0");
  assert.equal(cache.passes, 3, "a wire gone");
  cache.routes(nodes, [wire("a", "b", { bends: [[5, 5]] })], "a@10,0");
  assert.equal(cache.passes, 4, "a wire bent");
  cache.routes(nodes, [wire("a", "b", { bends: [[5, 5]], color: "red", look: "lit" })], "a@10,0");
  assert.equal(cache.passes, 4, "a wire's look is no change of its route");
});

/** Parts in a row, 200 apart, each moved down by what `down` says. */
const inRow = (names: string, down: Record<string, number> = {}) =>
  lookup(
    Object.fromEntries(
      [...names].map((id, i) => [id, { at: [200 * i, down[id] ?? 0], source: [out], target: [into] }]),
    ) as Parameters<typeof lookup>[0],
  );
/** A wire from each part of a row to the next. */
const chain = (names: string) => [...names].slice(1).map((to, i) => wire(names[i]!, to));

/** A cache on a clock of its own, whose passes take `ms`: the wires each was given, and what waits. */
function timed(ms: number) {
  const clock = { now: 0 };
  const passes: string[][] = [];
  const waiting: { again: () => void; ms: number }[] = [];
  const cache = routeCache(
    function* (_, wires) {
      passes.push(wires.map((w) => w.id));
      clock.now += ms;
      // a step a wire, as the router has it: all of the time goes into the first
      for (const _ of wires) yield;
      const route = { kind: "forward", path: "", labelX: 0, labelY: 0 } as const;
      return new Map(
        wires.map((w) => [w.id, { ...route, id: w.id, points: [[0, passes.length]] as [number, number][] }]),
      );
    },
    (again, after) => waiting.push({ again, ms: after }),
    () => clock.now,
  );
  return { cache, clock, passes, waiting };
}

test("where a pass fits a frame, every change routes every wire, however many there are", () => {
  const { cache, passes, waiting } = timed(8);
  const names = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-.:;<=>?@^_";
  for (let i = 0; i <= 30; i++) cache.routes(inRow(names, { a: i }), chain(names), String(i));
  assert.equal(passes.length, 31);
  assert.ok(passes.every((wires) => wires.length === names.length - 1));
  assert.equal(waiting.length, 0);
});

test("where a pass is too slow for a frame, a move routes the wires at what moved, and all of them at rest", () => {
  const { cache, clock, passes, waiting } = timed(9);
  const names = "abcdefghi";
  const wires = chain(names);
  let asked = 0;
  const ask = (down: Record<string, number>, held = false) =>
    cache.routes(inRow(names, down), wires, JSON.stringify(down), () => asked++, false, undefined, held);
  const open = ask({});
  clock.now += 1000;

  const moved = ask({ i: 10 });
  assert.deepEqual(passes.at(-1), ["h-i"]);
  assert.equal(moved.get("a-b"), open.get("a-b"), "a wire elsewhere stays as it was");
  assert.notEqual(moved.get("h-i"), open.get("h-i"));
  assert.deepEqual([...moved.keys()].sort(), [...open.keys()].sort());
  /** The oldest of what waits, run. */
  let ran = 0;
  const step = () => waiting[ran++]!.again();
  // every part that moved since all were routed, not only the last; a move among the steps starts the wait anew
  step();
  step();
  ask({ i: 10, a: 10 });
  assert.deepEqual(passes.at(-1), ["a-b", "h-i"]);
  step();
  step();
  step();
  assert.equal(asked, 0, "two steps of 50 ms without a move since: not still long enough");
  step();
  assert.equal(asked, 1);
  assert.equal(ran, waiting.length, "nothing more waits");
  assert.ok(waiting.every((w) => w.ms === 50));
  const meanwhile = ask({ i: 10, a: 10 });
  assert.equal(passes.length, 3, "the pass over every wire starts in a task of its own");
  while (ran < waiting.length) step();
  assert.equal(passes.at(-1)!.length, 8);
  assert.equal(asked, 2);
  const rest = ask({ i: 10, a: 10 });
  assert.notEqual(rest, meanwhile);
  assert.equal(ask({ i: 10, a: 10 }), rest);
  assert.equal(passes.length, 4);
});

/** A cache on a clock of its own whose passes take `each` ms a wire, over a row of parts; its slices run one by one. */
function sliced(each: number, names = "abcdefghi") {
  const clock = { now: 0 };
  const tasks: (() => void)[] = [];
  let passes = 0;
  let asked = 0;
  let ran = 0;
  const cache = routeCache(
    function* (_, wires) {
      const pass = ++passes;
      for (const _ of wires) {
        clock.now += each;
        yield;
      }
      const route = { kind: "forward", path: "", labelX: 0, labelY: 0 } as const;
      return new Map(wires.map((w) => [w.id, { ...route, id: w.id, points: [[0, pass]] as [number, number][] }]));
    },
    // the steps of the wait for parts to lie still are not slices: they are left out
    (again, ms) => void (ms === 0 && tasks.push(again)),
    () => clock.now,
  );
  const wires = chain(names);
  const ask = (y: number, held = false) =>
    cache.routes(inRow(names, { i: y }), wires, String(y), () => asked++, false, undefined, held);
  return {
    cache,
    clock,
    ask,
    asked: () => asked,
    waiting: () => tasks.length - ran,
    slice: () => tasks[ran++]!(),
    drain() {
      while (ran < tasks.length) tasks[ran++]!();
    },
  };
}
/** Which pass drew each wire. */
const drawnBy = (routes: ReadonlyMap<string, { points: [number, number][] }>) =>
  Object.fromEntries([...routes].map(([id, r]) => [id, r.points[0]![1]]));

test("a part let go has its wires routed in that render, then every wire a slice a task, all swapped at the end", () => {
  // 3 ms a wire: the pass over the 8 takes three slices
  const { cache, ask, asked, waiting, slice } = sliced(3);
  ask(0);
  ask(10, true);
  const released = ask(10);
  const meanwhile = { "a-b": 1, "b-c": 1, "c-d": 1, "d-e": 1, "e-f": 1, "f-g": 1, "g-h": 1, "h-i": 2 };
  assert.deepEqual(drawnBy(released), meanwhile, "as the drag drew them");
  assert.equal(cache.passes, 2, "no pass over every wire in that render");
  for (let i = 0; i < 2; i++) {
    assert.equal(waiting(), 1);
    slice();
    assert.equal(asked(), 0);
    assert.equal(ask(10), released, "none of them is swapped before all are routed");
  }
  slice();
  assert.equal(asked(), 1);
  assert.equal(waiting(), 0);
  assert.deepEqual(new Set(Object.values(drawnBy(ask(10)))), new Set([3]));
  assert.equal(cache.passes, 3);
});

test("a move drops the pass under way, and the pass after it draws every wire", () => {
  const { cache, ask, asked, drain, slice } = sliced(3);
  ask(0);
  ask(10, true);
  ask(10);
  slice();
  const moved = ask(20, true);
  drain();
  assert.equal(asked(), 0, "the old pass comes to nothing");
  assert.equal(ask(20, true), moved);
  assert.equal(cache.passes, 3);
  ask(20);
  drain();
  assert.equal(asked(), 1);
  assert.equal(new Set(Object.values(drawnBy(ask(20)))).size, 1);
});

test("finish runs a pass under way to its end, for what reads a route and not the screen", () => {
  const { cache, ask, asked, drain, slice } = sliced(3);
  ask(0);
  assert.equal(cache.finish(), undefined, "nothing under way");
  ask(10, true);
  const released = ask(10);
  slice();
  const done = cache.finish()!;
  assert.deepEqual(new Set(Object.values(drawnBy(done))), new Set([3]));
  assert.notEqual(done, released);
  assert.equal(asked(), 1, "and the canvas draws them");
  assert.equal(ask(10), done);
  drain();
  assert.equal(asked(), 1, "the slice that waited has nothing left to do");
  assert.equal(cache.finish(), undefined);
});

test("where most wires are at what is let go, they are left to React Flow until every wire is routed", () => {
  const { clock, ask, drain } = sliced(10, "bi");
  ask(0);
  clock.now += 1000;
  for (const y of [10, 20, 30, 40]) ask(y, true); // three at once, then the fourth waits
  const released = ask(40);
  assert.deepEqual([...released.keys()], []);
  drain();
  assert.deepEqual([...ask(40).keys()], ["b-i"]);
});

test("where a pass fits a frame, the release routes every wire in its render, as any change", () => {
  const { cache, ask, waiting } = sliced(1);
  ask(0);
  ask(10, true);
  const released = ask(20);
  assert.deepEqual(new Set(Object.values(drawnBy(released))), new Set([3]));
  assert.equal(cache.passes, 3);
  assert.equal(waiting(), 0);
});

test("the pass a slice a task draws what one pass over every wire draws", () => {
  const clock = { now: 0 };
  const tasks: (() => void)[] = [];
  // the router itself, its every step 3 ms
  const cache = routeCache(
    function* (...given) {
      const pass = canvasWireSteps(...given);
      let next = pass.next();
      for (; !next.done; next = pass.next()) {
        clock.now += 3;
        yield;
      }
      return next.value;
    },
    (again, ms) => void (ms === 0 && tasks.push(again)),
    () => clock.now,
  );
  const names = "abcdefghijklmnopqrstuvwx";
  const parts = (moved: number) =>
    lookup(
      Object.fromEntries(
        [...names].map((id, i) => [
          id,
          {
            at: [180 * (i % 6) + (id === "h" ? moved : 0), 90 * Math.floor(i / 6) + (id === "h" ? moved : 0)],
            source: [out],
            target: [into],
          },
        ]),
      ) as Parameters<typeof lookup>[0],
    );
  const wires = [
    ...chain(names),
    ...[...names].slice(7).map((to, i) => wire(names[i]!, to, { id: `${names[i]}~${to}` })),
  ];
  let swaps = 0;
  const ask = (moved: number, held: boolean) =>
    cache.routes(parts(moved), wires, String(moved), () => swaps++, false, undefined, held);
  ask(0, false);
  ask(40, true);
  ask(40, false);
  let slices = 0;
  for (; tasks.length; slices++) tasks.shift()!();
  assert.ok(slices > 5, `${slices} slices`);
  assert.equal(swaps, 1);
  assert.deepEqual([...ask(40, false)], [...routeCanvasWires(parts(40), wires)]);
});

test("where most wires are at what moved, a row of changes is routed three times at once, then once a task", () => {
  const { cache, clock, passes, waiting } = timed(100);
  const wires = chain("ab");
  let asked = 0;
  const ask = (y: number) => cache.routes(inRow("ab", { a: y }), wires, String(y), () => asked++);
  ask(0);
  clock.now += 1000;
  ask(1);
  ask(2);
  const first = ask(3);
  assert.equal(passes.length, 4, "after a still moment, three go at once: parts turned have their wires turned");
  for (let y = 4; y <= 200; y++) assert.equal(ask(y), first);
  assert.equal(passes.length, 4, "200 more changes in one task: no pass");
  assert.equal(waiting.length, 1, "asked to look again once");
  waiting[0]!.again();
  assert.equal(asked, 1);
  assert.notEqual(ask(200), first);
  assert.equal(passes.length, 5, "the changes of the task are one pass");
  ask(201);
  assert.equal(passes.length, 5, "the row goes on: it waits");
  waiting[1]!.again();
  ask(201);
  clock.now += 101;
  ask(202);
  assert.equal(passes.length, 7, "still for a moment: at once again");
});

test("a wire that has left a line takes its dot with it, though the wires it left are not routed again", () => {
  let clock = 0;
  const cache = routeCache(
    function* (...given) {
      clock += 20;
      return yield* canvasWireSteps(...given);
    },
    () => {},
    () => clock,
  );
  // a feeds b and c; six other wires elsewhere, so that one of eight moves
  const parts = (c: [number, number]) =>
    lookup({
      a: { at: [0, 100], source: [out] },
      b: { at: [500, 100], target: [into] },
      c: { at: c, target: [into] },
      ...Object.fromEntries(
        [...Array(12).keys()].map((i) => [
          `x${i}`,
          { at: [200 * (i % 6), 600 + 100 * Math.floor(i / 6)], source: [out], target: [into] },
        ]),
      ),
    } as Parameters<typeof lookup>[0]);
  const wires = [wire("a", "b"), wire("a", "c"), ...[0, 1, 2, 3, 4, 5].map((i) => wire(`x${i}`, `x${i + 6}`))];
  const before = cache.routes(parts([500, 300]), wires, "open");
  const dot = before.get("a-b")!.branches!;
  assert.equal(dot.length, 1);
  const after = cache.routes(parts([200, 300]), wires, "moved");
  assert.equal(after.get("a-b")!.points, before.get("a-b")!.points, "a's other wire is not routed again");
  assert.notDeepEqual(after.get("a-b")!.branches, dot);
  assert.deepEqual(after.get("a-b")!.branches, after.get("a-c")!.branches);
});

test("a big canvas opened over another: nothing is routed until its parts are measured, then at once", () => {
  let clock = 0;
  const cache = routeCache(
    // biome-ignore lint/correctness/useYield: a pass of one step
    function* () {
      clock += 100;
      return new Map();
    } as never,
    () => {},
    () => clock,
  );
  const block = (id: string, measured: boolean, hidden = false, x = 0) => [
    id,
    {
      id,
      hidden,
      internals: { positionAbsolute: { x, y: 0 }, handleBounds: measured ? { source: [], target: [] } : undefined },
    },
  ];
  const nodes = (...blocks: unknown[][]) => new Map(blocks as [string, unknown][]) as never;
  // every wire at the one part, so that a move of it is a move of them all
  const flow = (name: string) => Array.from({ length: 80 }, (_, i) => wire(name, `${name}${i}`));
  // a drag in the first canvas has used up what goes at once
  for (let i = 0; i < 10; i++) cache.routes(nodes(block("a", true, false, i)), flow("a"), String(i));
  assert.equal(cache.passes, 3);
  cache.routes(nodes(block("b", false), block("c", true)), flow("b"), "opened");
  assert.equal(cache.passes, 3, "a part is not measured yet, and not shown");
  cache.routes(nodes(block("b", true), block("c", true)), flow("b"), "measured");
  assert.equal(cache.passes, 4, "other wires: at once");
  cache.routes(nodes(block("b", true), block("c", false, true)), flow("b"), "moved");
  assert.equal(cache.passes, 5, "a hidden part is never measured: it holds nothing up");
});

test("a port measured again, a hair off, is not a change of the geometry", () => {
  const a = "g0@220,0,64,78[yright@58.99988806406466,23.999969122805098 uleft@-3.000027931084054,23.999969122805098]";
  const b = "g0@220,0,64,78[yright@59.00003746884686,24.000028674303113 uleft@-3.0000131713631983,24.000028674303113]";
  assert.notEqual(a, b);
  assert.equal(wholePixels(a), wholePixels(b));
  assert.equal(wholePixels(a), "g0@220,0,64,78[yright@59,24 uleft@-3,24]");
  assert.notEqual(wholePixels("g0@220,0,64,78[yright@59.6,24]"), wholePixels(b), "a port a pixel off is");
});
