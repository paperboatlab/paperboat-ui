// MenuKey (paperboat-ui#104): a key that opens a menu, the open state, aria and the placing written once. Its menu
// floats out to the page under the key (a Popover, bare): no wrapper the app positions. A press on the key toggles it,
// an item runs and closes it, Esc closes it with the focus back on the key; opened from the keyboard, the focus goes
// to the first item. `plain` keeps the app's own button look (a chip, a well). Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/menu-key-test.mjs");
await build({
  stdin: {
    contents: 'export { MenuKey } from "./src/index.ts";',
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
const { MenuKey } = await import(pathToFileURL(out).href);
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
    { id: "restart", label: "Restart", run: () => ran.push("restart") },
    { id: "stop", label: "Stop", disabled: true, why: "not running", run: () => ran.push("stop") },
    { id: "logs", label: "Logs", run: () => ran.push("logs") },
  ];
  await act(async () =>
    root.render(
      h(MenuKey, { menu: "Runtime: more", items, round: true, icon: "kebab-vertical", label: "More", ...props }),
    ),
  );
  const key = host.querySelector("button")!;
  const menu = () => document.body.querySelector<HTMLElement>('[role="menu"]');
  const click = (el: Element, detail = 1) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail }));
    });
  return { root, host, key, menu, click, ran };
}

test("closed: a key that says it opens a menu", async () => {
  const { root, key, menu } = await open();
  assert.equal(key.getAttribute("aria-haspopup"), "menu");
  assert.equal(key.getAttribute("aria-expanded"), "false");
  assert.match(key.className, /\bkey\b/);
  assert.match(key.className, /\bround\b/);
  assert.equal(key.getAttribute("aria-label"), "More");
  assert.equal(menu(), null);
  await act(async () => root.unmount());
});

test("a press opens its menu, floating out to the page under the key; again closes it", async () => {
  const { root, host, key, menu, click } = await open();
  await click(key);
  assert.equal(key.getAttribute("aria-expanded"), "true");
  const m = menu()!;
  assert.ok(m, "open");
  assert.equal(m.getAttribute("aria-label"), "Runtime: more");
  assert.ok(!host.contains(m), "a portal, not inside the key's parent");
  assert.ok(m.closest(".pop-float"), "in a Popover");
  assert.equal(m.closest(".pop-float")!.classList.contains("popover"), false, "bare: the menu is the box");
  await act(async () => {
    key.dispatchEvent(new dom.window.PointerEvent("pointerdown", { bubbles: true, button: 0 }));
  });
  await click(key);
  assert.equal(menu(), null, "toggled shut by its own key, not closed then opened again");
  await act(async () => root.unmount());
});

test("an item runs and closes it; an unavailable one does neither", async () => {
  const { root, key, menu, click, ran } = await open();
  await click(key);
  const items = [...menu()!.querySelectorAll<HTMLElement>(".menu-item")];
  await click(items[1]);
  assert.deepEqual(ran, []);
  assert.ok(menu(), "still open");
  await click(items[2]);
  assert.deepEqual(ran, ["logs"]);
  assert.equal(menu(), null);
  assert.equal(key.getAttribute("aria-expanded"), "false");
  await act(async () => root.unmount());
});

test("opened from the keyboard: the focus on its first item; Esc closes it and the focus is back on the key", async () => {
  const { root, key, menu, click } = await open();
  key.focus();
  await click(key, 0); // Enter or Space on a button: a click with no pointer (detail 0)
  await tick();
  assert.equal(document.activeElement?.textContent, "Restart");
  await act(async () => {
    document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(menu(), null);
  assert.equal(document.activeElement, key);
  await act(async () => root.unmount());
});

test("two MenuKeys with the same menu name: the keyboard focus goes to the one just opened", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const items = (n: string) => [{ id: n, label: n, run: () => {} }];
  await act(async () =>
    root.render(
      h(
        "div",
        null,
        h(MenuKey, { menu: "More", items: items("first"), label: "a" }),
        h(MenuKey, { menu: "More", items: items("second"), label: "b" }),
      ),
    ),
  );
  const [a, b] = [...host.querySelectorAll("button")];
  const click = (el: Element, detail: number) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail }));
    });
  await click(a, 1); // the first one's menu open, by the pointer
  await click(b, 0); // the second's from the keyboard
  await tick();
  assert.equal(document.activeElement?.textContent, "second");
  await act(async () => root.unmount());
});

test("plain: the app's own button (a chip, a well), with its class and children", async () => {
  const { root, key, menu, click } = await open({
    plain: true,
    className: "chip add",
    round: undefined,
    icon: undefined,
    label: undefined,
    children: "Add property",
  });
  assert.equal(key.getAttribute("aria-label"), null, "named by its text");
  assert.equal(key.className, "chip add");
  assert.equal(key.textContent, "Add property");
  assert.equal(key.getAttribute("aria-haspopup"), "menu");
  await click(key);
  assert.ok(menu());
  await act(async () => root.unmount());
});

test("plain, icon only: its label names it", async () => {
  const { root, key } = await open({
    plain: true,
    className: "key sm quiet round",
    round: undefined,
    icon: undefined,
    label: "File actions",
    children: "⋯",
  });
  assert.equal(key.getAttribute("aria-label"), "File actions");
  await act(async () => root.unmount());
});
