// Undo in Files (paperboat-ui#205): every tree action is a step, undone and redone with three server operations
// (move, trash, restore) that check the disk first. The stack, its labels and its toasts, against a fake disk.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FileHistory, fileStepMenu, stepLabel, type FileOps, type FileStep } from "../src/files/history.ts";
import type { ToastNews } from "../src/toast.ts";

/** A folder in memory: path → content; the trash by id. Each file's stamp is its content. */
function disk(files: Record<string, string>) {
  const fs = new Map(Object.entries(files)), trash = new Map<string, [string, string]>();
  let n = 0;
  const err = (message: string, reason: string) => Object.assign(new Error(message), { reason });
  const ops: FileOps = {
    async move(from, to, expect) {
      if (!fs.has(from)) throw err(`${from} isn't there now`, "missing");
      if (fs.has(to)) throw err(`${to} is there now`, "taken");
      const changed = expect !== undefined && fs.get(from) !== expect;
      fs.set(to, fs.get(from)!); fs.delete(from);
      return { expect: fs.get(to), changed };
    },
    async trash(path, expect) {
      if (!fs.has(path)) throw err(`${path} isn't there now`, "missing");
      const id = `t${++n}`, changed = expect !== undefined && fs.get(path) !== expect;
      trash.set(id, [path, fs.get(path)!]); fs.delete(path);
      return { id, path, changed };
    },
    async restore(id, to) {
      const t = trash.get(id);
      if (!t) throw err("it isn't in the trash any more", "trash-gone");
      let p = to;
      if (fs.has(p)) p = p.replace(/(\.\w+)?$/, " (restored)$1");
      fs.set(p, t[1]); trash.delete(id);
      return { path: p, expect: t[1] };
    },
  };
  return { fs, trash, ops };
}

function history(ops: FileOps) {
  const said: ToastNews[] = [], followed: string[] = [];
  const h = new FileHistory(ops, {
    show: (t) => { said.push(t); },
    follow: { moved: (a, b) => followed.push(`moved ${a} ${b}`), trashed: (p) => followed.push(`trashed ${p}`), restored: (p) => followed.push(`restored ${p}`) },
  });
  return { h, said, followed };
}

test("a move: undo moves it back, redo moves it again; the toasts say so, with the other key", async () => {
  const d = disk({ "models/fit.jl": "f" });
  const { h, said, followed } = history(d.ops);
  const step = h.record({ kind: "move", items: [{ from: "src/fit.jl", to: "models/fit.jl", expect: "f" }] });
  const t = h.toast(step);
  assert.deepEqual({ ...t, actions: t.actions!.map((x) => x.label) }, { title: "Moved fit.jl to models/", detail: "was src/fit.jl", state: "done", actions: ["Undo"] });
  assert.equal(h.label().undo, "Undo move of fit.jl");
  assert.equal(h.label().redo, undefined);
  await h.undo();
  assert.deepEqual([...d.fs.keys()], ["src/fit.jl"]);
  assert.equal(said.at(-1)!.title, "Moved fit.jl back to src/");
  assert.deepEqual(said.at(-1)!.actions!.map((a) => a.label), ["Redo"]);
  assert.deepEqual(followed, ["moved models/fit.jl src/fit.jl"], "the tab and the kept editor state follow");
  assert.equal(h.label().redo, "Redo move of fit.jl");
  await h.redo();
  assert.deepEqual([...d.fs.keys()], ["models/fit.jl"]);
  assert.equal(h.canRedo, false);
  assert.equal(h.canUndo, true);
});

test("a rename in the same folder is named a rename", async () => {
  const d = disk({ "src/plots.jl": "p" });
  const { h, said } = history(d.ops);
  const step = h.record({ kind: "move", items: [{ from: "src/plot.jl", to: "src/plots.jl" }] });
  assert.equal(h.toast(step).title, "Renamed plot.jl to plots.jl");
  assert.equal(stepLabel(step), "rename of plot.jl");
  d.fs.delete("src/plots.jl");   // git removed it meanwhile
  await h.undo();
  assert.deepEqual(said.at(-1), { title: "Couldn't undo the rename", detail: "src/plots.jl isn't there now · nothing changed", state: "failed" });
  assert.equal(h.canUndo, false, "the file isn't there any more: the step is dropped");
});

test("a file in the way stops the undo, nothing changes, and the step stays to try again", async () => {
  const d = disk({ "models/fit.jl": "f", "src/fit.jl": "new" });
  const { h, said } = history(d.ops);
  h.record({ kind: "move", items: [{ from: "src/fit.jl", to: "models/fit.jl" }] });
  await h.undo();
  assert.deepEqual(said.at(-1), { title: "Couldn't undo the move", detail: "src/fit.jl is there now · nothing changed", state: "failed" });
  assert.equal(h.canUndo, true);
  d.fs.delete("src/fit.jl");
  await h.undo();
  assert.equal(d.fs.get("src/fit.jl"), "f");
});

test("Move to trash: undo restores it where it was, redo trashes it again", async () => {
  const d = disk({});
  d.trash.set("t9", ["data/data.csv", "x,y"]);
  const { h, said, followed } = history(d.ops);
  const step = h.record({ kind: "trash", items: [{ path: "data/data.csv", id: "t9" }] });
  assert.deepEqual({ ...h.toast(step), actions: undefined }, { title: "Moved data.csv to the trash", detail: "from data/", state: "done", actions: undefined });
  assert.equal(h.label().undo, "Undo move to trash");
  await h.undo();
  assert.equal(d.fs.get("data/data.csv"), "x,y");
  assert.equal(said.at(-1)!.title, "Restored data.csv");
  assert.deepEqual(followed, ["restored data/data.csv"]);
  await h.redo();
  assert.equal(d.fs.has("data/data.csv"), false);
  assert.deepEqual(followed.at(-1), "trashed data/data.csv");
  d.trash.clear();   // the trash emptied
  await h.undo();
  assert.equal(said.at(-1)!.state, "failed");
  assert.equal(h.canUndo, false, "its trash entry is gone: dropped");
});

test("a copy undone goes to the trash, and a copy changed since still goes, with a warning", async () => {
  const d = disk({ "fit (copy).jl": "f2" });
  const { h, said } = history(d.ops);
  const step = h.record({ kind: "copy", items: [{ path: "fit (copy).jl", expect: "f" }], of: "fit.jl" });
  assert.deepEqual({ ...h.toast(step), actions: undefined }, { title: "Duplicated fit.jl", detail: "as fit (copy).jl", state: "done", actions: undefined });
  await h.undo();
  assert.equal(d.fs.has("fit (copy).jl"), false);
  assert.deepEqual(said.at(-1), { title: "Moved fit (copy).jl to the trash", detail: "changed since the copy · in the trash", state: "warning", actions: said.at(-1)!.actions });
  await h.redo();
  assert.equal(d.fs.get("fit (copy).jl"), "f2", "what was typed in it comes back too");
});

test("several rows at once are one step; a new action clears redo; at most 50 steps", async () => {
  const d = disk({ "b/x.jl": "x", "b/y.jl": "y" });
  const { h } = history(d.ops);
  const step = h.record({ kind: "move", items: [{ from: "a/x.jl", to: "b/x.jl" }, { from: "a/y.jl", to: "b/y.jl" }] });
  assert.equal(h.toast(step).title, "Moved 2 files to b/");
  await h.undo();
  assert.deepEqual([...d.fs.keys()].sort(), ["a/x.jl", "a/y.jl"]);
  assert.equal(h.canRedo, true);
  h.record({ kind: "create", items: [{ path: "n.md" }] });
  assert.equal(h.canRedo, false);
  for (let i = 0; i < 60; i++) h.record({ kind: "create", items: [{ path: `f${i}` }] });
  assert.equal(h.size, 50);
  h.clear();
  assert.equal(h.canUndo, false, "another folder or hub");
});

test("a toast's Undo is always its own step, wherever the stack is", async () => {
  const d = disk({ "a2": "a", "b2": "b" });
  const { h } = history(d.ops);
  const first = h.record({ kind: "move", items: [{ from: "a", to: "a2" }] });
  h.record({ kind: "move", items: [{ from: "b", to: "b2" }] });
  h.toast(first).actions![0].run();
  await h.idle();
  assert.deepEqual([...d.fs.keys()].sort(), ["a", "b2"]);
  assert.equal(h.label().undo, "Undo rename of b");
});

test("a step of the app's own (Articula's class rename) runs its functions and is named by its label", async () => {
  const { h } = history(disk({}).ops);
  const ran: string[] = [];
  h.record({ kind: "custom", label: "rename of Tank", undo: async () => { ran.push("undo"); }, redo: async () => { ran.push("redo"); } } satisfies FileStep);
  assert.equal(h.label().undo, "Undo rename of Tank");
  await h.undo(); await h.redo();
  assert.deepEqual(ran, ["undo", "redo"]);
});

test("the Files menu's Undo and Redo, named, greyed with why", () => {
  const { h } = history(disk({}).ops);
  const [u, r] = fileStepMenu(h);
  assert.deepEqual([u, r].map((x) => typeof x === "object" && "label" in x && [x.label, x.shortcut, x.disabled, x.why]), [
    ["Undo", "Ctrl Z", true, "nothing to undo in Files"], ["Redo", "Ctrl Shift Z", true, "nothing to redo in Files"]]);
  h.record({ kind: "trash", items: [{ path: "a", id: "1" }] });
  const [u2] = fileStepMenu(h);
  assert.equal(typeof u2 === "object" && "label" in u2 && u2.label, "Undo move to trash");
});
