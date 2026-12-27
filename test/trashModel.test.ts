// Which entry of the trash took a file that is gone (paperboat-ui#815): the newest since the window had it, never an
// older one of its name.
import assert from "node:assert/strict";
import { test } from "node:test";
import { tookFile, type TrashItem } from "../src/files/trashModel.ts";

const HOUR = 3600_000;
/** An entry that went `ago` ms ago by its time. */
const entry = (id: string, path: string, ago: number, more: Partial<TrashItem> = {}): TrashItem => ({
  id,
  path,
  kind: "file",
  time: new Date(Date.now() - ago).toISOString(),
  ...more,
});

test("an entry from before the window had the file is another file's, so it is none", () => {
  const list = [entry("old", "Tank.mo", 48 * HOUR)];
  assert.equal(tookFile(list, "Tank.mo", Date.now() - HOUR), undefined);
});

test("the entry since then is found, the newest of them first", () => {
  const list = [entry("new", "Tank.mo", 1000), entry("first", "Tank.mo", 2000), entry("old", "Tank.mo", 48 * HOUR)];
  assert.equal(tookFile(list, "Tank.mo", Date.now() - HOUR)?.id, "new");
});

test("a folder's entry takes what is in it, and nothing that only begins like it", () => {
  const list = [entry("data", "data", 1000, { kind: "folder" })];
  const since = Date.now() - HOUR;
  assert.equal(tookFile(list, "data/runs/a.csv", since)?.id, "data");
  assert.equal(tookFile(list, "data", since)?.id, "data");
  assert.equal(tookFile(list, "database/a.csv", since), undefined);
  assert.equal(tookFile(list, "old data/a.csv", since), undefined);
});

test("an entry's age, by the server's clock, counts before its time", () => {
  // a window whose clock is ten minutes ahead of the server's: by the entry's time it went before the window had it
  const skewed = entry("e", "n.md", 10 * 60_000, { age: 2000 });
  assert.equal(tookFile([skewed], "n.md", Date.now() - 5000)?.id, "e");
  // and one whose clock is behind: by its time it went just now, by the server's two days ago
  const older = entry("o", "n.md", 1000, { age: 48 * HOUR });
  assert.equal(tookFile([older], "n.md", Date.now() - 5000), undefined);
});

test("the list's own type comes back, and a list without the file gives none", () => {
  const list = [{ ...entry("e", "a.md", 1000), actor: "Ada" }];
  const found = tookFile(list, "a.md", Date.now() - HOUR);
  assert.equal(found?.actor.length, 3);
  assert.equal(tookFile(list, "b.md", Date.now() - HOUR), undefined);
  assert.equal(tookFile([], "a.md", 0), undefined);
});
