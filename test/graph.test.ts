import assert from "node:assert/strict";
import { test } from "node:test";
import { Force, linkDegrees, prepareLinks, type SimLink } from "../src/graph/force.ts";

const layout = (
  ids: readonly string[],
  links: readonly SimLink[],
  from?: ReadonlyMap<string, { x: number; y: number }>,
  radius?: (id: string) => number,
  label?: (id: string) => { w: number; h: number },
) => new Force(ids, prepareLinks(ids, links), from, radius, label);

const dist = (f: Force, a: string, b: string) => {
  const p = f.nodes.find((n) => n.id === a)!,
    q = f.nodes.find((n) => n.id === b)!;
  return Math.hypot(p.x - q.x, p.y - q.y);
};

test("the layout comes to rest, linked notes near, unlinked apart", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const f = layout(ids, [
    { source: "a", target: "b" },
    { source: "b", target: "c" },
    { source: "d", target: "e" },
  ]);
  let steps = 0;
  while (f.step()) steps++;
  assert.ok(steps < 400, `rests (${steps} steps)`);
  const linked = [
      ["a", "b"],
      ["b", "c"],
      ["d", "e"],
    ],
    all = ids.flatMap((x, i) => ids.slice(i + 1).map((y) => [x, y]));
  const mean = (ps: string[][]) => ps.reduce((t, [x, y]) => t + dist(f, x, y), 0) / ps.length;
  const unlinked = all.filter(([x, y]) => !linked.some(([p, q]) => (p === x && q === y) || (p === y && q === x)));
  assert.ok(
    mean(linked) < mean(unlinked),
    `linked notes sit closer (${mean(linked).toFixed(0)} vs ${mean(unlinked).toFixed(0)})`,
  );
  for (const n of f.nodes) assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
});

test("the same notes open the same way, and known places are kept", () => {
  const ids = ["a", "b", "c"],
    links = [{ source: "a", target: "b" }];
  const one = layout(ids, links),
    two = layout(ids, links);
  one.settle();
  two.settle();
  assert.deepEqual(
    one.nodes.map((n) => [Math.round(n.x), Math.round(n.y)]),
    two.nodes.map((n) => [Math.round(n.x), Math.round(n.y)]),
  );
  const kept = new Map(one.nodes.map((n) => [n.id, { x: n.x, y: n.y }]));
  const again = layout([...ids, "d"], links, kept);
  assert.equal(again.nodes[0].x, one.nodes[0].x);
});

test("a held note stays where it is put", () => {
  const f = layout(["a", "b"], [{ source: "a", target: "b" }]);
  f.hold("a", 500, 500);
  for (let i = 0; i < 50; i++) f.step();
  assert.deepEqual([f.nodes[0].x, f.nodes[0].y], [500, 500]);
  f.release("a");
  assert.equal(f.nodes[0].fx, null);
});

test("linked notes gather into clusters, and the clusters push apart", () => {
  // two topics: a topic note, its twelve notes, each also linked to the next; one link between the topics
  const topic = (p: string) =>
    Array.from({ length: 12 }, (_, i) => [
      { source: `${p}${i + 1}`, target: `${p}0` },
      { source: `${p}${i + 1}`, target: `${p}${((i + 1) % 12) + 1}` },
    ]).flat();
  const ids = ["a", "b"].flatMap((p) => Array.from({ length: 13 }, (_, i) => `${p}${i}`));
  const f = layout(ids, [...topic("a"), ...topic("b"), { source: "a0", target: "b0" }]);
  f.settle();
  const of = (p: string) => f.nodes.filter((n) => n.id.startsWith(p));
  const centre = (p: string) => [of(p).reduce((t, n) => t + n.x, 0) / 13, of(p).reduce((t, n) => t + n.y, 0) / 13];
  const spread = (p: string) => {
    const [x, y] = centre(p);
    return of(p).reduce((t, n) => t + Math.hypot(n.x - x, n.y - y), 0) / 13;
  };
  const [ax, ay] = centre("a"),
    [bx, by] = centre("b"),
    apart = Math.hypot(ax - bx, ay - by);
  assert.ok(
    apart > 2 * (spread("a") + spread("b")),
    `topics apart (${apart.toFixed(0)} between, ${spread("a").toFixed(0)} and ${spread("b").toFixed(0)} across)`,
  );
});

test("a big hub lays out in a moment", () => {
  const n = 3000,
    ids = Array.from({ length: n }, (_, i) => `n${i}`);
  const links = ids.flatMap((id, i) => [
    { source: id, target: `n${(i * 7 + 1) % n}` },
    { source: id, target: `n${Math.floor(i / 10) * 10}` },
  ]);
  const t = performance.now();
  layout(ids, links).settle();
  const ms = performance.now() - t;
  assert.ok(ms < 8000, `3000 notes, 6000 links: ${ms.toFixed(0)} ms`);
  console.log(`# 3000 notes, 6000 links: ${ms.toFixed(0)} ms`);
});

test("labels take room: a note's label never runs under a neighbour (malachite#48)", () => {
  // tank-lab's shape: a hub note and five around it, some with long labels
  const ids = ["hub", "a", "b", "c", "d", "e"],
    long = new Set(["a", "c"]);
  const label = (id: string) => ({ w: long.has(id) ? 180 : 60, h: 14 }),
    radius = () => 14;
  const f = layout(
    ids,
    ids.slice(1).map((id) => ({ source: id, target: "hub" })),
    undefined,
    radius,
    label,
  );
  f.settle();
  const box = (n: { id: string; x: number; y: number }) => {
    const hw = Math.max(14, label(n.id).w / 2);
    return [n.x - hw, n.y - 14, n.x + hw, n.y + 14 + 4 + 14];
  };
  for (const p of f.nodes)
    for (const q of f.nodes) {
      if (p === q) continue;
      const [a, b, c, d] = box(p),
        [e, g, h, i] = box(q);
      assert.ok(!(a < h - 1 && e < c - 1 && b < i - 1 && g < d - 1), `${p.id} and ${q.id} overlap`);
    }
});

test("a breath moves the notes and comes back to rest in about a second (malachite#53)", () => {
  const f = layout(
    ["a", "b", "c"],
    [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
    ],
  );
  f.settle();
  const before = f.nodes.map((n) => [n.x, n.y]);
  f.breathe();
  let steps = 0;
  while (f.step()) steps++;
  assert.ok(steps > 30 && steps < 90, `rests after ${steps} steps`);
  assert.ok(
    f.nodes.some((n, i) => Math.hypot(n.x - before[i][0], n.y - before[i][1]) > 0.5),
    "it moved",
  );
  f.hold("a", 0, 0);
  f.release("a");
  steps = 0;
  while (f.step()) steps++;
  assert.ok(steps > 80 && steps < 200, `a drag cools at its own pace after a breath (${steps} steps)`);
});

test("counts make one undirected spring, and one neighbour degree", () => {
  const links = prepareLinks(
    ["a", "b", "c"],
    [
      { source: "a", target: "b" },
      { source: "b", target: "a", count: 2 },
      { source: "a", target: "b", count: 3 },
      { source: "a", target: "a", count: 20 },
      { source: "a", target: "missing", count: 20 },
    ],
  );
  assert.deepEqual(links, [{ source: "a", target: "b", count: 6, strength: Math.log2(6) / 6, back: true }]);
  assert.deepEqual(
    [...linkDegrees(["a", "b", "c"], links)],
    [
      ["a", 1],
      ["b", 1],
      ["c", 0],
    ],
  );
  const f = new Force(["a", "b", "c"], links);
  assert.equal(f.pairs.length, 1, "one spring for both directions and repeated entries");
});

test("default and count one keep the same fixed-seed baseline layout", () => {
  const ids = ["a", "b", "c", "d", "e"],
    links = [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "d", target: "e" },
    ],
    explicit = links.map((link) => ({ ...link, count: 1 })),
    baseline = layout(ids, links),
    countOne = layout(ids, explicit);
  baseline.settle();
  countOne.settle();
  assert.deepEqual(
    baseline.nodes.map(({ x, y }) => [Number(x.toFixed(3)), Number(y.toFixed(3))]),
    [
      [70.194, -6.329],
      [98.894, -52.265],
      [69.791, -98.66],
      [-56.576, 107.81],
      [-96.104, 71.202],
    ],
    "default counts retain the layout from the unweighted force",
  );
  assert.deepEqual(
    countOne.nodes.map(({ x, y }) => [x, y]),
    baseline.nodes.map(({ x, y }) => [x, y]),
  );
});

test("stronger links pull their pair closer, with a finite cap", () => {
  const ids = ["a", "b"],
    base = layout(ids, [{ source: "a", target: "b" }]),
    medium = layout(ids, [{ source: "a", target: "b", count: 3 }]),
    strong = layout(ids, [{ source: "a", target: "b", count: 20 }]);
  base.settle();
  medium.settle();
  strong.settle();
  assert.ok(
    dist(base, "a", "b") > dist(medium, "a", "b") && dist(medium, "a", "b") > dist(strong, "a", "b"),
    `${dist(base, "a", "b")} > ${dist(medium, "a", "b")} > ${dist(strong, "a", "b")}`,
  );

  const capped = prepareLinks(ids, [
    { source: "a", target: "b", count: Number.MAX_VALUE },
    { source: "b", target: "a", count: Number.MAX_VALUE },
  ]);
  assert.equal(capped[0].count, 64);
  assert.equal(capped[0].strength, 1);
  const invalid = prepareLinks(
    ids,
    [0, -2, Infinity, NaN].map((count) => ({ source: "a", target: "b", count })),
  );
  assert.equal(invalid[0].count, 4, "invalid counts default to one before pair aggregation");
  assert.equal(prepareLinks(ids, [{ source: "a", target: "b", count: 2.9 }])[0].count, 2);
  const extreme = layout(ids, [{ source: "a", target: "b", count: Number.MAX_VALUE }]);
  extreme.settle();
  assert.ok(extreme.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y)));
});

test("a weight-only edit wakes a sleeping layout and leaves a disconnected pair unchanged", () => {
  const ids = ["a", "b", "c", "d"],
    from = new Map([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 46, y: 0 }],
      ["c", { x: 2000, y: 0 }],
      ["d", { x: 2046, y: 0 }],
    ]),
    original = [
      { source: "a", target: "b" },
      { source: "c", target: "d" },
    ],
    edited = [
      { source: "a", target: "b", count: 20 },
      { source: "c", target: "d" },
    ],
    changed = layout(ids, original, from),
    control = layout(ids, original, from);
  assert.equal(changed.updateLinks(prepareLinks(ids, edited)), true);
  assert.equal(changed.updateLinks(prepareLinks(ids, edited)), false, "unchanged counts do not wake it twice");
  changed.settleLinks();
  control.settleLinks();
  let changedSteps = 0,
    controlSteps = 0;
  while (changed.step()) changedSteps++;
  while (control.step()) controlSteps++;
  assert.ok(changedSteps > 0 && controlSteps > 0, "both layouts settle after a warm-up");
  for (const id of ["c", "d"])
    assert.ok(
      Math.hypot(
        changed.nodes.find((node) => node.id === id)!.x - control.nodes.find((node) => node.id === id)!.x,
        changed.nodes.find((node) => node.id === id)!.y - control.nodes.find((node) => node.id === id)!.y,
      ) < 1e-8,
      `${id} stays with its disconnected neighbour`,
    );
});
