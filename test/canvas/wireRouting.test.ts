import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  dragSegment,
  nearestOnRoute,
  orthoPoints,
  roundedPolyline,
  routeSteps,
  routeWires,
  scoreWireRoutes,
  simplify,
  squareUp,
  type Obstacle,
  type Point,
  type RouteInput,
} from "../../src/canvas/wireRouting.ts";

const square = (pts: Point[]) => pts.slice(1).every((q, i) => q[0] === pts[i][0] || q[1] === pts[i][1]);

test("a wire between facing ports runs square, out and across", () => {
  assert.deepEqual(orthoPoints([0, 0], "right", [100, 40], "left"), [
    [0, 0],
    [50, 0],
    [50, 40],
    [100, 40],
  ]);
  assert.deepEqual(orthoPoints([0, 0], "right", [100, 0], "left"), [
    [0, 0],
    [100, 0],
  ]);
});

test("ports facing away cross over between them; mixed sides take one corner", () => {
  const back = orthoPoints([100, 0], "right", [0, 60], "left");
  assert.deepEqual(back, [
    [100, 0],
    [116, 0],
    [116, 30],
    [-16, 30],
    [-16, 60],
    [0, 60],
  ]);
  assert.deepEqual(orthoPoints([0, 0], "bottom", [50, 80], "left"), [
    [0, 0],
    [0, 80],
    [50, 80],
  ]);
  for (const [s, t] of [
    ["top", "top"],
    ["right", "right"],
    ["bottom", "top"],
    ["left", "bottom"],
  ] as const)
    assert.ok(square(orthoPoints([10, 20], s, [90, 70], t)), `${s} to ${t} is square`);
});

test("dragging a middle segment moves it across; one at a port keeps the port end", () => {
  const z: Point[] = [
    [0, 0],
    [50, 0],
    [50, 40],
    [100, 40],
  ];
  assert.deepEqual(dragSegment(z, 1, [70, 999]), [
    [0, 0],
    [70, 0],
    [70, 40],
    [100, 40],
  ]);
  const straight: Point[] = [
    [0, 0],
    [100, 0],
  ];
  assert.deepEqual(dragSegment(straight, 0, [50, 30]), [
    [0, 0],
    [0, 30],
    [100, 30],
    [100, 0],
  ]);
  assert.deepEqual(dragSegment(z, 5, [0, 0]), z);
});

test("saved bends square up with ports that moved", () => {
  assert.deepEqual(
    squareUp(
      [100, 103],
      [
        [140, 100],
        [140, 200],
      ],
      [200, 197],
    ),
    [
      [100, 103],
      [140, 103],
      [140, 197],
      [200, 197],
    ],
  );
  assert.deepEqual(squareUp([0, 0], [], [10, 10]), [
    [0, 0],
    [10, 10],
  ]);
  assert.deepEqual(
    simplify([
      [0, 0],
      [0, 0],
      [5, 0],
      [10, 0],
      [10, 5],
    ]),
    [
      [0, 0],
      [10, 0],
      [10, 5],
    ],
  );
});

test("every routed wire is square", () => {
  const routes = routeWires([
    { id: "f", source: "A", target: "B", sx: 100, sy: 100, tx: 300, ty: 50 },
    { id: "s", source: "A", target: "C", sx: 100, sy: 100, tx: 300, ty: 250, step: true },
    { id: "b", source: "C", target: "A", sx: 400, sy: 100, tx: 100, ty: 100 },
  ]);
  for (const r of routes.values()) assert.ok(square(r.points), `${r.id} is square`);
});

test("forward wires route around intermediate block obstacles with clearance", () => {
  const obstacles: Obstacle[] = [
    { id: "A", x: 0, y: 0, width: 100, height: 80 },
    { id: "Mid", x: 200, y: 0, width: 140, height: 80 },
    { id: "C", x: 440, y: 0, width: 100, height: 80 },
  ];
  const wires: RouteInput[] = [
    { id: "w", source: "A", sourceHandle: "out", target: "C", targetHandle: "in", sx: 100, sy: 40, tx: 440, ty: 40 },
  ];
  const routes = routeWires(wires, obstacles);
  const r = routes.get("w")!;
  assert.ok(square(r.points));
  const score = scoreWireRoutes(routes.values(), wires, obstacles);
  assert.equal(score.insideBlocks, 0, "detour must stay outside Mid");
  assert.equal(score.clearanceHits, 0, "detour must clear Mid by at least 8px");
});

test("parallel forward wires between columns get distinct non-overlapping lanes", () => {
  const obstacles: Obstacle[] = [
    { id: "A", x: 0, y: 0, width: 100, height: 100 },
    { id: "Mid", x: 200, y: 0, width: 140, height: 100 },
    { id: "B", x: 440, y: 0, width: 100, height: 100 },
  ];
  const wires: RouteInput[] = [
    // Two wires from different ports on A detouring past Mid to B must not share a detour lane or stem
    { id: "d1", source: "A", sourceHandle: "o1", target: "B", targetHandle: "i1", sx: 100, sy: 30, tx: 440, ty: 30 },
    { id: "d2", source: "A", sourceHandle: "o2", target: "B", targetHandle: "i2", sx: 100, sy: 60, tx: 440, ty: 60 },
    // Two wires in the same vertical corridor between columns must get distinct vertical channels
    { id: "v1", source: "A", sourceHandle: "o3", target: "B", targetHandle: "i3", sx: 100, sy: 130, tx: 300, ty: 180 },
    {
      id: "v2",
      source: "Mid",
      sourceHandle: "o1",
      target: "B",
      targetHandle: "i4",
      sx: 100,
      sy: 190,
      tx: 300,
      ty: 240,
    },
  ];
  const routes = routeWires(wires, obstacles);
  const score = scoreWireRoutes(routes.values(), wires, obstacles);
  assert.equal(score.insideBlocks, 0, "detouring wires must not cross blocks");
  assert.equal(score.collinearOverlaps, 0, "parallel wires must not share collinear segments");
});

test("fan-out from one source port splits cleanly without losing #55 shape", () => {
  const wires: RouteInput[] = [
    { id: "w1", source: "A", sourceHandle: "out", target: "B", targetHandle: "in", sx: 100, sy: 100, tx: 300, ty: 50 },
    { id: "w2", source: "A", sourceHandle: "out", target: "C", targetHandle: "in", sx: 100, sy: 100, tx: 300, ty: 150 },
  ];
  const routes = routeWires(wires, []);
  assert.deepEqual(routes.get("w1")!.points, [
    [100, 100],
    [200, 100],
    [200, 50],
    [300, 50],
  ]);
  assert.deepEqual(routes.get("w2")!.points, [
    [100, 100],
    [200, 100],
    [200, 150],
    [300, 150],
  ]);
});

test("wires out of one port share a trunk and branch off it, at a dot", () => {
  // A's output feeds B (near, level with it), C (further, below) and D (above).
  const wires: RouteInput[] = [
    { id: "b", source: "A", sourceHandle: "out", target: "B", targetHandle: "in", sx: 100, sy: 100, tx: 200, ty: 100 },
    { id: "c", source: "A", sourceHandle: "out", target: "C", targetHandle: "in", sx: 100, sy: 100, tx: 400, ty: 260 },
    { id: "d", source: "A", sourceHandle: "out", target: "D", targetHandle: "in", sx: 100, sy: 100, tx: 300, ty: 20 },
  ];
  const routes = routeWires(wires, []);
  const xs = ["c", "d"].map((id) => routes.get(id)!.points[1][0]);
  assert.deepEqual(xs, [150, 150], "one channel, halfway to the nearest reader");
  assert.deepEqual(routes.get("b")!.points, [
    [100, 100],
    [200, 100],
  ]);
  assert.deepEqual(routes.get("b")!.branches, [[150, 100]], "c and d leave b's line at the channel");
  assert.deepEqual(routes.get("c")!.branches, [[150, 100]]);
  const score = scoreWireRoutes(routes.values(), wires, []);
  assert.equal(score.collinearOverlaps + score.crossings, 0, "a shared trunk is neither an overlap nor a crossing");
});

test("a port's loops drop down its trunk, so feedback branches off the same line", () => {
  // theta feeds a scope to the right and two controllers to the left (loops): one split point, one dot.
  const wires: RouteInput[] = [
    {
      id: "scope",
      source: "P",
      sourceHandle: "theta",
      target: "S",
      targetHandle: "in",
      sx: 300,
      sy: 100,
      tx: 500,
      ty: 160,
    },
    {
      id: "ctrl",
      source: "P",
      sourceHandle: "theta",
      target: "C",
      targetHandle: "in",
      sx: 300,
      sy: 100,
      tx: 100,
      ty: 100,
    },
    {
      id: "ctrl2",
      source: "P",
      sourceHandle: "theta",
      target: "D",
      targetHandle: "in",
      sx: 300,
      sy: 100,
      tx: 50,
      ty: 40,
    },
  ];
  const obstacles: Obstacle[] = [
    { id: "P", x: 220, y: 70, width: 80, height: 60 },
    { id: "C", x: 100, y: 70, width: 80, height: 60 },
    { id: "D", x: 50, y: 10, width: 40, height: 60 },
    { id: "S", x: 500, y: 130, width: 80, height: 60 },
  ];
  const routes = routeWires(wires, obstacles);
  assert.deepEqual(
    ["scope", "ctrl", "ctrl2"].map((id) => routes.get(id)!.points[1]),
    [
      [400, 100],
      [400, 100],
      [400, 100],
    ],
  );
  assert.equal(routes.get("ctrl")!.kind, "back");
  assert.deepEqual(
    wires.map((w) => routes.get(w.id)!.branches),
    [[[400, 158]], [[400, 158]], [[400, 158]]],
    "branch points 2 px apart draw as one dot",
  );
});

test("a branch point stays a square corner", () => {
  const pts: Point[] = [
    [0, 0],
    [50, 0],
    [50, 40],
  ];
  assert.match(roundedPolyline(pts, 8), / Q /);
  assert.doesNotMatch(roundedPolyline(pts, 8, [[50, 0]]), / Q /);
});

test("a branch is pulled out of the route where it is nearest", () => {
  const z: Point[] = [
    [0, 0],
    [50, 0],
    [50, 40],
    [100, 40],
  ];
  assert.deepEqual(nearestOnRoute(z, [20, 7]), [20, 0]);
  assert.deepEqual(nearestOnRoute(z, [58.4, 21]), [50, 21]);
  assert.deepEqual(nearestOnRoute(z, [140, 60]), [100, 40]);
});

test("a wire whose port faces away from its target goes round its own blocks, not through them or along another", () => {
  // Articula's RC circuit with C1 turned: R1.n (right) to C1.p (top), and C1.n (bottom) back to R1.p (left);
  // the wires' own two blocks are the only ones on the canvas
  const obstacles: Obstacle[] = [
    { id: "R1", x: 168, y: 132, width: 64, height: 77 },
    { id: "C1", x: 448, y: 332, width: 64, height: 77 },
  ];
  const wires: RouteInput[] = [
    {
      id: "a",
      source: "R1",
      sourceHandle: "n",
      target: "C1",
      targetHandle: "p",
      sx: 231,
      sy: 161,
      tx: 481,
      ty: 333,
      sourcePosition: "right",
      targetPosition: "top",
    },
    {
      id: "b",
      source: "C1",
      sourceHandle: "n",
      target: "R1",
      targetHandle: "p",
      sx: 481,
      sy: 387,
      tx: 169,
      ty: 161,
      sourcePosition: "bottom",
      targetPosition: "left",
    },
  ];
  const routes = routeWires(wires, obstacles);
  // past its stubs (its first and last segments) a wire never enters a block, its own ones included
  const inside = (p: Point, o: Obstacle) => p[0] > o.x && p[0] < o.x + o.width && p[1] > o.y && p[1] < o.y + o.height;
  const along = (a: Point, b: Point, n = 20) =>
    Array.from({ length: n + 1 }, (_, k): Point => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  const samples = (pts: Point[]) => pts.slice(1, -2).flatMap((p, i) => along(p, pts[i + 2]));
  for (const r of routes.values()) {
    assert.ok(square(r.points), `${r.id} is square`);
    for (const o of obstacles)
      assert.ok(
        !samples(r.points).some((p) => inside(p, o)),
        `${r.id} runs through ${o.id}: ${JSON.stringify(r.points)}`,
      );
  }
  // and the two never run along each other
  const all = (pts: Point[]) => pts.slice(0, -1).flatMap((p, i) => along(p, pts[i + 1]));
  const [a, b] = [all(routes.get("a")!.points), all(routes.get("b")!.points)];
  const shared = a.filter((p) => b.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1));
  assert.ok(shared.length <= 2, `a and b share a run: ${JSON.stringify(routes.get("b")!.points)}`);
});

test("in a big flow a wire looks at the blocks near its way, not at all of them again for every way it could take", () => {
  // 61 blocks in rows of 20, each fed by the one before it and by the one ten before it: wires that cross blocks
  let looks = 0;
  const obstacles: Obstacle[] = Array.from({ length: 61 }, (_, i) => ({
    id: `b${i}`,
    x: 220 * (i % 20),
    y: 160 * Math.floor(i / 20),
    height: 56,
    get width() {
      looks++; // read each time the router looks at this block
      return 56;
    },
  }));
  const wire = (from: number, to: number, port: string, dy: number): RouteInput => ({
    id: `${from}-${to}${port}`,
    source: `b${from}`,
    target: `b${to}`,
    targetHandle: port,
    sx: 220 * (from % 20) + 56,
    sy: 160 * Math.floor(from / 20) + 28,
    tx: 220 * (to % 20),
    ty: 160 * Math.floor(to / 20) + dy,
  });
  const wires = Array.from({ length: 60 }, (_, i) => [
    wire(i, i + 1, "a", 18),
    wire(Math.max(0, i - 9), i + 1, "b", 38),
  ]);
  const routes = routeWires(wires.flat(), obstacles);
  assert.equal(routes.size, 120);
  // about 124,000; listing every way and holding each against every block took 8 million
  assert.ok(looks < 500_000, `${looks} looks at a block`);
});

test("a port turned to a part close by is reached through the gap, not along its own part's edge", () => {
  const part = (id: string, x: number, y: number): Obstacle => ({ id, x, y, width: 100, height: 60 });
  const wire = { id: "w", source: "a", target: "b", sx: 0, sy: 0, tx: 0, ty: 0 };
  // a port on top of b, 10 px under another part: across between them, never along b's top
  const above = routeWires(
    [{ ...wire, undirected: true, sx: 232, sy: 100, tx: 182, ty: 140, targetPosition: "top" as const }],
    [part("a", 132, 70), part("b", 132, 140)],
  ).get("w")!.points;
  assert.deepEqual(above, [
    [232, 100],
    [248, 100],
    [248, 135],
    [182, 135],
    [182, 140],
  ]);
  // a port under b, 23 px over another part: the wire crosses in that gap
  const below = routeWires(
    [{ ...wire, undirected: true, sx: 104, sy: 113, tx: 324, ty: 143, targetPosition: "bottom" as const }],
    [part("a", 4, 83), part("b", 274, 83), part("c", 131, 166)],
  ).get("w")!.points;
  assert.deepEqual(below, [
    [104, 113],
    [120, 113],
    [120, 154],
    [324, 154],
    [324, 143],
  ]);
});

// A block on the canvas takes its plate and the name under it (66 × 79): its bottom port stands above the name, 21px
// inside what the block takes, its other ports on its edge.
const named = (id: string, x: number, y: number): Obstacle => ({ id, x, y, width: 66, height: 79 });
const PORTS = { left: [1, 29], right: [65, 29], top: [33, 1], bottom: [33, 57] } as const;
const OUT = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] } as const;
type Port = `${string}.${keyof typeof PORTS}`;
/** A wire with no direction between two ports, each "block.side". */
function between(parts: Obstacle[], from: Port, to: Port): RouteInput {
  const [a, b] = [from, to].map((end) => {
    const [node, side] = end.split(".") as [string, keyof typeof PORTS];
    const o = parts.find((p) => p.id === node)!;
    return { node, side, x: o.x + PORTS[side][0], y: o.y + PORTS[side][1] };
  });
  return {
    id: `${from}-${to}`,
    ...{ source: a.node, sourceHandle: a.side, sourcePosition: a.side, sx: a.x, sy: a.y },
    ...{ target: b.node, targetHandle: b.side, targetPosition: b.side, tx: b.x, ty: b.y },
    undirected: true,
  };
}
/** Each wire leaves its ports outwards and runs through no block: only its own first and last run stand in one. */
function assertClear(wires: RouteInput[], parts: Obstacle[]) {
  const routes = routeWires(wires, parts);
  for (const w of wires) {
    const p = routes.get(w.id)!.points;
    const said = `${w.id}: ${JSON.stringify(p)}`;
    for (const [at, next, side] of [
      [p[0], p[1], w.sourcePosition!],
      [p.at(-1)!, p.at(-2)!, w.targetPosition!],
    ] as const)
      assert.ok((next[0] - at[0]) * OUT[side][0] + (next[1] - at[1]) * OUT[side][1] > 0, `out of its port, ${said}`);
    p.slice(1).forEach((b, i) => {
      const a = p[i];
      for (const o of parts) {
        if ((i === 0 && o.id === w.source) || (i === p.length - 2 && o.id === w.target)) continue;
        const inside =
          Math.max(a[0], b[0]) > o.x + 1 &&
          Math.min(a[0], b[0]) < o.x + o.width - 1 &&
          Math.max(a[1], b[1]) > o.y + 1 &&
          Math.min(a[1], b[1]) < o.y + o.height - 1;
        assert.ok(!inside, `through ${o.id}, ${said}`);
      }
    });
  }
}

test("from a bottom port to a top port, a wire goes round both blocks, past the name it starts above", () => {
  const parts = [named("supply", 72, 112), named("motor", 312, 112)];
  assertClear([between(parts, "motor.bottom", "supply.top")], parts);
});

test("the other wires at those two ports don't push it through the block it comes from", () => {
  const parts = [
    named("supply", 72, 112),
    named("armature", 184, 32),
    named("motor", 312, 112),
    named("ground", 72, 224),
    named("hub", 440, 112),
  ];
  const wires = [
    between(parts, "supply.bottom", "armature.left"),
    between(parts, "armature.right", "motor.top"),
    between(parts, "motor.bottom", "supply.top"),
    between(parts, "supply.top", "ground.top"),
    between(parts, "motor.right", "hub.left"),
  ];
  assertClear(wires, parts);
  assertClear([wires[2], wires[3]], parts);
});

test("a wire's first and last run keep out of the block at the other end", () => {
  const parts = [named("a", 224, 312), named("b", 232, 176)];
  assertClear([between(parts, "a.top", "b.top")], parts);
  const stacked = [named("a", 40, 232), named("b", 32, 32)];
  assertClear([between(stacked, "a.bottom", "b.bottom")], stacked);
});

test("a block beside a bottom port, not under it, doesn't turn the wire back through the name", () => {
  const parts = [named("a", 408, 88), named("b", 160, 152)];
  assertClear([between(parts, "a.bottom", "b.top")], parts);
});

/** At which corners a route turns back on itself. */
const turnedBack = (p: readonly Point[]) =>
  p.filter((c, i) => {
    const [a, b] = [p[i - 2], p[i - 1]];
    return (
      i > 1 && [0, 1].some((k) => a[1 - k] === c[1 - k] && b[1 - k] === c[1 - k] && (b[k] - a[k]) * (c[k] - b[k]) < 0)
    );
  });

test("two wires from neighbouring pins run side by side into their ports, and none goes back on itself", () => {
  const parts: Obstacle[] = [
    { id: "board", x: 69, y: 51, width: 357, height: 299 },
    { id: "driver", x: 553, y: 57, width: 66, height: 79 },
    { id: "motor", x: 699, y: 57, width: 66, height: 79 },
  ];
  type End = [string, RouteInput["sourcePosition"], number, number];
  const wire = (id: string, [source, sourcePosition, sx, sy]: End, [target, targetPosition, tx, ty]: End) => ({
    id,
    ...{ source, sourceHandle: id, sourcePosition, sx, sy },
    ...{ target, targetHandle: id, targetPosition, tx, ty },
    undirected: true,
  });
  const routes = routeWires(
    [
      wire("D9", ["board", "top", 269, 54], ["driver", "left", 554, 75]),
      wire("D10", ["board", "top", 256, 54], ["driver", "left", 554, 98]),
      wire("M", ["driver", "right", 618, 75], ["motor", "top", 732, 58]),
    ],
    parts,
  );
  // D10 outside, D9 a lane inside it, from the pins down into the driver
  assert.deepEqual(routes.get("D10")!.points, [
    [256, 54],
    [256, 33],
    [538, 33],
    [538, 98],
    [554, 98],
  ]);
  assert.deepEqual(routes.get("D9")!.points, [
    [269, 54],
    [269, 45],
    [526, 45],
    [526, 75],
    [554, 75],
  ]);
  // into the motor's top port by its own stub's length less: it turns at the lane, and does not go past it and back
  assert.deepEqual(routes.get("M")!.points, [
    [618, 75],
    [634, 75],
    [634, 45],
    [732, 45],
    [732, 58],
  ]);
});

test("two loops into one part go up to it side by side", () => {
  const parts: Obstacle[] = [
    { id: "sum", x: 100, y: 100, width: 66, height: 79 },
    { id: "p", x: 300, y: 40, width: 66, height: 79 },
    { id: "q", x: 300, y: 180, width: 66, height: 79 },
  ];
  const loop = (id: string, sy: number, ty: number) => ({
    ...{ id, source: id, sourceHandle: "out", sx: 365, sy },
    ...{ target: "sum", targetHandle: id, tx: 101, ty },
  });
  const routes = routeWires([loop("p", 69, 118), loop("q", 209, 158)], parts);
  const stems = (id: string) => [routes.get(id)!.points[1][0], routes.get(id)!.points[3][0]];
  assert.deepEqual(stems("p"), [389, 77]);
  assert.deepEqual(stems("q"), [377, 89]);
});

test("with no channel open between them, a wire keeps its port's height to the far end, without a step", () => {
  // a part lies where the wire would turn down, halfway and a few lanes to either side
  const parts = [named("key", 0, 0), { id: "note", x: 260, y: 60, width: 160, height: 40 }, named("if", 600, 100)];
  const wire = joined("a", parts[0], "right", parts[2], "left");
  const points = routeWires([wire], parts).get("a")!.points;
  assert.equal(points.length, 4, JSON.stringify(points));
  assert.deepEqual([points[1][1], points[2][1]], [wire.sy, wire.ty]);
});

test("loops into the underside of their blocks nest: the shorter one nearer, and none crosses", () => {
  const parts = [named("a", 0, 0), named("b", 130, 0), named("c", 260, 0), named("d", 390, 0)];
  const [a, b, c, d] = parts;
  const wires = [
    joined("a-b", a, "right", b, "left"),
    joined("b-c", b, "right", c, "left"),
    joined("c-d", c, "right", d, "left"),
    joined("inner", c, "right", b, "bottom"),
    joined("outer", d, "right", a, "bottom"),
  ];
  const routes = routeWires(wires, parts);
  assert.equal(scoreWireRoutes(routes.values(), wires, parts).crossings, 0);
  const lane = (id: string) => Math.max(...routes.get(id)!.points.map((p) => p[1]));
  assert.ok(lane("inner") < lane("outer"), `${lane("inner")} ${lane("outer")}`);
});

type Canvas = { parts: Obstacle[]; wires: RouteInput[] };
const SIDES = ["left", "right", "top", "bottom"] as const;

/** The same numbers below `n`, one after another, on every run. */
function random(seed: number) {
  return (n: number) => (seed = (seed * 16807) % 2147483647) % n;
}

/** A port on side `side` of a block 66 wide and 57 high. */
const portAt = (part: Obstacle, side: (typeof SIDES)[number]) => ({
  side,
  x: part.x + { left: 1, right: 65, top: 33, bottom: 33 }[side],
  y: part.y + { left: 29, right: 29, top: 1, bottom: 56 }[side],
});

/** A wire from a port of `from` to a port of `to`, each on the side given. */
function joined(id: string, from: Obstacle, out: (typeof SIDES)[number], to: Obstacle, into: (typeof SIDES)[number]) {
  const [s, t] = [portAt(from, out), portAt(to, into)];
  return {
    id,
    ...{ source: from.id, sourceHandle: out, sourcePosition: out, sx: s.x, sy: s.y },
    ...{ target: to.id, targetHandle: into, targetPosition: into, tx: t.x, ty: t.y },
  };
}

/** Three blocks wherever they fall and three wires without direction between any of their sides, 300 times. */
function* threeBlocks(): Generator<Canvas> {
  const below = random(7);
  for (let canvas = 0; canvas < 300; canvas++) {
    const parts: Obstacle[] = [];
    while (parts.length < 3) {
      const o = { id: `n${parts.length}`, x: 8 * below(80), y: 8 * below(50), width: 66, height: 57 };
      if (parts.every((p) => Math.abs(p.x - o.x) > 82 || Math.abs(p.y - o.y) > 73)) parts.push(o);
    }
    const wires = [0, 1, 2].map((i): RouteInput => {
      const [from, to] = [parts[i], parts[(i + 1 + below(2)) % 3]];
      const wire = joined(`w${i}`, from, SIDES[below(4)], to, SIDES[below(4)]);
      return {
        ...wire,
        sourceHandle: `${wire.sourceHandle}${i}`,
        targetHandle: `${wire.targetHandle}${i}`,
        undirected: true,
      };
    });
    yield { parts, wires };
  }
}

/** Blocks in rows with gaps down to nothing, and many wires: lines that must share out a gap. */
function* crowded(): Generator<Canvas> {
  const below = random(11);
  for (let canvas = 0; canvas < 200; canvas++) {
    const columns = 1 + below(5);
    const [across, down] = [4 * below(15), 4 * below(15)];
    const parts = Array.from({ length: 2 + below(20) }, (_, i) => ({
      id: `n${i}`,
      x: (i % columns) * (66 + across) + (below(3) ? 0 : 8 * below(5)),
      y: Math.floor(i / columns) * (57 + down) + (below(3) ? 0 : 8 * below(4)),
      width: 66,
      height: 57,
    }));
    const undirected = below(5) < 3;
    const wires = Array.from({ length: 1 + below(30) }, (_, i): RouteInput => {
      const from = below(parts.length);
      const to = (from + 1 + below(parts.length - 1)) % parts.length;
      const out = undirected ? SIDES[below(4)] : (["right", "top", "bottom"] as const)[below(3)];
      const into = undirected ? SIDES[below(4)] : (["left", "top", "bottom"] as const)[below(3)];
      return { ...joined(`w${i}`, parts[from], out, parts[to], into), undirected };
    });
    yield { parts, wires };
  }
}

/** 300 blocks in rows of 20, each fed by the one before it and by one a little further back: 598 wires. */
function large(undirected: boolean): Canvas {
  const below = random(42);
  const parts = Array.from({ length: 300 }, (_, i) => ({
    id: `b${i}`,
    x: 176 * (i % 20) + 16 * below(3),
    y: 136 * Math.floor(i / 20) + 16 * below(3),
    width: 66,
    height: 57,
  }));
  const wires: RouteInput[] = [];
  for (let i = 1; i < parts.length; i++) {
    const out = undirected && i % 3 === 0 ? "top" : "right";
    const other = undirected && i % 4 === 0 ? "bottom" : "right";
    const back = Math.max(0, i - 1 - below(24));
    wires.push({ ...joined(`a${i}`, parts[i - 1], out, parts[i], "left"), targetHandle: "in0", undirected });
    wires.push({ ...joined(`b${i}`, parts[back], other, parts[i], "left"), targetHandle: "in1", undirected });
  }
  return { parts, wires };
}

test("no wire turns back on itself, however parts and ports lie", () => {
  let canvas = 0;
  for (const { parts, wires } of threeBlocks()) {
    for (const r of routeWires(wires, parts).values())
      assert.deepEqual(turnedBack(r.points), [], `canvas ${canvas}, ${r.id}: ${JSON.stringify(r.points)}`);
    canvas++;
  }
});

/** A digest of every route of these canvases: the same only while each corner, path, label and dot is. */
function drawn(canvases: Iterable<Canvas>) {
  const hash = createHash("sha256");
  for (const { parts, wires } of canvases) hash.update(JSON.stringify([...routeWires(wires, parts)]));
  return hash.digest("hex").slice(0, 16);
}

// The digests are what the router drew before it was made faster. A change that is meant to move a wire gives new ones:
// put them here.
test("small, crowded and large canvases are routed as they were, to the pixel", () => {
  const now = {
    threeBlocks: drawn(threeBlocks()),
    crowded: drawn(crowded()),
    largeSignal: drawn([large(false)]),
    largeWithoutDirection: drawn([large(true)]),
  };
  assert.deepEqual(now, {
    threeBlocks: "0328b1fa237df318",
    crowded: "872d18889b81f8fe",
    largeSignal: "f0685d65fd764c29",
    largeWithoutDirection: "1570273f75c868df",
  });
});

// A canvas draws between the steps of the pass at a release, and may route the wires of a part that moved meanwhile.
test("a pass run a step at a time, with other passes between its steps, draws what one go draws", () => {
  const [between] = threeBlocks();
  for (const { parts, wires } of [...crowded(), large(false), large(true)]) {
    const pass = routeSteps(wires, parts);
    let steps = 0;
    let next = pass.next();
    for (; !next.done; next = pass.next()) {
      steps++;
      routeWires(between!.wires, between!.parts);
    }
    assert.ok(steps > wires.length, "a step each wire, and more");
    assert.deepEqual([...next.value], [...routeWires(wires, parts)]);
  }
});
