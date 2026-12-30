// The canvas's automatic layout (src/canvas/graphLayout.ts): blocks in columns left to right along their wires, a
// cycle laid out without looping, no two blocks on top of each other, and wires uncrossed where they can be.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  countCrossings,
  type LayoutEdge,
  type LayoutNode,
  type LayoutPoint,
  layoutGraph,
} from "../../src/canvas/graphLayout.ts";

const W = 220,
  H = 130, // a block's size when none is given
  COLUMN = W + 80, // and the gaps between them
  ROW = H + 40;

const nodes = (...ids: string[]): LayoutNode[] => ids.map((id) => ({ id }));
const wires = (...pairs: string[]): LayoutEdge[] =>
  pairs.map((p) => {
    const [source, target] = p.split(">");
    return { source, target };
  });
const plain = (at: Map<string, LayoutPoint>) => Object.fromEntries(at);

/** The blocks whose boxes overlap, as "a/b". */
function overlaps(at: Map<string, LayoutPoint>, size = (_id: string) => ({ w: W, h: H })): string[] {
  const out: string[] = [];
  const ids = [...at.keys()];
  for (const [i, a] of ids.entries())
    for (const b of ids.slice(i + 1)) {
      const p = at.get(a) as LayoutPoint,
        q = at.get(b) as LayoutPoint;
      if (p.x < q.x + size(b).w && q.x < p.x + size(a).w && p.y < q.y + size(b).h && q.y < p.y + size(a).h)
        out.push(`${a}/${b}`);
    }
  return out;
}

/** The layout's columns (blocks by x, each column top to bottom) and its wire crossings, as countCrossings counts them. */
function crossings(at: Map<string, LayoutPoint>, edges: LayoutEdge[]): number {
  const xs = [...new Set([...at.values()].map((p) => p.x))].sort((a, b) => a - b);
  const columns = xs.map((x) =>
    [...at.entries()]
      .filter(([, p]) => p.x === x)
      .sort(([, p], [, q]) => p.y - q.y)
      .map(([id]) => id),
  );
  const y = new Map([...at.entries()].map(([id, p]) => [id, p.y]));
  const sizes = new Map([...at.keys()].map((id) => [id, { width: W, height: H }]));
  return countCrossings(columns, edges, y, sizes);
}

test("a chain is one row, a column per block, a block's width and the gap apart", () => {
  assert.deepEqual(plain(layoutGraph(nodes("a", "b", "c"), wires("a>b", "b>c"))), {
    a: { x: 0, y: 0 },
    b: { x: COLUMN, y: 0 },
    c: { x: 2 * COLUMN, y: 0 },
  });
});

test("a diamond: the two branches share a column, and the join sits level between them", () => {
  const at = layoutGraph(nodes("a", "b", "c", "d"), wires("a>b", "a>c", "b>d", "c>d"));
  assert.deepEqual(plain(at), {
    a: { x: 0, y: 0 },
    b: { x: COLUMN, y: 0 },
    c: { x: COLUMN, y: ROW },
    d: { x: 2 * COLUMN, y: ROW / 2 },
  });
  assert.deepEqual(overlaps(at), []);
});

test("a wire that skips a column leaves the block in it where it was, the long wire going round", () => {
  const at = layoutGraph(nodes("a", "b", "c", "d"), wires("a>b", "b>c", "a>c", "c>d"));
  assert.deepEqual(
    [...at.values()].map((p) => p.x),
    [0, COLUMN, 2 * COLUMN, 3 * COLUMN],
  );
});

test("a loop is laid out once, its wire back ignored for the columns", () => {
  const at = layoutGraph(nodes("a", "b", "c"), wires("a>b", "b>c", "c>a"));
  assert.deepEqual(plain(at), { a: { x: 0, y: 0 }, b: { x: COLUMN, y: 0 }, c: { x: 2 * COLUMN, y: 0 } });
  assert.deepEqual(plain(layoutGraph(nodes("a"), wires("a>a"))), { a: { x: 0, y: 0 } }, "a wire to itself");
});

/** The blocks where they are drawn (`x`), laid out: the wires that go back, and the blocks by column. */
function loopsOf(x: Record<string, number>, edges: LayoutEdge[]) {
  const at = layoutGraph(
    Object.entries(x).map(([id, x]) => ({ id, x })),
    edges,
  );
  const of = (id: string) => at.get(id)?.x ?? Number.NaN;
  return {
    back: edges.filter((e) => of(e.target) <= of(e.source)).map((e) => `${e.source}>${e.target}`),
    order: Object.keys(x).sort((a, b) => of(a) - of(b) || (a < b ? -1 : 1)),
    x: Object.fromEntries(Object.keys(x).map((id) => [id, of(id)])),
  };
}

test("a loop is cut at the wire that goes back in the drawing: a controller and the motor it drives", () => {
  // two loops, one inside the other: the speed back to the error, and the voltage the motor makes itself
  const edges = wires(
    ...["set-point>error", "shaft>error", "error>pi", "tuning>pi", "pi>volts", "load>feedforward"],
    ...["feedforward>volts", "volts>emf", "load>torque", "emf>winding", "winding>constant", "constant>torque"],
    ...["torque>shaft", "shaft>emf-constant", "emf-constant>emf"],
  );
  const first = loopsOf(
    {
      ...{ "set-point": 0, tuning: 0, error: 130, load: 130, feedforward: 270, pi: 280, volts: 550, emf: 680 },
      ...{ winding: 790, constant: 980, "emf-constant": 980, torque: 1100, shaft: 1220 },
    },
    edges,
  );
  assert.deepEqual(first.back, ["shaft>error", "emf-constant>emf"]);
  const loop = ["set-point", "error", "pi", "volts", "emf", "winding", "constant", "torque", "shaft"];
  assert.deepEqual(
    first.order.filter((id) => loop.includes(id)),
    loop,
  );
  assert.deepEqual(loopsOf(first.x, edges).x, first.x, "laid out again, nothing moves");
});

test("loops that share blocks: no more wires are cut than the loops need, and laid out again nothing moves", () => {
  const edges = wires("a>b", "b>c", "c>d", "c>b", "d>a", "d>b");
  const first = loopsOf({ a: 0, b: 100, c: 200, d: 300 }, edges);
  assert.deepEqual(first.back, ["c>b", "d>a", "d>b"]);
  assert.deepEqual(first.order, ["a", "b", "c", "d"]);
  assert.deepEqual(loopsOf(first.x, edges).x, first.x);
  // d>a goes furthest back, but its one loop has c>b in it, which the loop of b and c needs cut: that one is enough
  const shared = wires("a>c", "b>c", "c>b", "b>d", "d>a");
  const other = loopsOf({ a: 0, b: 100, c: 200, d: 300 }, shared);
  assert.deepEqual(other.back, ["c>b"]);
  assert.deepEqual(loopsOf(other.x, shared).x, other.x);
});

test("a loop drawn in one column is cut as one with no place is; a wire that goes back in no loop turns forward", () => {
  const edges = wires("a>b", "b>c", "c>a");
  assert.deepEqual(loopsOf({ a: 7, b: 7, c: 7 }, edges).order, ["a", "b", "c"]);
  assert.deepEqual(loopsOf({ b: 0, c: 100, a: 200 }, edges).order, ["b", "c", "a"], "the drawing's own start");
  assert.deepEqual(loopsOf({ c: 0, b: 100, a: 200 }, wires("a>b", "b>c")).order, ["a", "b", "c"]);
});

test("three wires given crossed are laid out uncrossed", () => {
  const edges = wires("a1>t3", "a2>t2", "a3>t1");
  const at = layoutGraph(nodes("a1", "a2", "a3", "t1", "t2", "t3"), edges);
  assert.equal(crossings(at, edges), 0);
  assert.deepEqual(overlaps(at), []);
  for (const { source, target } of edges)
    assert.equal(at.get(source)?.y, at.get(target)?.y, `${source} level with ${target}: its wire straight`);
});

test("a wider graph: no block over another, every wire forward, none crossed", () => {
  const edges = wires("in>f1", "in>f2", "in>f3", "f1>m1", "f2>m1", "f2>m2", "f3>m2", "f1>out", "m1>out", "m2>out");
  const at = layoutGraph(nodes("out", "m2", "m1", "f3", "f2", "f1", "in"), edges);
  assert.deepEqual(overlaps(at), []);
  for (const { source, target } of edges)
    assert.ok((at.get(source)?.x ?? 0) < (at.get(target)?.x ?? 0), `${source} left of ${target}`);
  assert.equal(crossings(at, edges), 0, "no wires crossed");
  for (const p of at.values()) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y), "whole pixels");
});

test("the same graph in any order gives the same layout", () => {
  const edges = wires("a>b", "a>c", "b>d", "c>d", "d>e");
  const once = plain(layoutGraph(nodes("a", "b", "c", "d", "e"), edges));
  assert.deepEqual(plain(layoutGraph(nodes("e", "c", "a", "d", "b"), [...edges].reverse())), once);
});

test("sizes, gaps and the origin are the caller's; a block given twice takes the larger size", () => {
  const at = layoutGraph(
    [{ id: "a", width: 100, height: 50 }, { id: "a", width: 60, height: 90 }, { id: "b" }],
    wires("a>b"),
    { origin: { x: 10, y: 20 }, columnGap: 5, rowGap: 0 },
  );
  assert.deepEqual(at.get("a")?.x, 10);
  assert.equal((at.get("b")?.x ?? 0) - (at.get("a")?.x ?? 0), 100 + 5, "a's width (the larger) and the gap");
  const unwired = layoutGraph(nodes("a", "b"), [], { rowGap: 0 });
  assert.deepEqual(plain(unwired), { a: { x: 0, y: 0 }, b: { x: 0, y: H } }, "unwired blocks stack, rowGap apart");
});

test("a block pinned first or last sits in the first or the last column", () => {
  const at = layoutGraph([{ id: "a" }, { id: "b" }, { id: "c" }, { id: "x", pin: "last" }], wires("a>b", "b>c"));
  assert.equal(at.get("x")?.x, Math.max(...[...at.values()].map((p) => p.x)));
  const first = layoutGraph([{ id: "a" }, { id: "b" }, { id: "y", pin: "first" }], wires("a>b", "b>y"));
  assert.equal(first.get("y")?.x, 0);
});

test("nothing to lay out, and wires to blocks that aren't there, are ignored", () => {
  assert.equal(layoutGraph([], wires("a>b")).size, 0);
  assert.deepEqual(plain(layoutGraph(nodes("a"), wires("a>ghost", "ghost>a"))), { a: { x: 0, y: 0 } });
});

test("countCrossings counts each pair of wires that cross between two columns, at their ports", () => {
  const y = new Map([
    ["a", 0],
    ["b", 100],
    ["c", 0],
    ["d", 100],
  ]);
  const sizes = new Map(["a", "b", "c", "d"].map((id) => [id, { width: W, height: 50 }]));
  const columns = [
    ["a", "b"],
    ["c", "d"],
  ];
  assert.equal(countCrossings(columns, wires("a>c", "b>d"), y, sizes), 0);
  assert.equal(countCrossings(columns, wires("a>d", "b>c"), y, sizes), 1);
  // at the ports, not the blocks' middles: a to d and b to c cross by the blocks, but a's port is high on it (10) and
  // c's low on it (120, under d's at 100), so the wires don't
  assert.equal(
    countCrossings(
      columns,
      [
        { source: "a", target: "d", sourceOffset: 10, targetOffset: 0 },
        { source: "b", target: "c", sourceOffset: 0, targetOffset: 120 },
      ],
      y,
      sizes,
    ),
    0,
  );
  assert.equal(countCrossings([["a"], ["c"]], wires("c>a"), y, sizes), 0, "a wire back isn't between the two");
});

test("a long chain of blocks is laid out without counting every crossing again for each trial swap", () => {
  // each block feeds the next one and the one ten on: ten long wires pass over every column
  const ids = Array.from({ length: 60 }, (_, i) => `s${String(i).padStart(2, "0")}`);
  const edges = ids.flatMap((id, i) => [i + 1, i + 10].filter((j) => ids[j]).map((j) => wires(`${id}>${ids[j]}`)[0]));
  // the work is counted, never timed, so it holds on a busy computer: a block's place and size are looked up in maps
  const get = Map.prototype.get;
  let lookups = 0;
  Map.prototype.get = function (key) {
    lookups++;
    return get.call(this, key);
  };
  try {
    layoutGraph(nodes(...ids), edges);
  } finally {
    Map.prototype.get = get;
  }
  assert.ok(lookups < 1_500_000, `${lookups} lookups`);
});

const BLOCK = { width: W, height: H };
/** Blocks where they are drawn, each as [id, x, y]. */
const drawn = (...at: [string, number, number][]): LayoutNode[] => at.map(([id, x, y]) => ({ id, x, y, ...BLOCK }));
const again = (first: Map<string, LayoutPoint>, given: LayoutNode[], edges: LayoutEdge[]) =>
  layoutGraph(
    given.map((n) => ({ ...n, ...first.get(n.id)! })),
    edges,
  );

test("graphs that share no wire are laid out each by itself and keep their places among each other", () => {
  // two chains side by side, a third under the left one
  const given = drawn(["a", 0, 0], ["b", 400, 30], ["c", 900, 10], ["d", 1300, 0], ["e", 60, 600], ["f", 500, 640]);
  const edges = wires("a>b", "c>d", "e>f");
  const at = layoutGraph(given, edges);
  assert.deepEqual(plain(at), {
    a: { x: 0, y: 0 },
    b: { x: COLUMN, y: 0 },
    c: { x: COLUMN + W + 160, y: 0 },
    d: { x: 2 * COLUMN + W + 160, y: 0 },
    e: { x: 0, y: H + 80 },
    f: { x: COLUMN, y: H + 80 },
  });
  assert.deepEqual(again(at, given, edges), at, "a second time changes nothing");
});

test("a block no wire touches stays beside its nearest block, and clear of the others", () => {
  // a note above the second block of a chain that is drawn out of line
  const given = [
    ...drawn(["a", 0, 300], ["b", 500, 300], ["c", 1100, 500]),
    { id: "note", x: 520, y: 100, width: 160, height: 80 },
  ];
  const edges = wires("a>b", "b>c");
  const at = layoutGraph(given, edges);
  const b = at.get("b")!;
  assert.deepEqual(at.get("note"), { x: b.x + 20, y: b.y - 200 }, "as far from its block as before");
  assert.equal(at.get("a")!.y, b.y, "and the chain is one row");
  assert.deepEqual(again(at, given, edges), at);
  // where a block stands now, it moves on down
  const beside = [...drawn(["a", 0, 0], ["b", 0, 400]), { id: "note", x: 300, y: 0, width: 160, height: 80 }];
  const row = layoutGraph(beside, wires("a>b"));
  const size = (id: string) => (id === "note" ? { w: 160, h: 80 } : { w: W, h: H });
  assert.deepEqual(overlaps(row, size), []);
  assert.equal(row.get("note")!.y, row.get("a")!.y + H + 8);
});

test("with no heights given, or a block held to an end, the whole drawing is one set of columns", () => {
  const edges = wires("a>b", "c>d");
  const one = layoutGraph(nodes("a", "b", "c", "d"), edges);
  assert.equal(one.get("a")!.x, one.get("c")!.x);
  const pinned = drawn(["a", 0, 0], ["b", 400, 0], ["c", 900, 0], ["d", 1300, 0]);
  pinned[0].pin = "first";
  const held = layoutGraph(pinned, edges);
  assert.equal(held.get("a")!.x, held.get("c")!.x);
});
