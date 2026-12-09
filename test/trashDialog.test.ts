// The Trash as Files › ⋯ › Trash (n)… opens it (paperboat-ui#220), once for every app: TrashDialog (the list in a
// dialog, the folder and how long it keeps beside the title), keptWords, trashMenuItem and FilesMoreKey (the ⋯ and
// its menu). Articula and Julix each wrote these, and Malachite the words. Driven in jsdom.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  cancelAnimationFrame: (n: number) => clearTimeout(n),
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/trash-dialog-test.mjs");
await build({
  stdin: {
    contents: 'export { FilesMoreKey, TrashDialog, keptWords, trashMenuItem } from "./src/files/index.ts";',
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
const { FilesMoreKey, TrashDialog, keptWords, trashMenuItem } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const DAY = 86400_000;

const LIST = [
  { id: "1", path: "data/data.csv", kind: "file", time: "2026-12-06T12:00:00Z", actor: "Julix" },
  { id: "2", path: "src/old-fit.jl", kind: "file", time: "2026-12-06T10:00:00Z", actor: "Julix" },
];

test("keptWords: the words every app's Trash said, from the server's keep in ms", () => {
  assert.equal(keptWords(30 * DAY), "kept 30 days");
  assert.equal(keptWords(90 * DAY), "kept 90 days");
  assert.equal(keptWords(365 * DAY), "kept a year");
  assert.equal(keptWords(400 * DAY), "kept a year");
  assert.equal(keptWords(null), "kept until emptied");
});

test("trashMenuItem: Trash (n)… with the trash icon, opening the dialog", () => {
  let opened = 0;
  const item = trashMenuItem(3, () => opened++);
  assert.deepEqual(
    { ...item, run: undefined },
    { id: "files.trash", label: "Trash (3)…", icon: "trash", run: undefined },
  );
  item.run();
  assert.equal(opened, 1);
  assert.equal(trashMenuItem(0, () => {}).label, "Trash (0)…");
});

async function dialog(props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const said: string[] = [];
  await act(async () =>
    root.render(
      h(TrashDialog, {
        list: LIST,
        now: Date.parse("2026-12-06T12:00:00Z"),
        onClose: () => said.push("close"),
        onRestore: (t: { path: string }) => said.push(`restore ${t.path}`),
        onDelete: () => {},
        onEmpty: () => {},
        ...props,
      }),
    ),
  );
  return { root, said, box: document.querySelector<HTMLElement>('[role="dialog"]')! };
}

test("TrashDialog: titled Trash, the folder and how long it keeps beside the title, the list without its own head", async () => {
  const { root, box } = await dialog({ where: "~/fitting", keep: 30 * DAY });
  assert.equal(box.getAttribute("aria-label"), "Trash");
  assert.match(box.className, /\bdialog\b.*\btrash-dialog\b/);
  assert.equal(box.querySelector(".dialog-head h2")?.textContent, "Trash");
  assert.equal(box.querySelector(".dialog-aside")?.textContent, "~/fitting · kept 30 days");
  assert.equal(box.querySelector(".trash-head"), null, "the dialog's head says it, not the list's");
  assert.equal(box.querySelectorAll(".trash-row").length, 2);
  await act(async () => root.unmount());
});

test("TrashDialog: keep null is until emptied; unknown keep or no folder leaves only what is known", async () => {
  let d = await dialog({ where: "~/fitting", keep: null });
  assert.equal(d.box.querySelector(".dialog-aside")?.textContent, "~/fitting · kept until emptied");
  await act(async () => d.root.unmount());
  d = await dialog({ where: "~/fitting" });
  assert.equal(d.box.querySelector(".dialog-aside")?.textContent, "~/fitting");
  await act(async () => d.root.unmount());
  d = await dialog({});
  assert.equal(d.box.querySelector(".dialog-aside"), null);
  await act(async () => d.root.unmount());
});

test("TrashDialog: the list's actions and × reach the app", async () => {
  const { root, box, said } = await dialog({ where: "~/fitting", keep: 30 * DAY });
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  await click([...box.querySelectorAll("button")].find((b) => b.textContent === "Restore")!);
  await click(box.querySelector('.dialog-head button[aria-label="Close"]')!);
  assert.deepEqual(said, ["restore data/data.csv", "close"]);
  await act(async () => root.unmount());
});

test("FilesMoreKey: the panel's ⋯, More in Files, opening the Files menu of the file menu's width under it", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let opened = 0;
  await act(async () =>
    root.render(
      h(FilesMoreKey, {
        items: [{ id: "undo", label: "Undo Move to trash", run: () => {} }, "-", trashMenuItem(2, () => opened++)],
      }),
    ),
  );
  const key = host.querySelector("button")!;
  assert.equal(key.getAttribute("aria-label"), "More in Files");
  assert.equal(key.getAttribute("aria-haspopup"), "menu");
  assert.match(key.className, /\bkey\b.*\bsm\b|\bsm\b.*\bkey\b/);
  assert.match(key.className, /\bquiet\b/);
  assert.match(key.className, /\bround\b/);
  await act(async () => {
    key.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  const menu = document.body.querySelector<HTMLElement>('[role="menu"]')!;
  assert.equal(menu.getAttribute("aria-label"), "Files");
  assert.match(menu.className, /\bfiles-more\b/);
  const items = [...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
  assert.ok(items.some((t) => t?.includes("Undo Move to trash")));
  const trash = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((b) =>
    b.textContent?.includes("Trash (2)…"),
  )!;
  await act(async () => {
    trash.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  assert.equal(opened, 1);
  assert.equal(document.body.querySelector('[role="menu"]'), null, "an item runs and closes it");
  await act(async () => root.unmount());
});

test("the CSS: the dialog's width wins over .dialog's, its aside one line; the menu is 280 px", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/files/files.css"), "utf8");
  assert.match(css, /\.dialog\.trash-dialog \{ width: min\(520px, /);
  assert.match(css, /\.trash-dialog \.dialog-aside \{[^}]*text-overflow: ellipsis; white-space: nowrap;/);
  assert.match(css, /\.trash-dialog \.trash-list \{ max-height: 60vh; padding-bottom: 6px; \}/);
  assert.match(css, /\.menu\.files-more \{ width: 280px; box-sizing: border-box; \}/);
});
