// The Files head (paperboat-ui#381): an app declares its actions, the kit decides which get a key (New file, New
// folder) and which go in ⋯ (Filter, Collapse all, then the app's own); a filter that is on marks ⋯ and shows a chip
// that clears it; every key is one size and one shape. The model is pure; the head is driven in jsdom.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { filesHead, keyTitle, tidy } from "../src/files/filesHead.ts";
import type { MenuEntry, MenuItem } from "../src/menus/Menu.tsx";

const item = (id: string, label = id, more: Partial<MenuItem> = {}): MenuItem => ({
  id,
  label,
  run: () => {},
  ...more,
});
const ids = (entries: MenuEntry[]) =>
  entries.map((e) => (typeof e === "string" ? e : "id" in e ? e.id : "group" in e ? e.group : e.note));

test("filesHead: New file and New folder get a key, in that order; everything else goes in ⋯", () => {
  const head = filesHead([
    item("trash"),
    item("new-folder", "New folder"),
    item("order"),
    item("new-file", "New note", { shortcut: "Ctrl N" }),
  ]);
  assert.deepEqual(
    head.keys.map((k) => k.id),
    ["new-file", "new-folder"],
  );
  assert.deepEqual(
    head.keys.map((k) => k.title),
    ["New note (Ctrl N)", "New folder"],
  );
  assert.deepEqual(
    head.keys.map((k) => k.icon),
    ["new-file", "new-folder"],
  );
  assert.deepEqual(ids(head.more), ["trash", "order"], "in the order the app declared them");
  assert.equal(head.marked, false);
});

test("filesHead: the kit's Filter and Collapse all come first in ⋯, a line, then the app's own", () => {
  let collapsed = 0;
  const head = filesHead([item("files.undo"), "-", item("files.trash"), item("new-file")], {
    filter: { label: "Important files only", on: false, toggle: () => {} },
    collapseAll: () => collapsed++,
  });
  assert.deepEqual(ids(head.more), ["filter", "collapse-all", "-", "files.undo", "-", "files.trash"]);
  const [filter, collapse] = head.more as MenuItem[];
  assert.equal(filter.label, "Important files only");
  assert.equal(filter.checked, false);
  assert.equal(collapse.label, "Collapse all");
  collapse.run();
  assert.equal(collapsed, 1);
});

test("filesHead: a filter that is on is checked and marks ⋯; Filter runs its toggle", () => {
  let flips = 0;
  const head = filesHead([], { filter: { label: "Important files only", on: true, toggle: () => flips++ } });
  assert.equal(head.marked, true);
  const filter = head.more[0] as MenuItem;
  assert.equal(filter.checked, true);
  filter.run();
  assert.equal(flips, 1);
});

test("filesHead: an item keeps its key, its check, its submenu and why it is greyed", () => {
  const sub = [item("by-name", "By name")];
  const head = filesHead([
    item("order", "Order", { sub }),
    item("files.undo", "Undo", { shortcut: "Ctrl Z", disabled: true, why: "nothing to undo in Files" }),
  ]);
  const [order, undo] = head.more as MenuItem[];
  assert.equal(order.sub, sub);
  assert.equal(undo.shortcut, "Ctrl Z");
  assert.equal(undo.disabled, true);
  assert.equal(undo.why, "nothing to undo in Files");
});

test("filesHead: nothing declared, nothing shown; no stray lines in ⋯", () => {
  assert.deepEqual(filesHead(), { keys: [], more: [], marked: false });
  assert.deepEqual(ids(filesHead(["-", item("a"), "-", "-", item("b"), "-"]).more), ["a", "-", "b"]);
  assert.deepEqual(tidy(["-"]), []);
  assert.equal(keyTitle({ label: "New file", shortcut: "Ctrl N" }), "New file (Ctrl N)");
});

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
const out = path.join(import.meta.dirname, "../node_modules/.cache/files-head-test.mjs");
await build({
  stdin: {
    contents:
      'export { FilesChip, FilesHeadKeys, FilesPanel, FileRail, trashMenuItem } from "./src/files/index.ts"; export { HubFiles } from "./src/workspace/HubFiles.tsx";',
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
const { FilesChip, FilesPanel, FileRail, trashMenuItem } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const click = (el: Element) =>
  act(async () => {
    el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }));
  });
const keysOf = (box: ParentNode) => [...box.querySelectorAll<HTMLElement>(".panel-head .tools .key")];
const mount = async (el: unknown) => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(el as never));
  return { host, root };
};

test("FilesPanel: New note, New folder and ⋯ in the head, then the hide key: all one size and one shape", async () => {
  const said: string[] = [];
  const { host, root } = await mount(
    h(
      FilesPanel,
      {
        name: "Files",
        side: "left",
        onHidden: () => {},
        actions: [
          item("new-file", "New note", { shortcut: "Ctrl N", run: () => said.push("new note") }),
          item("new-folder", "New folder", { run: () => said.push("new folder") }),
          item("files.trash", "Trash (2)…", { icon: "trash", run: () => said.push("trash") }),
        ],
        collapseAll: () => said.push("collapse"),
        filter: { label: "Important files only", on: false, toggle: () => said.push("filter") },
      },
      h("div", { className: "files-tree" }),
    ),
  );
  const keys = keysOf(host);
  assert.deepEqual(
    keys.map((k) => k.getAttribute("aria-label")),
    ["New note (Ctrl N)", "New folder", "More in Files"],
  );
  for (const k of keys) {
    assert.match(k.className, /\bfiles-key\b/, "one class: the same size and shape");
    assert.match(k.className, /\bsm\b/);
    assert.match(k.className, /\bquiet\b/);
    assert.equal(k.getAttribute("aria-pressed"), null, "no pressed ring on any of them");
  }
  assert.ok(host.querySelector(".panel-head .hide-key"), "Collapse panel stays");
  assert.equal(host.querySelector(".files-chip"), null, "no chip while no filter is on");
  assert.equal(keys[2].hasAttribute("data-marked"), false);
  await click(keys[0]);
  await click(keys[1]);
  assert.deepEqual(said, ["new note", "new folder"]);
  // ⋯: Filter, Collapse all, then the app's own, each keeping its key
  await click(keys[2]);
  const menu = document.body.querySelector<HTMLElement>('[role="menu"]')!;
  assert.match(menu.className, /\bfiles-more\b/);
  const rows = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  assert.equal(rows.length, 3);
  assert.match(rows[0].textContent ?? "", /Important files only/);
  assert.match(rows[1].textContent ?? "", /Collapse all/);
  assert.match(rows[2].textContent ?? "", /Trash \(2\)…/);
  await click(rows[1]);
  assert.deepEqual(said.slice(2), ["collapse"]);
  assert.equal(document.body.querySelector('[role="menu"]'), null, "an item runs and closes it");
  await act(async () => root.unmount());
});

test("FilesPanel: a filter that is on marks ⋯ and shows a chip under the head that clears it", async () => {
  let on = true;
  const view = () =>
    h(
      FilesPanel,
      {
        name: "Files",
        filter: { label: "Important files only", on, toggle: () => (on = !on) },
        actions: [item("new-file", "New note")],
      },
      h("div", { className: "files-tree" }),
    );
  const { host, root } = await mount(view());
  const more = keysOf(host).find((k) => k.classList.contains("files-more-key"))!;
  assert.equal(more.hasAttribute("data-marked"), true, "a mark on ⋯");
  assert.equal(more.getAttribute("aria-label"), "More in Files, Important files only is on");
  const chip = host.querySelector(".files-chip")!;
  assert.ok(chip, "a chip under the head");
  assert.equal(chip.parentElement?.className.includes("panel-body"), true);
  assert.equal(chip.previousElementSibling, null, "first thing in the body, before the tree");
  assert.equal(chip.textContent, "Important files only");
  await click(chip.querySelector("button")!);
  assert.equal(on, false, "the chip's key clears the filter");
  await act(async () => root.render(view()));
  assert.equal(host.querySelector(".files-chip"), null);
  assert.equal(host.querySelector(".files-more-key")?.hasAttribute("data-marked"), false);
  await act(async () => root.unmount());
});

test("FilesPanel: an app that declares nothing has no tools; read-only keeps ⋯ for Collapse all", async () => {
  let { host, root } = await mount(h(FilesPanel, { name: "Files" }, h("div")));
  assert.equal(host.querySelector(".tools"), null);
  await act(async () => root.unmount());
  ({ host, root } = await mount(h(FilesPanel, { name: "Files", collapseAll: () => {} }, h("div"))));
  assert.deepEqual(
    keysOf(host).map((k) => k.getAttribute("aria-label")),
    ["More in Files"],
  );
  await act(async () => root.unmount());
});

test("FilesChip: nothing while the filter is off", async () => {
  const { host, root } = await mount(h(FilesChip, { filter: { label: "x", on: false, toggle: () => {} } }));
  assert.equal(host.innerHTML, "");
  await act(async () => root.unmount());
});

test("FileRail: the same head after its badge, and the chip under it", async () => {
  const said: string[] = [];
  const { host, root } = await mount(
    h(FileRail, {
      label: "Files",
      name: "pendulum",
      badge: "8",
      tree: h("div", { className: "files-tree" }),
      actions: [
        item("new-file", "New file", { run: () => said.push("new") }),
        trashMenuItem(1, () => said.push("trash")),
      ],
      filter: { label: "Important files only", on: true, toggle: () => said.push("filter") },
    }),
  );
  const head = host.querySelector(".files-head")!;
  assert.deepEqual(
    [...head.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")),
    ["New file", "More in Files, Important files only is on"],
  );
  assert.equal(head.nextElementSibling?.className, "files-chip");
  await act(async () => root.unmount());
});

test("the CSS: every head key is 24 px with the hide key's corner, ⋯'s mark is a dot, the chip is one line", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/files/files.css"), "utf8");
  assert.match(css, /\.key\.round\.sm\.files-key \{[^}]*border-radius: 6px;/);
  assert.match(css, /\.files-more-key\[data-marked\]::after \{[^}]*border-radius: 50%; background: var\(--accent\);/);
  assert.match(css, /\.files-chip span \{[^}]*text-overflow: ellipsis; white-space: nowrap;/);
  assert.equal(css.includes("files-collapse"), false, "Collapse all is no key of its own");
});
