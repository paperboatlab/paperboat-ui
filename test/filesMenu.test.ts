// The FileTree with an app's own menu (`menu`), in jsdom: a press on one of its items runs it. The tree closes its
// menu on any press in the document; the menu's own presses must not reach that, or the item is gone before its click.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  innerWidth: 1280,
  innerHeight: 800,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/files-menu-test.mjs");
await build({
  stdin: {
    contents:
      'export { FileTree } from "./src/files/FileTree.tsx"; export { act, createElement as h } from "react"; export { createRoot } from "react-dom/client";',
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
  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty", ".ttf": "empty" },
});
const { FileTree, act, h, createRoot } = await import(pathToFileURL(out).href);

test("an app's own file menu: pressing an item runs it (the tree's close-on-press doesn't swallow it)", async () => {
  let ran = 0;
  const root = createRoot(document.getElementById("r")!);
  await act(async () =>
    root.render(
      h(FileTree, {
        entries: [{ path: "Furuta.mo", name: "Furuta", depth: 0, kind: "folder" }],
        actions: {},
        menu: () => [
          {
            id: "check",
            label: "Check all",
            run: () => {
              ran++;
            },
          },
        ],
      }),
    ),
  );
  const row = document.querySelector('[role="treeitem"]')!;
  await act(async () => {
    row.dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true, clientX: 10, clientY: 10 }));
  });
  const item = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent?.includes("Check all"))!;
  assert.ok(item, "the menu is open");
  // a real press: pointerdown, then click
  await act(async () => {
    item.dispatchEvent(new dom.window.Event("pointerdown", { bubbles: true }));
  });
  const still = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent?.includes("Check all"));
  await act(async () => {
    (still ?? item).dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  assert.equal(ran, 1);
  await act(async () => root.unmount());
});
