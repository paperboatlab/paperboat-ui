// SplitKey (malachite#204; new-note-template-p7-3a9f.html, the owner's choice 2026-12-07): one key in two parts. The
// main press does the usual thing (New note: a blank note); the caret opens a menu of the other ways (Blank note, From
// a template…), the kit's Menu, a disabled item with its reason. One look and one Tab stop: the caret is for a pointer,
// Alt Down on the key opens the menu from the keyboard, its first item focused; Esc closes it, the focus back on the
// key. Key's kinds and sizes on both parts. Driven in jsdom.
import assert from "node:assert/strict";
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/split-key-test.mjs");
await build({
  stdin: {
    contents: 'export { SplitKey } from "./src/index.ts";',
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
const { SplitKey } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const tick = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 5));
  });

async function open(props: Record<string, unknown> = {}) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const ran: string[] = [];
  const items = [
    { id: "blank", label: "Blank note", shortcut: "Ctrl N", run: () => ran.push("blank") },
    {
      id: "template",
      label: "From a template…",
      disabled: true,
      why: "no templates: Make a package from these… makes some",
      run: () => ran.push("template"),
    },
    { id: "other", label: "Other", run: () => ran.push("other") },
  ];
  await act(async () =>
    root.render(
      h(SplitKey, {
        menu: "New note",
        items,
        kind: "primary",
        icon: "new-file",
        onClick: () => ran.push("press"),
        children: "New note",
        ...props,
      }),
    ),
  );
  const [key, caret] = [...host.querySelectorAll<HTMLButtonElement>("button")];
  const menu = () => document.body.querySelector<HTMLElement>('[role="menu"]');
  const click = (el: Element, detail = 1) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail }));
    });
  const keydown = (el: Element, key: string, more: Record<string, boolean> = {}) =>
    act(async () => {
      el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }));
    });
  return { root, host, key, caret, menu, click, keydown, ran };
}

test("one key in two parts: the main key and its caret, Key's kind and size on both, one Tab stop", async () => {
  const { root, host, key, caret, menu } = await open({ size: "sm" });
  const wrap = host.querySelector(".split-key")!;
  assert.ok(wrap, "one wrapper, one look");
  assert.equal(host.querySelectorAll("button").length, 2);
  for (const b of [key, caret]) {
    assert.match(b.className, /\bkey\b/);
    assert.match(b.className, /\bprimary\b/);
    assert.match(b.className, /\bsm\b/);
  }
  assert.equal(key.textContent, "New note");
  assert.equal(key.tabIndex, 0);
  assert.equal(caret.tabIndex, -1, "the caret is for a pointer: one Tab stop");
  assert.equal(caret.getAttribute("aria-haspopup"), "menu");
  assert.equal(caret.getAttribute("aria-expanded"), "false");
  assert.equal(caret.getAttribute("aria-label"), "New note: more");
  assert.equal(key.getAttribute("aria-keyshortcuts"), "Alt+ArrowDown", "how the keyboard opens it");
  assert.equal(menu(), null);
  await act(async () => root.unmount());
});

test("the main press does the usual thing; the caret opens the menu, an item runs and closes it, a disabled one says why", async () => {
  const { root, key, caret, menu, click, ran } = await open();
  await click(key);
  assert.deepEqual(ran, ["press"]);
  assert.equal(menu(), null, "the main press opens nothing");
  await click(caret);
  assert.equal(caret.getAttribute("aria-expanded"), "true");
  assert.match(caret.className, /\bopen\b/);
  const m = menu()!;
  assert.equal(m.getAttribute("aria-label"), "New note");
  assert.ok(m.closest(".pop-float"), "floating out to the page, as MenuKey's");
  const items = [...m.querySelectorAll<HTMLElement>(".menu-item")];
  assert.equal(items[0].querySelector("kbd")?.textContent, "Ctrl N");
  assert.equal(items[1].getAttribute("aria-disabled"), "true");
  assert.equal(items[1].querySelector(".why")?.textContent, "no templates: Make a package from these… makes some");
  await click(items[1]);
  assert.deepEqual(ran, ["press"], "disabled: nothing");
  await click(items[2]);
  assert.deepEqual(ran, ["press", "other"]);
  assert.equal(menu(), null);
  assert.equal(caret.getAttribute("aria-expanded"), "false");
  await act(async () => root.unmount());
});

test("Alt Down on the key opens the menu, its first item focused; Esc closes it, the focus back on the key", async () => {
  const { root, key, menu, keydown, ran } = await open();
  key.focus();
  await keydown(key, "ArrowDown");
  assert.equal(menu(), null, "Down alone: nothing");
  await keydown(key, "ArrowDown", { altKey: true });
  await tick();
  assert.ok(menu());
  assert.equal(document.activeElement?.textContent?.startsWith("Blank note"), true);
  assert.deepEqual(ran, [], "the main press didn't run");
  await keydown(document.activeElement!, "Escape");
  assert.equal(menu(), null);
  assert.equal(document.activeElement, key);
  await act(async () => root.unmount());
});

test("disabled: both parts", async () => {
  const { root, key, caret, keydown, menu } = await open({ disabled: true });
  assert.equal(key.disabled, true);
  assert.equal(caret.disabled, true);
  await keydown(key, "ArrowDown", { altKey: true });
  assert.equal(menu(), null);
  await act(async () => root.unmount());
});
