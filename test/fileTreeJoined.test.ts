// A joined row's names (paperboat-ui#476): in `a/b` each folder is its own target, for a drop (the tree's rows, several
// chosen ones, files from outside), a drag, the menu and the keys; a row that comes apart keeps its folders open.
// Driven in jsdom; where the names are on screen is fileTreeJoinedBrowser.test.ts.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { FileActions, FileEntry, FileTreeHandle } from "../src/files/FileTree.tsx";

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
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-joined-test.mjs");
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
const { act, createElement: h, createRef } = await import("react");
const { createRoot } = await import("react-dom/client");

const E = (p: string, kind: "file" | "folder" = "file", more: Partial<FileEntry> = {}): FileEntry => ({
  path: p,
  name: p.split("/").pop()!,
  depth: p.split("/").length - 1,
  kind,
  ...more,
});
const F = (p: string, more: Partial<FileEntry> = {}) => E(p, "folder", more);
// a/b is one row (a holds only b), and x/y/z
const ROWS = [
  F("a"),
  F("a/b"),
  E("a/b/in.md"),
  F("c"),
  E("c/one.md"),
  F("x"),
  F("x/y"),
  F("x/y/z"),
  E("x/y/z/deep.md"),
  E("top.md"),
  E("two.md"),
];

/** A drag's data, as much of DataTransfer as the tree reads. */
const transfer = (files: unknown[] = []) => {
  const data = new Map<string, string>();
  return {
    dropEffect: "none",
    effectAllowed: "all",
    files,
    get types() {
      return files.length ? ["Files"] : [...data.keys()];
    },
    setData: (k: string, v: string) => data.set(k, v),
    getData: (k: string) => data.get(k) ?? "",
  };
};

async function mount(
  more: { entries?: FileEntry[]; onSelect?: boolean; open?: boolean; actions?: FileActions; menu?: boolean } = {},
) {
  const told: string[] = [];
  const say = (s: string) => {
    told.push(s);
  };
  const host = document.getElementById("r")!;
  host.textContent = "";
  const root = createRoot(host);
  const tree = createRef<FileTreeHandle>();
  const actions: FileActions = {
    onOpen: (e) => say(`open ${e.path}`),
    onFolder: (e) => say(`folder ${e.path}`),
    // as an app does: the new path from the folder and the entry's own name
    onMove: (e, to) => say(`move ${e.path} → ${to ? `${to.path}/` : ""}${e.name}`),
    onRename: (e) => say(`rename ${e.path} (${e.name})`),
    onDelete: (e) => say(`delete ${e.path} (${e.name})`),
    onNewFile: (e) => say(`new file in ${e?.path ?? "/"}`),
    onNewFolder: (e) => say(`new folder in ${e?.path ?? "/"}`),
    onSetIcon: (e, icon) => say(`icon ${e.path} ${icon}`),
    ...more.actions,
  };
  const render = (entries: readonly FileEntry[]) =>
    act(async () =>
      root.render(
        h(FileTree, {
          ref: tree,
          entries,
          actions,
          ariaLabel: "Files",
          closed: more.open === false,
          ...(more.onSelect ? { onSelect: () => {} } : {}),
          ...(more.menu
            ? {
                menu: (e?: FileEntry) => [
                  { id: "new", label: "New file", run: () => say(`app menu ${e?.path} (${e?.name})`) },
                ],
              }
            : {}),
        }),
      ),
    );
  await render(more.entries ?? ROWS);
  const row = (p: string) => host.querySelector<HTMLElement>(`[role=treeitem][data-path="${p}"]`)!;
  const rows = () => [...host.querySelectorAll<HTMLElement>("[role=treeitem]")].map((r) => r.dataset.path);
  const name = (p: string) => host.querySelector<HTMLElement>(`[data-folder="${p}"]`)!;
  const fire = (el: Element, type: string, init: object = {}) =>
    act(async () => {
      const e = new dom.window.Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, init);
      el.dispatchEvent(e);
    });
  /** Press `from` and drag it: its dataTransfer. */
  const drag = async (from: Element) => {
    const dataTransfer = transfer();
    await fire(from, "pointerdown", { button: 0 });
    await fire(from.closest("[role=treeitem]")!, "dragstart", { dataTransfer });
    return dataTransfer;
  };
  /** Over `to`: whether it takes the drop. */
  const over = async (to: Element, dataTransfer: object, at: object = {}) => {
    const e = Object.assign(new dom.window.Event("dragover", { bubbles: true, cancelable: true }), {
      dataTransfer,
      ...at,
    });
    await act(async () => {
      to.dispatchEvent(e);
    });
    return e.defaultPrevented;
  };
  const drop = (to: Element, dataTransfer: object, at: object = {}) => fire(to, "drop", { dataTransfer, ...at });
  const end = () => fire(host.querySelector(".files-tree")!, "dragend");
  /** What the tree marks as the drop's: rows and names. */
  const marked = () => [
    ...[...host.querySelectorAll<HTMLElement>(".file-row.drop-target")].map((r) => `row ${r.dataset.path}`),
    ...[...host.querySelectorAll<HTMLElement>(".pb-join-name.drop-target")].map((n) => `name ${n.dataset.folder}`),
  ];
  /** Drag `from` to `to` and drop: what was marked, and what the host was told. */
  const move = async (from: Element, to: Element) => {
    told.length = 0;
    const dt = await drag(from);
    const took = await over(to, dt);
    const marks = marked();
    if (took) await drop(to, dt);
    await end();
    return { marks, told: told.splice(0) };
  };
  const key = async (el: Element, k: string, init: KeyboardEventInit = {}) => {
    const e = new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
    await act(async () => {
      el.dispatchEvent(e);
    });
    return e.defaultPrevented;
  };
  const focus = (el: HTMLElement) =>
    act(async () => {
      el.focus();
    });
  const click = (el: Element, init: MouseEventInit = {}) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1, ...init }));
    });
  const contextmenu = (el: Element, button = 2) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, button }));
    });
  const item = (label: string) =>
    [...host.querySelectorAll<HTMLElement>(".file-menu [role=menuitem]")].find((b) =>
      b.textContent!.startsWith(label),
    )!;
  const said = () => host.querySelector(".pb-said")!.textContent;
  return {
    host,
    root,
    tree,
    told,
    render,
    row,
    rows,
    name,
    fire,
    drag,
    over,
    drop,
    end,
    marked,
    move,
    key,
    focus,
    click,
    contextmenu,
    item,
    said,
  };
}

test("a joined row draws each folder's name as its own part, reading as before", async () => {
  const t = await mount();
  assert.deepEqual(t.rows(), ["a/b", "a/b/in.md", "c", "c/one.md", "x/y/z", "x/y/z/deep.md", "top.md", "two.md"]);
  assert.equal(t.row("a/b").querySelector(".nm")!.textContent, "a/b");
  assert.equal(t.row("x/y/z").querySelector(".nm")!.textContent, "x/y/z");
  assert.deepEqual(
    [...t.row("x/y/z").querySelectorAll<HTMLElement>("[data-folder]")].map((n) => [n.dataset.folder, n.textContent]),
    [
      ["x", "x"],
      ["x/y", "y"],
      ["x/y/z", "z"],
    ],
  );
  assert.equal(t.row("c").querySelector("[data-folder]"), null, "a row of one folder is as it was");
  await act(async () => t.root.unmount());
});

test("a drop on a name goes into that folder; on the last name or the rest of the row, into the last", async () => {
  const t = await mount();
  const top = t.row("top.md");
  assert.deepEqual(await t.move(top, t.name("a")), { marks: ["name a"], told: ["move top.md → a/top.md"] });
  assert.deepEqual(await t.move(top, t.name("a/b")), {
    marks: ["row a/b", "name a/b"],
    told: ["move top.md → a/b/top.md"],
  });
  assert.deepEqual(await t.move(top, t.row("a/b")), {
    marks: ["row a/b", "name a/b"],
    told: ["move top.md → a/b/top.md"],
  });
  // a file of the joined row's last folder is in it, as before
  assert.deepEqual((await t.move(top, t.row("a/b/in.md"))).told, ["move top.md → a/b/top.md"]);
  // three names
  assert.deepEqual(await t.move(top, t.name("x/y")), { marks: ["name x/y"], told: ["move top.md → x/y/top.md"] });
  assert.deepEqual((await t.move(top, t.name("x"))).told, ["move top.md → x/top.md"]);
  assert.deepEqual((await t.move(top, t.row("x/y/z"))).told, ["move top.md → x/y/z/top.md"]);
  // A's name doesn't mark the rows B holds: a drop on one of them goes into B
  const dt = await t.drag(top);
  await t.over(t.name("a"), dt);
  assert.equal(t.host.querySelectorAll(".drop-inside").length, 0);
  await t.over(t.name("a/b"), dt);
  assert.equal(t.row("a/b/in.md").classList.contains("drop-inside"), true);
  await t.end();
  await act(async () => t.root.unmount());
});

test("a drop that changes nothing or isn't allowed is neither taken nor marked", async () => {
  const t = await mount();
  const nothing = { marks: [], told: [] };
  // b dropped on a, where it is; a into b; a folder onto itself
  assert.deepEqual(await t.move(t.name("a/b"), t.name("a")), nothing, "b onto a");
  assert.deepEqual(await t.move(t.name("a"), t.name("a/b")), nothing, "a into b");
  assert.deepEqual(await t.move(t.name("a"), t.row("a/b")), nothing, "a onto the rest of its row");
  assert.deepEqual(await t.move(t.name("a"), t.name("a")), nothing, "a onto itself");
  assert.deepEqual(await t.move(t.name("x"), t.name("x/y/z")), nothing, "x into z");
  assert.deepEqual(await t.move(t.name("x/y"), t.name("x")), nothing, "y onto x, where it is");
  assert.deepEqual(await t.move(t.row("a/b/in.md"), t.name("a/b")), nothing, "where it is");
  // a mark left from the name before is taken away
  const dt = await t.drag(t.row("a/b/in.md"));
  await t.over(t.name("a"), dt);
  assert.deepEqual(t.marked(), ["name a"]);
  await t.over(t.name("a/b"), dt);
  assert.deepEqual(t.marked(), []);
  await t.end();
  await act(async () => t.root.unmount());
});

test("a drag from a name moves that folder by its own name; from the rest of the row, the last", async () => {
  const t = await mount();
  const c = t.row("c");
  assert.deepEqual((await t.move(t.name("a"), c)).told, ["move a → c/a"]);
  assert.deepEqual((await t.move(t.name("a/b"), c)).told, ["move a/b → c/b"]);
  assert.deepEqual((await t.move(t.row("a/b"), c)).told, ["move a/b → c/b"], "never a path named a/b");
  assert.deepEqual((await t.move(t.name("x/y"), c)).told, ["move x/y → c/y"]);
  // to the root, from a name
  assert.deepEqual((await t.move(t.name("x/y/z"), t.host.querySelector(".files-tree")!)).told, ["move x/y/z → z"]);
  await act(async () => t.root.unmount());
});

test("several chosen rows dragged go together, each once, into the name they are dropped on", async () => {
  const t = await mount({ onSelect: true });
  for (const p of ["a/b/in.md", "top.md", "two.md"]) await t.click(t.row(p), { ctrlKey: true });
  assert.deepEqual((await t.move(t.row("top.md"), t.name("x"))).told, [
    "move a/b/in.md → x/in.md",
    "move top.md → x/top.md",
    "move two.md → x/two.md",
  ]);
  // those already there stay; the rest move
  for (const p of ["a/b/in.md", "top.md"]) await t.click(t.row(p), { ctrlKey: true });
  assert.deepEqual((await t.move(t.row("top.md"), t.name("a/b"))).told, ["move top.md → a/b/top.md"]);
  // a chosen joined row is its last folder, and takes what it holds once
  for (const p of ["a/b", "a/b/in.md", "top.md"]) await t.click(t.row(p), { ctrlKey: true });
  assert.deepEqual((await t.move(t.row("top.md"), t.row("c"))).told, ["move a/b → c/b", "move top.md → c/top.md"]);
  // a folder among them: not into itself, and then nothing moves
  for (const p of ["a/b", "top.md"]) await t.click(t.row(p), { ctrlKey: true });
  assert.deepEqual(await t.move(t.row("top.md"), t.row("a/b")), { marks: [], told: [] });
  // the name before is not what is chosen: it goes alone
  assert.deepEqual((await t.move(t.name("a"), t.row("c"))).told, ["move a → c/a"]);
  await act(async () => t.root.unmount());
});

test("files from outside go to the folder under them, a name's own on a name", async () => {
  const got: string[] = [];
  const t = await mount({
    actions: {
      onDropFiles: (files: File[], to?: FileEntry) => {
        got.push(`${files.map((f) => f.name).join()} → ${to?.path ?? "/"}`);
      },
    },
  });
  const outside = async (to: Element) => {
    const dt = transfer([{ name: "new.csv" }]);
    const took = await t.over(to, dt);
    const marks = t.marked();
    if (took) await t.drop(to, dt);
    return { took, marks, effect: dt.dropEffect, to: got.splice(0) };
  };
  assert.deepEqual(await outside(t.name("a")), {
    took: true,
    marks: ["name a"],
    effect: "copy",
    to: ["new.csv → a"],
  });
  assert.deepEqual((await outside(t.name("x/y"))).to, ["new.csv → x/y"]);
  assert.deepEqual((await outside(t.row("a/b"))).to, ["new.csv → a/b"]);
  assert.deepEqual((await outside(t.row("top.md"))).to, ["new.csv → /"]);
  assert.deepEqual((await outside(t.host.querySelector(".files-tree")!)).to, ["new.csv → /"]);
  await act(async () => t.root.unmount());
  // a host that takes none: the tree marks nothing, and the window refuses them, so the page stays (drop.ts keepPage)
  const none = await mount();
  const refused = Object.assign(transfer([{ name: "new.csv" }]), { dropEffect: "copy" });
  await none.over(none.name("a"), refused);
  assert.equal(refused.dropEffect, "none");
  assert.deepEqual(none.marked(), []);
  await act(async () => none.root.unmount());
});

test("a line between rows (onReorder) is beside a joined row's first folder; a name before the last takes none", async () => {
  const lines: string[] = [];
  const t = await mount({
    actions: {
      onReorder: (e: FileEntry, row: FileEntry, side: string) => {
        lines.push(`${e.path} ${side} ${row.path}`);
      },
    },
  });
  // jsdom lays nothing out: a row 26 px high at 0
  const at = async (from: Element, to: Element, clientY: number) => {
    const rowOf = to.closest<HTMLElement>("[role=treeitem]")!;
    rowOf.getBoundingClientRect = () => ({ top: 0, height: 26 }) as DOMRect;
    t.told.length = 0;
    const dt = await t.drag(from);
    if (await t.over(to, dt, { clientY })) await t.drop(to, dt, { clientY });
    await t.end();
    return [...lines.splice(0), ...t.told.splice(0)];
  };
  assert.deepEqual(await at(t.row("top.md"), t.row("a/b"), 1), ["top.md before a"]);
  assert.deepEqual(await at(t.row("top.md"), t.name("a/b"), 25), ["top.md after a"], "the last name is the row");
  assert.deepEqual(await at(t.row("top.md"), t.name("a"), 1), ["move top.md → a/top.md"]);
  assert.deepEqual(await at(t.name("a/b"), t.row("a/b"), 1), [], "no line pulls a name out of its own row");
  await act(async () => t.root.unmount());
});

test("the menu on a name is that folder's, its name marked while it is open; on the rest of the row, the last's", async () => {
  const t = await mount();
  const marked = () => [...t.host.querySelectorAll<HTMLElement>(".menu-for")].map((n) => n.dataset.folder);
  for (const [label, told] of [
    ["New file", "new file in a"],
    ["New folder", "new folder in a"],
    ["Rename", "rename a (a)"],
    ["Delete", "delete a (a)"],
  ]) {
    await t.contextmenu(t.name("a"));
    assert.deepEqual(marked(), ["a"]);
    assert.equal(t.host.querySelector("[role=menu]") !== null, true);
    await t.click(t.item(label));
    assert.deepEqual(t.told.splice(0), [told]);
    assert.deepEqual(marked(), [], "the mark leaves with the menu");
  }
  for (const to of [t.name("a/b"), t.row("a/b")]) {
    await t.contextmenu(to);
    assert.deepEqual(marked(), ["a/b"]);
    await t.click(t.item("Rename"));
    assert.deepEqual(t.told.splice(0), ["rename a/b (b)"]);
  }
  await t.contextmenu(t.name("x/y"));
  await t.click(t.item("New folder"));
  assert.deepEqual(t.told.splice(0), ["new folder in x/y"]);
  await act(async () => t.root.unmount());
  // the app's own menu gets the same entry, and is headed with its name
  const app = await mount({ menu: true });
  await app.contextmenu(app.name("a"));
  assert.equal(app.host.querySelector(".file-menu-head")!.textContent, "a");
  await app.click(app.item("New file"));
  assert.deepEqual(app.told.splice(0), ["app menu a (a)"]);
  await app.contextmenu(app.row("a/b"));
  await app.click(app.item("New file"));
  assert.deepEqual(app.told.splice(0), ["app menu a/b (b)"]);
  await act(async () => app.root.unmount());
});

test("← → go between a joined row's names; F2, Delete and the Menu key act on that one", async () => {
  const t = await mount({ open: false });
  const at = () => [...t.host.querySelectorAll<HTMLElement>(".pb-join-name.at")].map((n) => n.dataset.folder);
  const row = t.row("x/y/z");
  await t.focus(row);
  assert.deepEqual(at().includes("x/y/z"), true, "the last name first");
  await t.key(row, "ArrowLeft");
  assert.equal(t.said(), "y, folder 2 of 3 in x/y/z");
  assert.equal(row.getAttribute("aria-description"), "x/y");
  assert.equal(at().includes("x/y"), true);
  await t.key(row, "F2");
  await t.key(row, "Delete");
  assert.deepEqual(t.told.splice(0), ["rename x/y (y)", "delete x/y (y)"]);
  await t.contextmenu(row, 0); // the Menu key, Shift F10
  await t.click(t.item("New file"));
  assert.deepEqual(t.told.splice(0), ["new file in x/y"]);
  await t.key(row, "ArrowLeft");
  assert.equal(t.said(), "x, folder 1 of 3 in x/y/z");
  await t.key(row, "ArrowRight");
  assert.equal(t.said(), "y, folder 2 of 3 in x/y/z");
  await t.key(row, "ArrowRight");
  assert.equal(at().includes("x/y/z"), true);
  assert.equal(row.getAttribute("aria-expanded"), "false", "→ between names opens nothing");
  await t.key(row, "F2");
  assert.deepEqual(t.told.splice(0), ["rename x/y/z (z)"]);
  // past the last name → opens, and past the first ← does what it did: closes, then goes up
  await t.key(row, "ArrowRight");
  assert.equal(row.getAttribute("aria-expanded"), "true");
  await t.key(row, "ArrowLeft");
  await t.key(row, "ArrowLeft");
  assert.equal(row.getAttribute("aria-expanded"), "true");
  await t.key(row, "ArrowLeft");
  assert.equal(row.getAttribute("aria-expanded"), "false", "← on the first name closes the row");
  // another row and back: the last name again
  await t.focus(t.row("top.md"));
  await t.focus(row);
  await t.key(row, "F2");
  assert.deepEqual(t.told.splice(0), ["rename x/y/z (z)"]);
  await act(async () => t.root.unmount());
});

test("Left, Right and Backspace do on other rows what they did, and Backspace on a joined one too", async () => {
  const t = await mount({ open: false });
  const c = t.row("c");
  await t.focus(c);
  await t.key(c, "ArrowRight");
  assert.equal(c.getAttribute("aria-expanded"), "true");
  await t.key(c, "ArrowLeft");
  assert.equal(c.getAttribute("aria-expanded"), "false");
  await t.key(c, "ArrowRight");
  const file = t.row("c/one.md");
  await t.focus(file);
  await t.key(file, "ArrowLeft");
  assert.equal(document.activeElement, c, "← goes up");
  await t.focus(file);
  await t.key(file, "Backspace");
  assert.equal(document.activeElement, c, "Backspace goes up");
  // Backspace on a joined row goes to the row's own holder, never between names
  const joined = t.row("a/b");
  await t.focus(joined);
  await t.key(joined, "ArrowRight"); // its only move right: open
  const inner = t.row("a/b/in.md");
  await t.focus(inner);
  await t.key(inner, "Backspace");
  assert.equal(document.activeElement, joined);
  assert.equal(await t.key(joined, "Backspace"), false, "at the top, nothing above");
  await act(async () => t.root.unmount());
});

test("a click on a name is that folder for the picker and the keys", async () => {
  const t = await mount({ open: false });
  await t.click(t.name("a"));
  assert.deepEqual(t.told.splice(0), ["folder a"]);
  assert.equal(t.row("a/b").getAttribute("aria-expanded"), "true", "it opens the row, as before");
  await t.key(t.row("a/b"), "F2");
  assert.deepEqual(t.told.splice(0), ["rename a (a)"]);
  await t.click(t.row("a/b"));
  assert.deepEqual(t.told.splice(0), ["folder a/b"]);
  await act(async () => t.root.unmount());
});

for (const shut of [false, true]) {
  test(`a second entry in a: the row comes apart, a open and b ${shut ? "shut" : "open"} as it was; and joins again`, async () => {
    const t = await mount({ open: false });
    if (!shut) await t.click(t.row("a/b"));
    const open = (p: string) => t.row(p).getAttribute("aria-expanded");
    // New folder in a
    const more = [...ROWS.slice(0, 3), F("a/new"), ...ROWS.slice(3)];
    await t.render(more);
    assert.equal(open("a"), "true");
    assert.equal(open("a/b"), String(!shut));
    assert.deepEqual(
      t.rows().slice(0, shut ? 3 : 4),
      shut ? ["a", "a/b", "a/new"] : ["a", "a/b", "a/b/in.md", "a/new"],
    );
    await t.render(ROWS);
    assert.deepEqual(t.rows()[0], "a/b");
    assert.equal(open("a/b"), String(!shut));
    await act(async () => t.root.unmount());
  });
}

test("a middle name's second entry: its holders stay open, the rows that part too", async () => {
  const t = await mount({ open: false });
  await t.render([...ROWS.slice(0, 7), F("x/y/z"), E("x/y/z/deep.md"), E("x/y/other.md"), ...ROWS.slice(9)]);
  assert.equal(t.row("x/y").getAttribute("aria-expanded"), "true", "x/y is one row now, open");
  assert.equal(t.row("x/y/z").getAttribute("aria-expanded"), "false", "z shut as it was");
  await act(async () => t.root.unmount());
});

test("an icon set on a name parts the row, its folder open", async () => {
  const t = await mount({ open: false });
  await t.contextmenu(t.name("a"));
  await t.click(t.item("Set icon"));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  const cell = t.host.querySelector<HTMLElement>(".pb-emoji-cell")!;
  await t.click(cell);
  const [told] = t.told.splice(0);
  assert.match(told, /^icon a /);
  await t.render(ROWS.map((e) => (e.path === "a" ? { ...e, icon: cell.textContent! } : e)));
  assert.equal(t.row("a").getAttribute("aria-expanded"), "true");
  assert.equal(t.row("a/b").getAttribute("aria-expanded"), "false");
  await act(async () => t.root.unmount());
});

test("Reveal in Files on a folder inside a joined row marks its name", async () => {
  const host = document.getElementById("r")!;
  host.textContent = "";
  const root = createRoot(host);
  const reveal = { path: "x/y" };
  await act(async () => root.render(h(FileTree, { entries: ROWS, actions: {}, ariaLabel: "Files", reveal })));
  const row = host.querySelector<HTMLElement>('[data-path="x/y/z"]')!;
  assert.equal(document.activeElement, row);
  assert.equal(host.querySelector<HTMLElement>(".pb-join-name.up")?.dataset.folder, "x/y");
  await act(async () => root.unmount());
});

test("rows dragged together are one step of undo, with one toast", async () => {
  const fs = new Set(["one.md", "two.md"]);
  const history = new FileHistory({
    move: async (from: string, to: string) => {
      fs.delete(from);
      fs.add(to);
    },
    trash: async () => ({ id: "", path: "" }),
    restore: async () => ({ path: "" }),
  });
  const moves: Promise<unknown>[] = [];
  const t = await mount({
    entries: [F("to"), E("one.md"), E("two.md")],
    onSelect: true,
    actions: {
      onMove: (e: FileEntry, to?: FileEntry) => {
        const into = `${to!.path}/${e.name}`;
        fs.delete(e.path);
        fs.add(into);
        moves.push(Promise.resolve().then(() => history.record({ kind: "move", items: [{ from: e.path, to: into }] })));
      },
    },
  });
  for (const p of ["one.md", "two.md"]) await t.click(t.row(p), { ctrlKey: true });
  await t.move(t.row("one.md"), t.row("to"));
  await Promise.all(moves);
  assert.equal(history.size, 1);
  assert.deepEqual([...fs].sort(), ["to/one.md", "to/two.md"]);
  await history.undo();
  assert.deepEqual([...fs].sort(), ["one.md", "two.md"]);
  await history.redo();
  assert.deepEqual([...fs].sort(), ["to/one.md", "to/two.md"]);
  await act(async () => t.root.unmount());
});
