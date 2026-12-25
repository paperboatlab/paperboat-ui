// The hub's files as a card (HubFiles) take the tree's Move to trash, its undo and the head's Trash, as an app's Files
// panel does: Delete on a row, Ctrl Z, ⋯ with the steps and the trash, and the files listed again after each. In jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM('<!doctype html><button class="ws-well"></button><input id=q><div id=r></div>', {
  pretendToBeVisual: true,
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
// jsdom lays nothing out; focusFiles asks for a tree that has a size
for (const k of ["offsetWidth", "offsetHeight"] as const)
  Object.defineProperty(dom.window.HTMLElement.prototype, k, { get: () => 100, configurable: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-files-trash-test.mjs");
await build({
  stdin: {
    contents: `export { fileStepMenu, trashMenuItem, useFileHistory } from "./src/files/index.ts";
      export { HubFiles } from "./src/workspace/HubFiles.tsx";
      export { useCanvasHotkeys } from "./src/canvas/canvasHotkeys.ts";`,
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
const { HubFiles, fileStepMenu, trashMenuItem, useCanvasHotkeys, useFileHistory } = await import(
  pathToFileURL(out).href
);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

type Row = { path: string; name: string; depth: number; kind: "file" };
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 40))));

/** An app with a folder of three files, its trash, and the card over it. */
async function app({ open = true } = {}) {
  let files = ["a.psf", "b.psf", "c.csv"];
  const trash = new Map<string, string>(),
    seen = { lists: 0, closed: 0, dialog: 0, trash: [] as string[], canvas: [] as string[] };
  const ops = {
    move: async () => {},
    trash: async (p: string) => {
      files = files.filter((f) => f !== p);
      const id = `t${trash.size + 1}`;
      trash.set(id, p);
      seen.trash.push(p);
      return { id, path: p };
    },
    restore: async (id: string, to: string) => {
      files = [...files, to].sort();
      trash.delete(id);
      return { path: to };
    },
  };
  let show = (_: boolean) => {};
  function App() {
    const [version, setVersion] = useState(0);
    const [shown, setShown] = useState(open);
    show = setShown;
    const again = () => setVersion((n: number) => n + 1);
    const steps = useFileHistory(ops, { follow: { done: again } });
    // the canvas under the card, with a block picked
    useCanvasHotkeys({
      hasSelection: true,
      onDelete: () => seen.canvas.push("delete"),
      onSelectAll: () => seen.canvas.push("all"),
      onRotateCW: () => seen.canvas.push("rotate"),
    });
    const remove = async (e: { path: string }) => {
      const r = await ops.trash(e.path);
      steps.record({ kind: "trash", items: [{ path: r.path, id: r.id }] });
      again();
    };
    return h(HubFiles, {
      open: shown,
      name: "Furuta Lab",
      load: async () => {
        seen.lists++;
        return files.map((p): Row => ({ path: p, name: p, depth: 0, kind: "file" }));
      },
      version,
      onOpen: () => {},
      onClose: () => seen.closed++,
      menu: (entry?: { path: string }) => [
        { id: "open", label: "Open", run: () => {} },
        "-",
        { id: "trash", label: "Move to trash", icon: "trash", shortcut: "Delete", disabled: !entry, run: () => {} },
      ],
      onSelect: () => {},
      actions: { onDelete: remove, onUndo: () => void steps.undo(), onRedo: () => void steps.redo() },
      more: [...fileStepMenu(steps), "-", trashMenuItem(trash.size, () => seen.dialog++)],
    });
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(App)));
  await settle();
  const rows = () => [...document.querySelectorAll<HTMLElement>("[role=treeitem]")].map((r) => r.dataset.path);
  const row = (p: string) => document.querySelector<HTMLElement>(`[role=treeitem][data-path="${p}"]`)!;
  const key = async (init: KeyboardEventInit) => {
    await act(async () => {
      document.activeElement!.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
      );
    });
    await settle();
  };
  const items = () => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const item = async (label: RegExp) => {
    await act(async () =>
      items()
        .find((i) => label.test(i.textContent ?? ""))!
        .click(),
    );
    await settle();
  };
  const more = () => act(async () => document.querySelector<HTMLElement>(".hub-fly-head .files-more-key")!.click());
  return { seen, rows, row, key, items, item, more, show: (o: boolean) => act(async () => show(o)), root };
}

test("Delete on a row moves the file to the trash, the card stays with the next row, and Ctrl Z there brings it back", async () => {
  const t = await app();
  assert.deepEqual(t.rows(), ["a.psf", "b.psf", "c.csv"]);
  t.row("b.psf").focus();
  await t.key({ key: "Delete" });
  assert.deepEqual(t.seen.trash, ["b.psf"]);
  assert.deepEqual(t.rows(), ["a.psf", "c.csv"], "listed again");
  assert.equal(document.activeElement, t.row("c.csv"), "the row in its place has the focus");
  await t.key({ key: "z", ctrlKey: true });
  assert.deepEqual(t.rows(), ["a.psf", "b.psf", "c.csv"]);
  await t.key({ key: "z", ctrlKey: true, shiftKey: true });
  assert.deepEqual(t.rows(), ["a.psf", "c.csv"], "Ctrl Shift Z does it again");
  assert.equal(t.seen.closed, 0);
  await act(async () => t.root.unmount());
});

test("Move to trash in a row's menu, and undo, redo and Trash (n)… in the card's ⋯", async () => {
  const t = await app();
  await act(async () => {
    t.row("a.psf").dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  await t.item(/^Move to trash/);
  assert.deepEqual(t.rows(), ["b.psf", "c.csv"]);
  await t.more();
  assert.deepEqual(
    t.items().map((i) => i.textContent),
    ["Collapse all", "Undo move to trashCtrl Z", "RedoCtrl Shift Z", "Trash (1)…"],
  );
  await t.item(/^Undo/);
  assert.deepEqual(t.rows(), ["a.psf", "b.psf", "c.csv"]);
  await t.more();
  await t.item(/^Trash \(0\)/);
  assert.equal(t.seen.dialog, 1);
  await act(async () => t.root.unmount());
});

test("files listed again take no focus from where it is; the card takes it only as it opens", async () => {
  const t = await app({ open: false });
  document.getElementById("q")!.focus();
  await t.show(true);
  await settle();
  assert.equal(document.activeElement, t.row("a.psf"));
  t.row("a.psf").focus();
  const lists = t.seen.lists;
  await act(async () => {
    t.row("a.psf").dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Delete", bubbles: true }));
    document.getElementById("q")!.focus(); // on to something else while the server works
  });
  await settle();
  assert.equal(t.seen.lists, lists + 1);
  assert.equal(document.activeElement!.id, "q");
  await act(async () => t.root.unmount());
});

test("a key in the files is not the canvas's too: Delete there leaves the picked block", async () => {
  const t = await app();
  t.row("b.psf").focus();
  await t.key({ key: "r" });
  await t.key({ key: "Delete" });
  await t.key({ key: "a", ctrlKey: true });
  assert.deepEqual([t.seen.trash, t.seen.canvas], [["b.psf"], []]);
  (document.activeElement as HTMLElement).blur();
  await t.key({ key: "Delete" });
  assert.deepEqual(t.seen.canvas, ["delete"], "the canvas's again once the focus is out of the files");
  await act(async () => t.root.unmount());
});
