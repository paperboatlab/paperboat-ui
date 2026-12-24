// Delete with several rows chosen (paperboat-ui#440): the key and the menu take them all, a folder and what it holds
// once; on a row that isn't chosen, that row alone. An app that moves one entry at a time and records a step for each
// (every app of the kit) gets one toast, whose Undo brings them all back. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { FileEntry } from "../src/files/FileTree.tsx";

const E = (p: string, depth = 0, kind: "file" | "folder" = "file"): FileEntry => ({
  path: p,
  name: p.split("/").pop()!,
  depth,
  kind,
});
const ALL = [E("src", 0, "folder"), E("src/a.jl", 1), E("src/b.jl", 1), E("c.jl"), E("d.jl"), E("e.jl")];

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-delete-test.mjs");
await build({
  stdin: {
    contents: 'export { FileHistory, FileTree } from "./src/files/index.ts";',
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
const { FileHistory, FileTree } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

type News = { id: number; title: string; detail?: string; actions?: { label: string; run: () => void }[] };

/** An app as the kit's apps are: its tree's `onDelete` takes one entry, trashes it, and records and says that step.
 *  `root`: the rows' paths are whole ones and the trash's are from the folder, as in Articula. `stuck`: the server
 *  can't move that one, and the app says its words. */
async function app({
  root = "",
  menu,
  many,
  stuck,
}: {
  root?: string;
  menu?: boolean;
  many?: boolean;
  stuck?: string;
} = {}) {
  let there = ALL.map((e) => ({ ...e, path: root + e.path }));
  const bin = new Map<string, FileEntry[]>(),
    toasts = new Map<number, News>(),
    asked: string[] = [],
    sets: string[][] = [],
    waiting: (() => void)[] = [];
  const host = document.getElementById("r")!,
    tree = createRoot(host);
  const show = (n: News) => toasts.set(n.id, n);
  const under = (e: FileEntry, p: string) => e.path === p || e.path.startsWith(`${p}/`);
  const trash = async (rel: string) => {
    if (rel === stuck) throw new Error(`${rel} couldn't go to the trash: the disk is full`);
    const gone = there.filter((e) => under(e, root + rel));
    bin.set(rel, gone);
    there = there.filter((e) => !gone.includes(e));
    return { id: rel, path: rel };
  };
  const steps = new FileHistory(
    {
      move: async () => {},
      trash,
      restore: async (id: string) => {
        there = ALL.map((e) => ({ ...e, path: root + e.path })).filter(
          (e) => there.some((x) => x.path === e.path) || bin.get(id)!.some((x) => x.path === e.path),
        );
        return { path: id };
      },
    },
    { show },
  );
  const onDelete = (e: FileEntry) => {
    asked.push(e.path);
    // the server's round trip: the answers come later, one by one
    waiting.push(() => {
      void trash(e.path.slice(root.length)).then(
        (r) => show(steps.toast(steps.record({ kind: "trash", items: [r] }))),
        (error: Error) => show({ id: -1, title: error.message }),
      );
    });
  };
  const actions = {
    onDelete,
    onUndo: () => void steps.undo(),
    ...(many
      ? {
          onDeleteMany: (es: FileEntry[]) => {
            sets.push(es.map((e) => e.path));
            es.forEach(onDelete);
          },
        }
      : {}),
  };
  const draw = () =>
    act(async () =>
      tree.render(
        h(FileTree, {
          entries: there,
          actions,
          closed: false,
          compact: false,
          onSelect: () => {},
          ...(menu
            ? {
                menu: (e?: FileEntry) => [
                  { id: "open", label: "Open", run: () => {} },
                  { id: "trash", label: "Move to trash", shortcut: "Del", run: () => e && onDelete(e) },
                ],
              }
            : {}),
        }),
      ),
    );
  await draw();
  const row = (p: string) => host.querySelector<HTMLElement>(`[role=treeitem][data-path="${root + p}"]`)!;
  const fire = async (el: Element, event: Event) => {
    await act(async () => {
      el.dispatchEvent(event);
    });
  };
  const choose = async (...paths: string[]) => {
    for (const p of paths)
      await fire(row(p), new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
  };
  const key = (p: string, init: KeyboardEventInit) =>
    fire(row(p), new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  const rightClick = (p: string) =>
    fire(row(p), new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  const menuItem = (words: string) =>
    [...host.querySelectorAll<HTMLElement>("[role=menuitem]")].find((b) => b.textContent!.startsWith(words))!;
  const answer = async () => {
    for (const run of waiting.splice(0)) {
      await act(async () => {
        run();
        await new Promise((r) => setTimeout(r));
      });
      await draw();
    }
  };
  const shown = () => there.map((e) => e.path.slice(root.length));
  const end = () => act(async () => tree.unmount());
  return { toasts, asked, sets, steps, row, choose, key, rightClick, menuItem, fire, answer, draw, shown, end };
}

const said = (toasts: Map<number, News>) => [...toasts.values()].map((t) => t.title);

test("Delete on a chosen row moves every chosen row to the trash: one toast, whose Undo brings them all back", async () => {
  const t = await app();
  await t.choose("c.jl", "d.jl", "src/a.jl");
  t.row("d.jl").focus();
  await t.key("d.jl", { key: "Delete" });
  assert.deepEqual(t.asked, ["src/a.jl", "c.jl", "d.jl"]);
  await t.answer();
  assert.deepEqual(t.shown(), ["src", "src/b.jl", "e.jl"]);
  assert.deepEqual(said(t.toasts), ["Moved 3 items to the trash"]);
  assert.equal(document.activeElement?.getAttribute("data-path"), "e.jl", "the focus stays in the tree");
  await act(async () => {
    [...t.toasts.values()][0].actions![0].run();
    await t.steps.idle();
  });
  await t.draw();
  assert.deepEqual(
    t.shown(),
    ALL.map((e) => e.path),
  );
  await t.end();
});

test("a folder and a file in it, both chosen, go once; Delete on a row not chosen takes that row alone", async () => {
  const t = await app();
  await t.choose("src", "src/a.jl", "c.jl");
  await t.key("e.jl", { key: "Delete" });
  assert.deepEqual(t.asked, ["e.jl"]);
  await t.answer();
  assert.deepEqual(said(t.toasts), ["Moved e.jl to the trash"]);
  await t.key("src/a.jl", { key: "Delete" });
  assert.deepEqual(t.asked.slice(1), ["src", "c.jl"], "the file goes with its folder");
  await t.answer();
  assert.deepEqual(t.shown(), ["d.jl"]);
  assert.deepEqual(said(t.toasts).at(-1), "Moved 2 items to the trash");
  assert.equal(t.steps.size, 2);
  await t.end();
});

test("Move to trash in the menu counts the chosen rows and takes them all, an app's own menu too", async () => {
  for (const menu of [false, true]) {
    const t = await app({ menu });
    await t.choose("c.jl", "d.jl", "e.jl");
    await t.rightClick("d.jl");
    const item = t.menuItem("Move 3 items to trash");
    assert.ok(item, `the ${menu ? "app's" : "kit's"} menu counts them`);
    await t.fire(item, new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    assert.deepEqual(t.asked, ["c.jl", "d.jl", "e.jl"]);
    await t.answer();
    assert.deepEqual(said(t.toasts), ["Moved 3 items to the trash"]);
    await t.end();
  }
});

test("a row not chosen keeps the menu's own words", async () => {
  const t = await app({ menu: true });
  await t.choose("c.jl", "d.jl");
  await t.rightClick("e.jl");
  await t.fire(t.menuItem("Move to trash"), new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.deepEqual(t.asked, ["e.jl"]);
  await t.end();
});

test("one row gone by an app's own Move to trash: the row now in its place has the focus, and Ctrl Z there undoes", async () => {
  // c.jl alone; then e.jl, not one of the two chosen
  for (const { chosen, gone, next } of [
    { chosen: [], gone: "c.jl", next: "d.jl" },
    { chosen: ["c.jl", "d.jl"], gone: "e.jl", next: "d.jl" },
  ]) {
    const t = await app({ menu: true });
    await t.choose(...chosen);
    await t.rightClick(gone);
    const item = t.menuItem("Move to trash");
    item.focus(); // as a press on it does
    await t.fire(item, new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    assert.deepEqual(t.asked, [gone]);
    await t.answer();
    assert.equal(document.activeElement?.getAttribute("data-path"), next, `the focus after ${gone} went`);
    await t.key(next, { key: "z", ctrlKey: true });
    await act(async () => t.steps.idle());
    await t.draw();
    assert.ok(t.shown().includes(gone), `Ctrl Z brings ${gone} back`);
    await t.end();
  }
});

test("onDeleteMany takes the whole set; rows with whole paths and a trash with folder paths are one step too", async () => {
  const t = await app({ root: "/home/me/ws/", many: true });
  await t.choose("c.jl", "d.jl");
  await t.key("c.jl", { key: "Delete" });
  assert.deepEqual(t.sets, [["/home/me/ws/c.jl", "/home/me/ws/d.jl"]]);
  await t.answer();
  assert.deepEqual(said(t.toasts), ["Moved 2 items to the trash"]);
  await t.key("e.jl", { key: "Delete" });
  assert.equal(t.sets.length, 1, "one row is onDelete's");
  await t.answer();
  assert.equal(t.steps.size, 2);
  await t.end();
});

test("an undo before the last answer: what comes after is a step of its own", async () => {
  const t = await app();
  await t.choose("c.jl", "d.jl");
  await t.key("c.jl", { key: "Delete" });
  const first = t.steps.record({ kind: "trash", items: [{ path: "c.jl", id: "c.jl" }] });
  await act(async () => {
    await t.steps.undoStep(first);
  });
  t.steps.record({ kind: "trash", items: [{ path: "d.jl", id: "d.jl" }] });
  assert.equal(t.steps.size, 1);
  assert.equal(t.steps.label().undo, "Undo move to trash");
  t.steps.record({ kind: "move", items: [{ from: "e.jl", to: "src/e.jl" }] });
  assert.equal(t.steps.size, 2);
  await t.end();
});

test("one of the chosen can't go: it stays, the toast says so, and the others are one step with one Undo", async () => {
  for (const stuck of ["c.jl", "e.jl"]) {
    const t = await app({ stuck });
    await t.choose("c.jl", "d.jl", "e.jl");
    await t.key("d.jl", { key: "Delete" });
    await t.answer();
    assert.deepEqual(t.shown(), ["src", "src/a.jl", "src/b.jl", stuck]);
    assert.deepEqual(said(t.toasts).sort(), [
      "Moved 2 items to the trash",
      `${stuck} couldn't go to the trash: the disk is full`,
    ]);
    assert.equal(t.steps.size, 1);
    await act(async () => {
      await t.steps.undo();
    });
    await t.draw();
    assert.deepEqual(
      t.shown(),
      ALL.map((e) => e.path),
    );
    await t.end();
  }
});
