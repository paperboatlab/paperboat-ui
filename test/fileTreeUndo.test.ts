// Undo in Files (paperboat-ui#205): with the focus in the tree, Ctrl Z and Ctrl Shift Z (never Ctrl Y) are the file steps'
// undo and redo, and go no further (a canvas's own Ctrl Z doesn't hear them). Edit › Undo knows whether Files or an
// editor had the focus last (undoFocus). Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div><div class=pb-editor><textarea></textarea></div>", {
  pretendToBeVisual: true,
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-undo-test.mjs");
await build({
  stdin: {
    contents:
      'export { FileHistory, FileTree, editUndoLabels, trackUndoFocus, undoFocus, useFileHistory } from "./src/files/index.ts"; export { moveTogether } from "./src/files/history.ts";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { FileHistory, FileTree, editUndoLabels, moveTogether, trackUndoFocus, undoFocus, useFileHistory } = await import(
  pathToFileURL(out).href
);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("Ctrl Z and Ctrl Shift Z in the tree undo and redo the file steps, and stop there", async () => {
  const said: string[] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const entries = [{ path: "fit.jl", name: "fit.jl", depth: 0, kind: "file" }];
  await act(async () =>
    root.render(
      h(FileTree, { entries, actions: { onUndo: () => said.push("undo"), onRedo: () => said.push("redo") } }),
    ),
  );
  let heard = 0;
  const outside = () => {
    heard++;
  };
  window.addEventListener("keydown", outside);
  const row = host.querySelector(".file-row")!;
  const key = (init: KeyboardEventInit) =>
    act(async () => {
      row.dispatchEvent(new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    });
  await key({ key: "z", ctrlKey: true });
  await key({ key: "Z", ctrlKey: true, shiftKey: true });
  await key({ key: "z", metaKey: true });
  assert.deepEqual(said, ["undo", "redo", "undo"]);
  assert.equal(heard, 0, "a window's Ctrl Z (a canvas) doesn't hear it");
  await key({ key: "y", ctrlKey: true });
  assert.equal(said.length, 3, "never Ctrl Y");
  heard = 0;
  await act(async () => root.render(h(FileTree, { entries, actions: {} })));
  await key({ key: "z", ctrlKey: true });
  assert.equal(heard, 1, "without onUndo the tree leaves the key alone");
  window.removeEventListener("keydown", outside);
  await act(async () => root.unmount());
});

test("the last row gone to the trash, the tree keeps the focus and Ctrl Z and Ctrl Shift Z", async () => {
  const stop = trackUndoFocus();
  const said: string[] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const actions = { onDelete: () => {}, onUndo: () => said.push("undo"), onRedo: () => said.push("redo") };
  const show = (entries: object[]) => act(async () => root.render(h(FileTree, { entries, actions })));
  await show([{ path: "fit.jl", name: "fit.jl", depth: 0, kind: "file" }]);
  const key = (init: KeyboardEventInit) =>
    act(async () => {
      document.activeElement!.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
      );
    });
  await act(async () => host.querySelector<HTMLElement>(".file-row")!.focus());
  await key({ key: "Delete" });
  await show([]);
  assert.equal(document.activeElement, host.querySelector(".files-tree"));
  assert.equal(undoFocus(), "files", "Edit › Undo still means Files");
  let heard = 0;
  const outside = () => {
    heard++;
  };
  window.addEventListener("keydown", outside);
  await key({ key: "z", ctrlKey: true });
  await key({ key: "Z", metaKey: true, shiftKey: true });
  assert.deepEqual(said, ["undo", "redo"]);
  assert.equal(heard, 0, "a window's Ctrl Z doesn't hear it");
  window.removeEventListener("keydown", outside);
  stop();
  await act(async () => root.unmount());
});

test("undoFocus: where the focus was last, Files or an editor", async () => {
  const stop = trackUndoFocus();
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(h(FileTree, { entries: [{ path: "a", name: "a", depth: 0, kind: "file" }], actions: {} })),
  );
  host.querySelector<HTMLElement>(".file-row")!.focus();
  assert.equal(undoFocus(), "files");
  document.querySelector<HTMLElement>(".pb-editor textarea")!.focus();
  assert.equal(undoFocus(), "editor");
  document.body.focus();
  assert.equal(undoFocus(), "editor", "a press elsewhere (a menu) keeps the last of the two");
  stop();
  await act(async () => root.unmount());
});

test("Edit › Undo's words follow the focus: the file step's name in Files, typing in an editor", async () => {
  const stop = trackUndoFocus();
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(h(FileTree, { entries: [{ path: "fit.jl", name: "fit.jl", depth: 0, kind: "file" }], actions: {} })),
  );
  const steps = new FileHistory({
    move: async () => {},
    trash: async () => ({ id: "1", path: "" }),
    restore: async () => ({ path: "" }),
  });
  steps.record({ kind: "move", items: [{ from: "src/fit.jl", to: "models/fit.jl" }] });
  (host.querySelector("[role=treeitem]") as HTMLElement).focus();
  assert.deepEqual(editUndoLabels(steps), { files: true, undo: "Undo move of fit.jl", redo: "Redo" });
  (document.querySelector(".pb-editor textarea") as HTMLElement).focus();
  assert.deepEqual(editUndoLabels(steps), { files: false, undo: "Undo typing", redo: "Redo typing" });
  await act(async () => root.unmount());
  stop();
});

test("what useFileHistory draws follows the focus by itself: an app listens for nothing", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const ops = { move: async () => {}, trash: async () => ({ id: "1", path: "" }), restore: async () => ({ path: "" }) };
  let steps: InstanceType<typeof FileHistory>;
  const EditMenu = () => {
    steps = useFileHistory(ops);
    return h("output", null, editUndoLabels(steps).undo);
  };
  await act(async () =>
    root.render(
      h(
        "div",
        null,
        h(EditMenu),
        h(FileTree, { entries: [{ path: "fit.jl", name: "fit.jl", depth: 0, kind: "file" }], actions: {} }),
      ),
    ),
  );
  await act(async () => steps.record({ kind: "move", items: [{ from: "src/fit.jl", to: "models/fit.jl" }] }));
  const says = () => host.querySelector("output")!.textContent;
  const focus = (el: Element) => act(async () => (el as HTMLElement).focus());
  await focus(document.querySelector(".pb-editor textarea")!);
  assert.equal(says(), "Undo typing");
  await focus(host.querySelector("[role=treeitem]")!);
  assert.equal(says(), "Undo move of fit.jl");
  await focus(document.querySelector(".pb-editor textarea")!);
  assert.equal(says(), "Undo typing");
  await act(async () => root.unmount());
});

test("Delete on a row (paperboat-ui#232): once it is gone, the row in its place takes the focus, so Ctrl Z in the tree undoes at once", async () => {
  const said: string[] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const file = (p: string) => ({ path: p, name: p, depth: 0, kind: "file" });
  let entries = [file("a.md"), file("b.md"), file("c.md")];
  const actions = { onDelete: (e: { path: string }) => said.push(`delete ${e.path}`), onUndo: () => said.push("undo") };
  const draw = () => act(async () => root.render(h(FileTree, { entries, actions })));
  await draw();
  const rowOf = (p: string) => host.querySelector<HTMLElement>(`.file-row[data-path="${p}"]`)!;
  rowOf("b.md").focus();
  await act(async () => {
    rowOf("b.md").dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }),
    );
  });
  await draw(); // the app's trash is a round trip: the row is still there
  assert.equal(document.activeElement, rowOf("b.md"));
  entries = [file("a.md"), file("c.md")];
  await draw();
  assert.equal(document.activeElement, rowOf("c.md"), "the row now in its place");
  await act(async () => {
    document.activeElement!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }),
    );
  });
  assert.deepEqual(said, ["delete b.md", "undo"]);
  // the last row: the one before it; and focus somewhere else meanwhile stays there
  rowOf("c.md").focus();
  await act(async () => {
    rowOf("c.md").dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }),
    );
  });
  entries = [file("a.md")];
  await draw();
  assert.equal(document.activeElement, rowOf("a.md"));
  rowOf("a.md").dispatchEvent(
    new dom.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }),
  );
  document.querySelector<HTMLElement>(".pb-editor textarea")!.focus();
  entries = [];
  await draw();
  assert.equal(document.activeElement, document.querySelector(".pb-editor textarea"), "a focus taken meanwhile stays");
  await act(async () => root.unmount());
});

// paperboat-ui#486: an app's Rename may ask for a whole path, so it can move a row to another folder
test("asking to rename ends a drag left open: what Rename then moves isn't joined to it", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const entries = ["x", "y"].map((p) => ({ path: p, name: p, depth: 0, kind: "file" }));
  const asked: string[] = [];
  const actions = { onRename: (e: { path: string }) => asked.push(e.path) };
  await act(async () => root.render(h(FileTree, { entries, actions })));
  const steps = new FileHistory({
    move: async () => {},
    trash: async () => ({ id: "1", path: "" }),
    restore: async () => ({ path: "" }),
  });
  moveTogether(["x", "y"]); // as the drop does; the app's question is cancelled
  for (const p of ["x", "y"]) {
    await act(async () => {
      host
        .querySelector(`.file-row[data-path="${p}"]`)!
        .dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "F2", bubbles: true, cancelable: true }));
    });
    steps.record({ kind: "move", items: [{ from: p, to: `old/${p}` }] });
  }
  assert.deepEqual(asked, ["x", "y"]);
  assert.equal(steps.size, 2);
  await act(async () => root.unmount());
});
