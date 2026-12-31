// Undo in Files (paperboat-ui#205): every tree action is a step, undone and redone with three server operations
// (move, trash, restore) that check the disk first. The stack, its labels and its toasts, against a fake disk.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FileHistory,
  fileStepMenu,
  moveTogether,
  stepLabel,
  type FileOps,
  type FileStep,
} from "../src/files/history.ts";
import type { ToastNews } from "../src/feedback/toastModel.ts";

/** A folder in memory: path → content; the trash by id. Each file's stamp is its content. */
function disk(files: Record<string, string>) {
  const fs = new Map(Object.entries(files)),
    trash = new Map<string, [string, string]>();
  let n = 0;
  const err = (message: string, reason: string) => Object.assign(new Error(message), { reason });
  const ops: FileOps = {
    async move(from, to, expect) {
      if (!fs.has(from)) throw err(`${from} isn't there now`, "missing");
      if (fs.has(to)) throw err(`${to} is there now`, "taken");
      const changed = expect !== undefined && fs.get(from) !== expect;
      fs.set(to, fs.get(from)!);
      fs.delete(from);
      return { expect: fs.get(to), changed };
    },
    async trash(path, expect) {
      if (!fs.has(path)) throw err(`${path} isn't there now`, "missing");
      const id = `t${++n}`,
        changed = expect !== undefined && fs.get(path) !== expect;
      trash.set(id, [path, fs.get(path)!]);
      fs.delete(path);
      return { id, path, changed };
    },
    async restore(id, to) {
      const t = trash.get(id);
      if (!t) throw err("it isn't in the trash any more", "trash-gone");
      let p = to;
      if (fs.has(p)) p = p.replace(/(\.\w+)?$/, " (restored)$1");
      fs.set(p, t[1]);
      trash.delete(id);
      return { path: p, expect: t[1] };
    },
  };
  return { fs, trash, ops };
}

function history(ops: FileOps) {
  // the toasts as said, and their ids and catalogue messages apart (a step's toast is updated in place, by its id)
  const said: ToastNews[] = [],
    ids: (number | undefined)[] = [],
    msgs: (string | undefined)[] = [],
    followed: string[] = [];
  const h = new FileHistory(ops, {
    show: ({ id, msg, ...t }) => {
      said.push(t);
      ids.push(id);
      msgs.push(msg);
    },
    follow: {
      moved: (a, b) => followed.push(`moved ${a} ${b}`),
      trashed: (p) => followed.push(`trashed ${p}`),
      restored: (p) => followed.push(`restored ${p}`),
    },
  });
  return { h, said, ids, msgs, followed };
}

test("a move: undo moves it back, redo moves it again; the toasts say so, with the other key", async () => {
  const d = disk({ "models/fit.jl": "f" });
  const { h, said, followed } = history(d.ops);
  const step = h.record({ kind: "move", items: [{ from: "src/fit.jl", to: "models/fit.jl", expect: "f" }] });
  const t = h.toast(step);
  assert.deepEqual(
    { ...t, id: undefined, actions: t.actions!.map((x) => x.label) },
    {
      title: "Moved fit.jl to models/",
      detail: "was src/fit.jl",
      state: "done",
      id: undefined,
      actions: ["Undo"],
      msg: "kit.msg.moved",
    },
  );
  assert.equal(h.label().undo, "Undo move of fit.jl");
  assert.equal(h.label().redo, undefined);
  await h.undo();
  assert.deepEqual([...d.fs.keys()], ["src/fit.jl"]);
  assert.equal(said.at(-1)!.title, "Moved fit.jl back to src/");
  assert.deepEqual(
    said.at(-1)!.actions!.map((a) => a.label),
    ["Redo"],
  );
  assert.deepEqual(followed, ["moved models/fit.jl src/fit.jl"], "the tab and the kept editor state follow");
  assert.equal(h.label().redo, "Redo move of fit.jl");
  await h.redo();
  assert.deepEqual([...d.fs.keys()], ["models/fit.jl"]);
  assert.equal(h.canRedo, false);
  assert.equal(h.canUndo, true);
});

test("a rename in the same folder is named a rename", async () => {
  const d = disk({ "src/plots.jl": "p" });
  const { h, said, msgs } = history(d.ops);
  const step = h.record({ kind: "move", items: [{ from: "src/plot.jl", to: "src/plots.jl" }] });
  assert.equal(h.toast(step).title, "Renamed plot.jl to plots.jl");
  assert.equal(stepLabel(step), "rename of plot.jl");
  d.fs.delete("src/plots.jl"); // git removed it meanwhile
  await h.undo();
  assert.deepEqual(said.at(-1), {
    title: "Couldn't undo the rename",
    detail: "src/plots.jl isn't there now · nothing changed",
    state: "failed",
  });
  assert.equal(msgs.at(-1), "kit.msg.step-failed", "its catalogue message: the app's DocsScope gives Learn more");
  assert.equal(h.canUndo, false, "the file isn't there any more: the step is dropped");
});

test("a file in the way stops the undo, nothing changes, and the step stays to try again", async () => {
  const d = disk({ "models/fit.jl": "f", "src/fit.jl": "new" });
  const { h, said } = history(d.ops);
  h.record({ kind: "move", items: [{ from: "src/fit.jl", to: "models/fit.jl" }] });
  await h.undo();
  assert.deepEqual(said.at(-1), {
    title: "Couldn't undo the move",
    detail: "src/fit.jl is there now · nothing changed",
    state: "failed",
  });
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
  assert.deepEqual(
    { ...h.toast(step), actions: undefined, id: undefined },
    {
      title: "Moved data.csv to the trash",
      detail: "from data/",
      state: "done",
      actions: undefined,
      id: undefined,
      msg: "kit.msg.trashed",
    },
  );
  assert.equal(h.label().undo, "Undo move to trash");
  await h.undo();
  assert.equal(d.fs.get("data/data.csv"), "x,y");
  assert.equal(said.at(-1)!.title, "Restored data.csv");
  assert.deepEqual(followed, ["restored data/data.csv"]);
  await h.redo();
  assert.equal(d.fs.has("data/data.csv"), false);
  assert.deepEqual(followed.at(-1), "trashed data/data.csv");
  d.trash.clear(); // the trash emptied
  await h.undo();
  assert.equal(said.at(-1)!.state, "failed");
  assert.equal(h.canUndo, false, "its trash entry is gone: dropped");
});

test("a copy undone goes to the trash, and a copy changed since still goes, with a warning", async () => {
  const d = disk({ "fit (copy).jl": "f2" });
  const { h, said } = history(d.ops);
  const step = h.record({ kind: "copy", items: [{ path: "fit (copy).jl", expect: "f" }], of: "fit.jl" });
  assert.deepEqual(
    { ...h.toast(step), actions: undefined, id: undefined },
    {
      title: "Duplicated fit.jl",
      detail: "as fit (copy).jl",
      state: "done",
      actions: undefined,
      id: undefined,
      msg: "kit.msg.duplicated",
    },
  );
  await h.undo();
  assert.equal(d.fs.has("fit (copy).jl"), false);
  assert.deepEqual(said.at(-1), {
    title: "Moved fit (copy).jl to the trash",
    detail: "changed since the copy · in the trash",
    state: "warning",
    actions: said.at(-1)!.actions,
  });
  await h.redo();
  assert.equal(d.fs.get("fit (copy).jl"), "f2", "what was typed in it comes back too");
});

test("several rows at once are one step; a new action clears redo; at most 50 steps", async () => {
  const d = disk({ "b/x.jl": "x", "b/y.jl": "y" });
  const { h } = history(d.ops);
  const step = h.record({
    kind: "move",
    items: [
      { from: "a/x.jl", to: "b/x.jl" },
      { from: "a/y.jl", to: "b/y.jl" },
    ],
  });
  assert.equal(h.toast(step).title, "Moved 2 items to b/");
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

// paperboat-ui#485: rows dragged together can be folders, and can come from different folders
test("several rows moved: counted as items, and an undo names their folder only when it is one", async () => {
  for (const [froms, back] of [
    [["a/models", "a/plots", "a/fit.jl"], "a/"],
    [["a/models", "c/plots", "fit.jl"], "their folders"],
  ] as const) {
    const d = disk(Object.fromEntries(froms.map((f) => [`b/${f.slice(f.lastIndexOf("/") + 1)}`, f])));
    const { h, said } = history(d.ops);
    const items = froms.map((from) => ({ from, to: `b/${from.slice(from.lastIndexOf("/") + 1)}` }));
    const step = h.record({ kind: "move", items });
    assert.equal(h.toast(step).title, "Moved 3 items to b/");
    assert.equal(h.label().undo, "Undo move of 3 items");
    await h.undo();
    assert.equal(said.at(-1)!.title, `Moved 3 items back to ${back}`);
    assert.deepEqual([...d.fs.keys()].sort(), [...froms].sort());
  }
});

// paperboat-ui#486: the tree names the dragged rows before the app moves them, and the app may cancel
test("a cancelled drag of several rows joins nothing that follows", () => {
  const { h } = history(disk({}).ops);
  const move = (from: string, to: string) => h.record({ kind: "move", items: [{ from, to }] });
  moveTogether(["a/x", "a/y"]); // dragged, and the app's question cancelled
  move("a/x", "a/x2");
  move("a/y", "a/y2");
  assert.equal(h.size, 2, "two renames, two steps");
  moveTogether(["a/x", "a/y"]);
  h.record({ kind: "create", items: [{ path: "n.md" }] }); // anything else done since: the drag is over
  move("a/x", "b/x");
  move("a/y", "b/y");
  assert.equal(h.size, 5);
  moveTogether(["a/x", "a/y"]); // a drag the app goes through with is still one step
  move("a/x", "c/x");
  move("a/y", "c/y");
  assert.equal(h.size, 6);
  assert.equal(h.label().undo, "Undo move of 2 items");
});

// a refusal changes nothing (the review of #207): what ran before it is put back, so the toast's "nothing changed" is true
test("several rows: one refused partway puts back the ones already done; nothing changed, the step stays", async () => {
  const d = disk({ "b/x": "x", "b/y": "y", x: "newcomer" });
  const { h, said } = history(d.ops);
  h.record({
    kind: "move",
    items: [
      { from: "x", to: "b/x" },
      { from: "y", to: "b/y" },
    ],
  });
  await h.undo();
  assert.deepEqual([...d.fs.keys()].sort(), ["b/x", "b/y", "x"], "y went back to b/");
  assert.deepEqual(said.at(-1), {
    title: "Couldn't undo the move",
    detail: "x is there now · nothing changed",
    state: "failed",
  });
  assert.equal(h.canUndo, true, "the step stays, to try again");
  d.fs.delete("x");
  await h.undo();
  assert.deepEqual([...d.fs.keys()].sort(), ["x", "y"]);
});

test("a carried file goes back to where the move put it when the file itself is refused", async () => {
  const d = disk({ "n/a.md": "a", "n/a.png": "p", "a.md": "newcomer" });
  const { h, said } = history(d.ops);
  h.record({
    kind: "move",
    items: [{ from: "a.md", to: "n/a.md" }],
    carried: { moved: [{ from: "a.png", to: "n/a.png" }] },
  });
  await h.undo();
  assert.deepEqual([...d.fs.keys()].sort(), ["a.md", "n/a.md", "n/a.png"]);
  assert.equal(said.at(-1)!.detail, "a.md is there now · nothing changed");
});

test("a put-back that fails says so, and the step goes", async () => {
  const d = disk({ "b/x": "x", "b/y": "y", x: "newcomer" });
  const ops: FileOps = {
    ...d.ops,
    move: async (from, to, expect) => {
      if (from === "y") throw new Error("the disk is full");
      return d.ops.move(from, to, expect);
    },
  };
  const { h, said } = history(ops);
  h.record({
    kind: "move",
    items: [
      { from: "x", to: "b/x" },
      { from: "y", to: "b/y" },
    ],
  });
  await h.undo();
  assert.equal(
    said.at(-1)!.detail,
    "x is there now · part of it was done",
    'the put-back failed: not "nothing changed"',
  );
  assert.equal(h.canUndo, false, "where it stands isn't the step's any more");
});

test("an error with no reason (the network, a 500) doesn't claim nothing changed", async () => {
  const d = disk({ "b/x": "x" });
  const { h, said } = history({
    ...d.ops,
    move: async () => {
      throw new Error("Failed to fetch");
    },
  });
  h.record({ kind: "move", items: [{ from: "x", to: "b/x" }] });
  await h.undo();
  assert.deepEqual(said.at(-1), { title: "Couldn't undo the move", detail: "Failed to fetch", state: "failed" });
});

test("redo of Move to trash is checked with the stamp the restore left, and warns when it changed", async () => {
  const d = disk({});
  d.trash.set("t9", ["a.jl", "1"]);
  const { h, said } = history(d.ops);
  h.record({ kind: "trash", items: [{ path: "a.jl", id: "t9" }] });
  await h.undo();
  d.fs.set("a.jl", "typed since");
  await h.redo();
  assert.equal(d.fs.has("a.jl"), false);
  assert.deepEqual(
    { ...said.at(-1)!, actions: undefined },
    {
      title: "Moved a.jl to the trash",
      detail: "changed since the undo · in the trash",
      state: "warning",
      actions: undefined,
    },
  );
});

test("the step's toast turns into what happened when undone from the keys; its own key's news is a new toast", async () => {
  const d = disk({ "b/x": "x" });
  const { h, said, ids } = history(d.ops);
  const step = h.record({ kind: "move", items: [{ from: "x", to: "b/x" }] });
  const first = h.toast(step);
  assert.equal(typeof first.id, "number");
  await h.undo();
  assert.equal(ids.at(-1), first.id, "the same toast, updated");
  assert.equal(said.at(-1)!.actions![0].label, "Redo");
  // the toast's own key: that toast leaves (using a key dismisses it), so the news is a toast of its own, not one
  // that would be dismissed under it
  said.at(-1)!.actions![0].run();
  await h.idle();
  assert.notEqual(ids.at(-1), first.id);
  assert.equal(said.at(-1)!.title, "Moved x to b/");
});

test("a toast's Undo is always its own step, wherever the stack is", async () => {
  const d = disk({ a2: "a", b2: "b" });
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
  h.record({
    kind: "custom",
    label: "rename of Tank",
    undo: async () => {
      ran.push("undo");
    },
    redo: async () => {
      ran.push("redo");
    },
  } satisfies FileStep);
  assert.equal(h.label().undo, "Undo rename of Tank");
  await h.undo();
  await h.redo();
  assert.deepEqual(ran, ["undo", "redo"]);
});

test("a step whose change was refused is dropped, also while it is being undone", async () => {
  const d = disk({});
  const { h, said } = history(d.ops);
  const ran: string[] = [];
  const own = (label: string, undo: () => Promise<void> = async () => void ran.push(label)) =>
    h.record({ kind: "custom", label, undo, redo: async () => {} });
  own("first");
  h.drop(own("second"));
  assert.equal(h.label().undo, "Undo first", "the step before it is next");
  assert.equal(h.canRedo, false);
  assert.deepEqual(ran, []);

  // refused while its undo waits for the answer: nothing is said, and it is on neither side
  for (const fails of [false, true]) {
    let answer = () => {};
    const step = own("late", () => new Promise<void>((ok, no) => (answer = fails ? () => no(new Error("x")) : ok)));
    const undone = h.undo();
    await new Promise((r) => setTimeout(r));
    h.drop(step);
    answer();
    await undone;
    assert.equal(h.label().undo, "Undo first");
    assert.equal(h.canRedo, false);
  }
  assert.deepEqual(said, []);
});

test("a step of the app's own can word its toasts (Set the icon of Literature)", async () => {
  const { h } = history(disk({}).ops);
  const step = {
    kind: "custom",
    label: "icon of Literature",
    done: "Set the icon of Literature",
    undone: "Took the icon off Literature",
    undo: async () => {},
    redo: async () => {},
  } satisfies FileStep;
  h.record(step);
  assert.equal(h.toast(step).title, "Set the icon of Literature");
  assert.equal(h.label().undo, "Undo icon of Literature");
  const plain = {
    kind: "custom",
    label: "rename of Tank",
    undo: async () => {},
    redo: async () => {},
  } satisfies FileStep;
  assert.equal(h.toast(plain).title, "Done: rename of Tank");
});

test("the Files menu's Undo and Redo, named, greyed with why", () => {
  const { h } = history(disk({}).ops);
  const [u, r] = fileStepMenu(h);
  assert.deepEqual(
    [u, r].map((x) => typeof x === "object" && "label" in x && [x.label, x.shortcut, x.disabled, x.why]),
    [
      ["Undo", "Ctrl Z", true, "nothing to undo in Files"],
      ["Redo", "Ctrl Shift Z", true, "nothing to redo in Files"],
    ],
  );
  h.record({ kind: "trash", items: [{ path: "a", id: "1" }] });
  const [u2] = fileStepMenu(h);
  assert.equal(typeof u2 === "object" && "label" in u2 && u2.label, "Undo move to trash");
});
