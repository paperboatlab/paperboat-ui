// The file tree's Space and Backspace keys: Space alone chooses the row or lets it go, on every system (julix#142),
// and ⌘ Backspace moves it to the trash on a Mac only (paperboat-ui#398). Driven in jsdom.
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
const rows = [E("src", 0, "folder"), E("src/a.jl", 1), E("src/b.jl", 1), E("README.md")];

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
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-keys-test.mjs");
await build({
  stdin: {
    contents: 'export { FileTree } from "./src/files/index.ts";',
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
const { FileTree } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const system = (platform: "darwin" | "linux" | "win32") => {
  (dom.window as unknown as { paperboatWindow: { platform: string } }).paperboatWindow = { platform };
};

async function mount() {
  const opened: string[] = [],
    deleted: string[] = [],
    told: string[][] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(
      h(FileTree, {
        entries: rows,
        active: "README.md",
        ariaLabel: "Files",
        closed: false,
        actions: {
          onOpen: (e: FileEntry) => opened.push(e.path),
          onDelete: (e: FileEntry) => deleted.push(e.path),
        },
        onSelect: (chosen: FileEntry[]) => told.push(chosen.map((e) => e.path)),
      }),
    ),
  );
  const row = (p: string) => host.querySelector<HTMLElement>(`[role=treeitem][data-path="${p}"]`)!;
  const key = (target: Element, init: KeyboardEventInit) =>
    act(async () => {
      target.dispatchEvent(new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    });
  return { host, root, opened, deleted, told, row, key };
}

for (const platform of ["darwin", "linux", "win32"] as const) {
  test(`${platform}: Space alone chooses the row and lets it go; Enter still opens it`, async () => {
    system(platform);
    const t = await mount();
    await t.key(t.row("src/a.jl"), { key: " ", code: "Space" });
    assert.deepEqual(t.told.at(-1), ["src/a.jl"]);
    await t.key(t.row("src/b.jl"), { key: " ", code: "Space" });
    assert.deepEqual(t.told.at(-1), ["src/a.jl", "src/b.jl"]);
    await t.key(t.row("src/a.jl"), { key: " ", code: "Space" });
    assert.deepEqual(t.told.at(-1), ["src/b.jl"], "a second Space takes it out again");
    assert.deepEqual(t.opened, [], "Space opens nothing");
    await t.key(t.row("src/a.jl"), { key: "Enter" });
    assert.deepEqual(t.opened, ["src/a.jl"]);
    await act(async () => t.root.unmount());
  });
}

for (const platform of ["linux", "win32"] as const)
  test(`${platform}: Ctrl Space still chooses the row`, async () => {
    system(platform);
    const t = await mount();
    await t.key(t.row("src/a.jl"), { key: " ", ctrlKey: true });
    assert.deepEqual(t.told.at(-1), ["src/a.jl"]);
    await t.key(t.row("src/a.jl"), { key: " ", ctrlKey: true });
    assert.deepEqual(t.told.at(-1), []);
    await act(async () => t.root.unmount());
  });

test("a space typed in a field inside the tree chooses nothing", async () => {
  system("darwin");
  const t = await mount();
  const input = document.createElement("input");
  t.row("src/a.jl").appendChild(input);
  await t.key(input, { key: " " });
  await t.key(input, { key: "Backspace", metaKey: true });
  assert.deepEqual(t.told, []);
  assert.deepEqual(t.deleted, []);
  await act(async () => t.root.unmount());
});

test("darwin: ⌘ Backspace moves the row to the trash; Backspace alone goes up a folder; Delete still deletes", async () => {
  system("darwin");
  const t = await mount();
  t.row("src/a.jl").focus();
  await t.key(t.row("src/a.jl"), { key: "Backspace" });
  assert.deepEqual(t.deleted, [], "Backspace alone never deletes");
  assert.equal(document.activeElement, t.row("src"), "it goes up to the folder");
  await t.key(t.row("src/a.jl"), { key: "Backspace", metaKey: true });
  assert.deepEqual(t.deleted, ["src/a.jl"]);
  await t.key(t.row("src/b.jl"), { key: "Backspace", ctrlKey: true });
  await t.key(t.row("src/b.jl"), { key: "Backspace", metaKey: true, shiftKey: true });
  assert.deepEqual(t.deleted, ["src/a.jl"], "Control or Shift Backspace is not the key");
  await t.key(t.row("src/b.jl"), { key: "Delete" });
  assert.deepEqual(t.deleted, ["src/a.jl", "src/b.jl"]);
  await act(async () => t.root.unmount());
});

for (const platform of ["linux", "win32"] as const)
  test(`${platform}: Ctrl Backspace deletes nothing; Delete still does`, async () => {
    system(platform);
    const t = await mount();
    await t.key(t.row("src/a.jl"), { key: "Backspace", ctrlKey: true });
    await t.key(t.row("src/a.jl"), { key: "Backspace", metaKey: true });
    assert.deepEqual(t.deleted, []);
    await t.key(t.row("src/a.jl"), { key: "Delete" });
    assert.deepEqual(t.deleted, ["src/a.jl"]);
    await act(async () => t.root.unmount());
  });
