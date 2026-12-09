import assert from "node:assert/strict";
import { test } from "node:test";
import type { FileEntry } from "../src/files/FileTree.tsx";
import { dropSpot, dropTarget, parentsOf, reorderOk } from "../src/files/tree.ts";

const E = (path: string, depth: number, kind: "file" | "folder" = "file"): FileEntry => ({
  path,
  name: path.split("/").pop()!,
  depth,
  kind,
});
const tree = [
  E("src", 0, "folder"),
  E("src/a.jl", 1),
  E("src/lib", 1, "folder"),
  E("src/lib/b.jl", 2),
  E("src/c.jl", 1),
  E("data", 0, "folder"),
  E("data/x.csv", 1),
  E("README.md", 0),
];
const parents = parentsOf(tree);
const at = (p: string) => tree.find((e) => e.path === p)!;
const into = (row: string | undefined, source: string) => {
  const t = dropTarget(tree, parents, row ? at(row) : undefined, source);
  return t.ok ? (t.folder?.path ?? "/") : "refused";
};

test("a drop on a row inside an expanded folder lands in that folder, not at the root", () => {
  assert.equal(into("data/x.csv", "README.md"), "data"); // the reported bug
  assert.equal(into("src/c.jl", "data/x.csv"), "src"); // after a subfolder, back at the folder's level
  assert.equal(into("src/lib/b.jl", "src/a.jl"), "src/lib");
});

test("a drop on a folder row lands in it; on a root row or the empty tree, at the root", () => {
  assert.equal(into("data", "src/a.jl"), "data");
  assert.equal(into("README.md", "src/a.jl"), "/");
  assert.equal(into(undefined, "src/lib/b.jl"), "/");
});

test("a folder never moves into itself or its own subfolders, and nothing moves to where it is", () => {
  assert.equal(into("src/lib/b.jl", "src"), "refused");
  assert.equal(into("src/lib", "src/lib"), "refused");
  assert.equal(into("src/c.jl", "src/a.jl"), "refused"); // already in src
  assert.equal(into(undefined, "README.md"), "refused"); // already at the root
});

test("dropSpot: without reordering always into; a file's halves, a folder's quarters and middle", () => {
  const file = at("src/a.jl"),
    folder = at("src/lib");
  assert.equal(dropSpot(file, 2, 26, false), "into");
  assert.equal(dropSpot(folder, 2, 26, false), "into");
  assert.equal(dropSpot(file, 5, 26, true), "before");
  assert.equal(dropSpot(file, 20, 26, true), "after");
  assert.equal(dropSpot(folder, 4, 26, true), "before");
  assert.equal(dropSpot(folder, 13, 26, true), "into");
  assert.equal(dropSpot(folder, 23, 26, true), "after");
  // a ghost is a line like any file's: its halves
  assert.equal(dropSpot({ ...file, ghost: true }, 20, 26, true), "after");
});

test("reorderOk: never beside itself or among what it holds, and a ghost is never moved", () => {
  assert.equal(reorderOk(tree, parents, at("src/c.jl"), "src/a.jl"), true);
  assert.equal(reorderOk(tree, parents, at("README.md"), "src/lib/b.jl"), true);
  assert.equal(reorderOk(tree, parents, at("src/a.jl"), "src/a.jl"), false);
  assert.equal(reorderOk(tree, parents, at("src/lib/b.jl"), "src"), false);
  assert.equal(reorderOk(tree, parents, at("src/lib"), "src"), false);
  const ghosted = [...tree, { ...E("data/gone", 1), ghost: true }];
  assert.equal(reorderOk(ghosted, parentsOf(ghosted), at("data/x.csv"), "data/gone"), false);
  // a ghost takes a line beside it
  assert.equal(reorderOk(ghosted, parentsOf(ghosted), ghosted.at(-1)!, "data/x.csv"), true);
});
