// The tree's layout alone (src/graph/tree.ts): which file hangs from which, what stands in columns, and that a hub of
// 7 000 files is laid out whole, in time, with no file on another and no name running into the next file.
import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareLinks } from "../src/graph/force.ts";
import {
  firstRoot,
  placeTree,
  pointAt,
  treeOf,
  type Tree,
  type TreeLink,
  type TreeNode,
  type TreeRoom,
} from "../src/graph/tree.ts";
import { furutaInstitute, furutaLab, type LabHub } from "./fixtures/labHub.ts";

/** "a>b c" links a to b and to c; "a=b" links both ways. */
const links = (...lines: string[]): TreeLink[] =>
  lines.flatMap((l) => {
    const [, source, way, to] = /^(\S+)([>=])(.+)$/.exec(l)!;
    return to.split(" ").map((target) => ({ source, target, ...(way === "=" ? { back: true } : {}) }));
  });
const idsOf = (l: TreeLink[]) => [...new Set(l.flatMap((x) => [x.source, x.target]))];
const at = (t: Tree, id: string) => t.nodes.find((n) => n.id === id)!;
const many = (n: number, stem: string) => Array.from({ length: n }, (_, i) => `${stem}${i}`);
const ROOM: TreeRoom = { width: 1000, height: 1300, radius: () => 10, name: () => 80 };
const hung = (t: Tree) =>
  Object.fromEntries(t.nodes.filter((n) => n.parent).map((n) => [n.id, `${n.parent!.id} ${n.level}`]));

test("a link knows which way it goes, also when it is given once for each direction", () => {
  const p = prepareLinks(
    ["a", "b", "c", "d"],
    [
      { source: "a", target: "b" },
      { source: "b", target: "a", count: 2 },
      { source: "a", target: "c", back: true },
      { source: "a", target: "d" },
      { source: "a", target: "d" },
    ],
  );
  assert.deepEqual(
    p.map((l) => [l.source, l.target, l.count, l.back]),
    [
      ["a", "b", 3, true],
      ["a", "c", 1, true],
      ["a", "d", 2, false],
    ],
  );
});

test("a file hangs on its shortest chain of links out, and only one that no chain reaches on a file it links to", () => {
  // everybody links to `symbols`, which would pull `run` off its branch; `draft` is linked by nobody
  const l = links("root>symbols area", "area>project", "project=run", "run>symbols data", "draft>symbols extra data");
  const t = treeOf(idsOf(l), l, "root");
  assert.deepEqual(hung(t), {
    symbols: "root 1",
    area: "root 1",
    project: "area 2",
    run: "project 3",
    data: "run 4",
    draft: "symbols 2",
    extra: "draft 3",
  });
  const way = (id: string) => [at(t, id).out, at(t, id).back];
  assert.deepEqual(way("area"), [true, false], "its parent links to it");
  assert.deepEqual(way("run"), [true, true], "both link");
  assert.deepEqual(way("draft"), [false, true], "it links to its parent");
  assert.equal(at(t, "root").size, 8);
  assert.equal(at(t, "area").size, 4);
  assert.deepEqual(t.lone, []);
});

test("another root: the same files, on their chains from there", () => {
  const l = links("root>a b", "a>c", "b>c", "c>d");
  assert.deepEqual(hung(treeOf(idsOf(l), l, "c")), { d: "c 1", a: "c 1", b: "c 1", root: "a 2" });
});

test("pointing at a file is about all its links, whichever way they go, and its chain from the root", () => {
  const l = links("root>area list", "area>run", "run>list data", "other>run", "run=twin"),
    t = treeOf(idsOf(l), l, "root"),
    about = (id: string) => pointAt(t.nodes, l, id)!,
    ways = (id: string) =>
      about(id).links.map(({ to, out, back }) => `${to.id}${out ? " out" : ""}${back ? " back" : ""}`);
  assert.deepEqual(ways("run").sort(), ["area back", "data out", "list out", "other back", "twin out back"]);
  assert.deepEqual([...about("run").keep].map((n) => n.id).sort(), [
    "area",
    "data",
    "list",
    "other",
    "root",
    "run",
    "twin",
  ]);
  assert.deepEqual(ways("list"), ["root back", "run back"], "in the order of the files given");
  assert.equal(pointAt(t.nodes, l, "none"), null);
});

test("files not linked to the root are trees of their own, and one without any link stands at the end", () => {
  const l = links("root>a", "p>q r", "q>s", "x=y");
  const t = treeOf([...idsOf(l), "alone", "alone too"], l, "root");
  placeTree(t, ROOM);
  assert.deepEqual(
    t.roots.map((n) => n.id),
    ["root", "p", "x"],
  );
  assert.deepEqual(
    t.lone.map((n) => [n.id, n.level]),
    [
      ["alone", -1],
      ["alone too", -1],
    ],
  );
  assert.equal(new Set(t.nodes.map((n) => `${n.x} ${n.y}`)).size, t.nodes.length, "each file has its own place");
});

test("a root linked to nothing keeps its name clear of the hub beside it, and Not linked has its own room", () => {
  const { nodes, links } = furutaLab(),
    ids = nodes.map((n) => n.id),
    room = { ...ROOM, width: 1100, height: 620 },
    whole = (t: Tree) => {
      const { box, lone } = placeTree(t, room);
      return { zoom: Math.min(1100 / box.width, 620 / box.height), lone: lone! };
    };
  const alone = treeOf(ids, links, ids.at(-1)),
    [root, next] = alone.roots,
    { zoom } = whole(alone);
  assert.equal(next.size, nodes.length - alone.lone.length - 1, "the hub is the next tree");
  const right = (next.x - next.r - root.x) * zoom,
    down = (next.y - root.y) * zoom;
  assert.ok(right > 90 || down > 14, `the hub starts ${right.toFixed(0)} px to the right, ${down.toFixed(0)} px down`);

  // seen from a project the picture is wide, and the files that aren't linked stand under it
  const wide = treeOf(ids, links, nodes.find((n) => n.label === "Pendulums")!.id),
    { lone, zoom: k } = whole(wide),
    lowest = Math.max(
      ...wide.nodes.filter((n) => n.level >= 0 && n.x > lone.x && n.x < lone.x + 90 / k).map((n) => n.y),
    );
  assert.ok((lone.y - lowest) * k > 8, `the words stand ${((lone.y - lowest) * k).toFixed(0)} px under the last file`);
});

test("with no root, or one that isn't there, the tree starts at the file whose links lead to the most files", () => {
  // `list` has more links, `start` leads to more files
  const l = links("list>a b c d", "start>area", "area>list e", "e>f g");
  for (const root of [undefined, "gone"]) assert.equal(treeOf(idsOf(l), l, root).roots[0].id, "start");
  assert.deepEqual(treeOf([], []).roots, []);
  const alone = treeOf(["a", "b"], []);
  assert.ok(placeTree(alone, ROOM).lone, "a hub without links has only files that aren't linked");
});

test("up to 40 files fan out; more stand in columns under their file's line, at every depth", () => {
  for (const [n, columns] of [
    [40, false],
    [41, true],
  ] as const)
    for (const deep of [false, true]) {
      const files = many(n, "f"),
        l = deep ? links("root>top", `top>${files.join(" ")}`) : links(`root>${files.join(" ")}`),
        t = treeOf(idsOf(l), l, "root");
      placeTree(t, ROOM);
      const from = at(t, deep ? "top" : "root");
      assert.equal(!!from.columns, columns, `${n} files${deep ? " one level down" : ""}`);
      if (!columns) continue;
      assert.ok(from.columns!.length > 1);
      for (const k of from.kids) {
        const line = from.columns!.find((c) => c.x === k.stem)!;
        assert.ok(line && line.x >= from.x && k.x > line.x && k.y > from.y && k.y <= line.y, `${k.id} hangs on a line`);
      }
    }
});

test("the root's fan is no taller than the view: a small hub opens at a size that can be read", () => {
  const l = links(`root>${many(30, "f").join(" ")}`),
    t = treeOf(idsOf(l), l, "root");
  assert.ok(placeTree(t, { ...ROOM, height: 1000 }).box.height > 800 && !t.roots[0].columns);
  assert.ok(placeTree(t, { ...ROOM, height: 620 }).box.height < 620 && t.roots[0].columns);
});

test("a long chain goes on in the next row: a logbook of 2 000 notes, each linking the one before, stays in shape", () => {
  const weeks = many(2000, "w"),
    l = [...links("root>a b w0"), ...weeks.slice(1).map((target, i) => ({ source: weeks[i], target }))],
    t = treeOf(idsOf(l), l, "root"),
    { box } = placeTree(t, ROOM);
  assert.ok(box.width < 15_000 && box.height < 15_000, `${box.width} by ${box.height}`);
  const turns = t.nodes.filter((n) => n.turn !== null);
  assert.ok(turns.length > 100);
  for (const n of turns) assert.ok(n.turn! <= n.y, "the line comes over it");
  const on = turns.filter((n) => n.x > n.parent!.x); // the rows stand in columns too
  assert.ok(on.length < 8, "a row starts back at the left");
  assertApart(t, ROOM);
});

/** No file on another, no name running into the next file on its line, and every file to the right of its parent. */
function assertApart(t: Tree, room: TreeRoom) {
  const cell = 40,
    cells = new Map<string, TreeNode[]>(),
    end = (n: TreeNode) => n.x + n.r + 8 + room.name(n);
  for (const n of t.nodes) {
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y), `${n.id} has a place`);
    const y = Math.floor(n.y / cell);
    for (let x = Math.floor((n.x - n.r) / cell); x <= Math.floor(end(n) / cell); x++) {
      const key = `${x} ${y}`;
      cells.set(key, [...(cells.get(key) ?? []), n]);
    }
  }
  for (const [key, here] of cells) {
    const [x, y] = key.split(" ").map(Number);
    for (const a of here)
      for (const b of [...here, ...(cells.get(`${x} ${y + 1}`) ?? [])])
        if (a !== b && a.x <= b.x && Math.abs(a.y - b.y) < 13)
          assert.ok(end(a) <= b.x - b.r, `${a.id}'s name runs into ${b.id}`);
  }
  for (const n of t.nodes)
    if (n.parent && n.turn === null) assert.ok(n.x > n.parent.x, `${n.id} is right of ${n.parent.id}`);
}

for (const [name, hub, files, count] of [
  ["Furuta Lab", furutaLab, 2226, 5209],
  ["Furuta Institute", furutaInstitute, 7073, 21027],
] as [string, () => LabHub, number, number][])
  test(`${name}: ${files} files and ${count} links, whole and in time`, () => {
    const { root, nodes, links } = hub(),
      ids = nodes.map((n) => n.id),
      label = new Map(nodes.map((n) => [n.id, n.label])),
      room: TreeRoom = {
        width: 1100,
        height: 620,
        radius: (n) => (n.level === 0 ? 19 : 12),
        name: (n) => 6.5 * Math.min(34, label.get(n.id)!.length),
      };
    assert.deepEqual([nodes.length, links.length], [files, count]);
    const prepared = prepareLinks(ids, links),
      start = performance.now(),
      t = treeOf(ids, prepared, root);
    const { box } = placeTree(t, room),
      ms = performance.now() - start;
    console.log(`# ${name}: ${ms.toFixed(0)} ms, ${Math.round(box.width)} by ${Math.round(box.height)}`);
    assert.ok(ms < 1500, `${ms.toFixed(0)} ms`); // about 60 ms on an idle computer
    assert.equal(new Set(t.nodes).size, files, "every file once");
    assertApart(t, room);

    // a chain is as short as links out allow
    const out = new Map(ids.map((id) => [id, [] as string[]]));
    for (const l of links) out.get(l.source)!.push(l.target);
    const level = new Map([[root, 0]]);
    for (const [id, far] of level) for (const to of out.get(id)!) if (!level.has(to)) level.set(to, far + 1);
    for (const n of t.nodes) if (level.has(n.id)) assert.equal(n.level, level.get(n.id), `${n.id}'s chain`);
    assert.ok(level.size > files * 0.98 && level.size < files, "most files, not all, are reached by links out");
    assert.equal(treeOf(ids, prepared).roots[0].id, root, "left to itself it starts there too");
    assert.equal(firstRoot(ids, prepared), root);
  });
