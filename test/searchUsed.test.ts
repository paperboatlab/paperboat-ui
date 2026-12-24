// What was used in the search (src/commands/used.ts): how much each use counts, what is kept and for whom.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { keepUse, type Use, usedLately, usesOf } from "../src/commands/used.ts";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 24);
const ago = (id: string, days: number, on?: string): Use => ({ id, at: NOW - days * DAY, ...(on ? { on } : {}) });
const much = (uses: Use[], kind?: string) =>
  Object.fromEntries([...usedLately(uses, NOW, kind)].map(([id, h]) => [id, Math.round(h * 100) / 100]));

const kept = new Map<string, string>();
const storage = {
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => void kept.set(k, v),
  removeItem: (k: string) => void kept.delete(k),
};
const setStorage = (value: unknown) =>
  Object.defineProperty(globalThis, "localStorage", { value, configurable: true, writable: true });
const own = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
beforeEach(() => {
  kept.clear();
  setStorage(storage);
});
afterEach(() => {
  if (own) Object.defineProperty(globalThis, "localStorage", own);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

test("every use counts, half as much after 14 days", () => {
  assert.deepEqual(much([ago("run", 28), ago("run", 14), ago("save", 14), ago("open", 0)]), {
    run: 0.75,
    save: 0.5,
    open: 1,
  });
  assert.deepEqual(much([]), {});
});

test("a use counts twice when it came after what was done last", () => {
  // Run came last: what followed Run before is likely to follow again
  assert.deepEqual(much([ago("run", 0), ago("plot", 0), ago("save", 0), ago("run", 0)]), { run: 2, plot: 2, save: 1 });
});

test("a use counts twice when the same kind of thing was picked", () => {
  const uses = [ago("bypass", 0, "block"), ago("save", 0)];
  assert.deepEqual(much(uses, "block"), { bypass: 2, save: 1 });
  assert.deepEqual(much(uses), { bypass: 1, save: 1 });
});

test("kept for each app apart, the last 200, and after 60 days not at all", () => {
  keepUse("simplicial", ago("old", 61));
  keepUse("simplicial", ago("run", 1));
  keepUse("julix", ago("plot", 0));
  assert.deepEqual(
    usesOf("simplicial", NOW).map((u) => u.id),
    ["run"],
  );
  for (let i = 0; i < 250; i++) keepUse("julix", ago(`c${i}`, 0));
  const last = usesOf("julix", NOW);
  assert.equal(last.length, 200);
  assert.equal(last[199].id, "c249");
});

test("storage that is blocked or holds something else: nothing was used, and nothing fails", () => {
  kept.set("pb.search.julix", '[{"id": 3}]');
  assert.deepEqual(usesOf("julix"), []);
  const blocked = () => {
    throw new Error("blocked");
  };
  setStorage({ getItem: blocked, setItem: blocked, removeItem: blocked });
  keepUse("julix", ago("plot", 0));
  assert.deepEqual(usesOf("julix"), []);
});
