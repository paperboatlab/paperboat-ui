// ActionMenu and ActionKey (paperboat-ui#350): a menu of actions where the user asked for one — a right-click at the
// pointer, or the ⋯ that opens it. The kit draws the entries and runs them; the app says which entries there are
// (MenuEntry[] in, menu out). The menu floats out to the page on the --z-context layer, held inside the window; Esc,
// a press outside it, or a scroll closes it, the focus goes into it and back to the key that opened it. The rename
// icon is in the kit's icon set. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/action-menu-test.mjs");
await build({
  stdin: {
    contents: 'export { ActionMenu, ActionKey, ICONS } from "./src/index.ts";',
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
const { ActionMenu, ActionKey, ICONS } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const VIEW = { width: 1000, height: 700 };
type Rect = { top: number; bottom: number; left: number; right: number; width: number; height: number };
const rect = (r: Omit<Rect, "width" | "height">, width = r.right - r.left, height = r.bottom - r.top): Rect => ({
  ...r,
  width,
  height,
});
Object.defineProperty(dom.window, "innerWidth", { value: VIEW.width, configurable: true });
Object.defineProperty(dom.window, "innerHeight", { value: VIEW.height, configurable: true });
dom.window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
  // the key at (400, 300) on screen, the float 200 × 100 on screen
  if (this.classList.contains("pop-float")) return rect({ top: 0, bottom: 100, left: 0, right: 200 }) as DOMRect;
  if (this.classList.contains("anchor")) return rect({ top: 300, bottom: 324, left: 400, right: 424 }) as DOMRect;
  return rect({ top: 0, bottom: 0, left: 0, right: 0 }) as DOMRect;
};

const tick = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 5));
  });

/** The entries an app would give: the kit's own MenuEntry[]. */
function entries(ran: string[]) {
  return [
    { id: "open", label: "Open note", icon: "markdown" as const, run: () => ran.push("open") },
    { id: "rename", label: "Rename…", icon: "rename" as const, run: () => ran.push("rename") },
    "-" as const,
    { id: "trash", label: "Move to trash", run: () => ran.push("trash") },
  ];
}

const menu = () => document.body.querySelector<HTMLElement>('[role="menu"]');
const float = () => document.body.querySelector<HTMLElement>(".pop-float");

async function open(props: Record<string, unknown> = {}) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const ran: string[] = [];
  let closed = 0;
  const onClose = () => {
    closed++;
  };
  await act(async () =>
    root.render(
      h(ActionMenu, {
        open: true,
        onClose,
        entries: entries(ran),
        "aria-label": "Link actions",
        ...props,
      }),
    ),
  );
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }));
    });
  const press = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    });
  const key = (k: string) =>
    act(async () => {
      document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true }));
    });
  return { root, host, ran, menu, float, click, press, key, closed: () => closed };
}

test("the rename icon is in the kit's icon set", () => {
  assert.ok(ICONS.rename, "the rename glyph, for a note or a file");
  assert.equal(ICONS.rename.length >= 2, true);
});

test("a menu at the pointer: it floats out to the page, on the context layer, at the pointer", async () => {
  const { root, host, menu, float, closed } = await open({ point: { x: 300, y: 200 } });
  const m = menu();
  assert.ok(m, "drawn");
  assert.ok(!host.contains(m!), "a portal, not inside the tree it was opened from");
  assert.equal(m!.getAttribute("aria-label"), "Link actions");
  const f = float()!;
  assert.equal(f.style.zIndex, "var(--z-context)", "a menu at the pointer sits on the context layer");
  assert.equal(f.style.top, "202px", "at the pointer");
  assert.equal(f.style.left, "300px");
  assert.equal(closed(), 0);
  await act(async () => root.unmount());
});

test("at the pointer with nothing focused before: its first entry takes the focus, without the ring", async () => {
  const focus = dom.window.HTMLElement.prototype.focus;
  const asked: unknown[] = [];
  dom.window.HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    asked.push(options);
    focus.call(this, options);
  };
  const { root, menu } = await open({ point: { x: 300, y: 200 } });
  dom.window.HTMLElement.prototype.focus = focus;
  assert.equal(document.activeElement, menu()!.querySelector(".menu-item"), "the arrows work at once");
  assert.deepEqual(asked, [{ focusVisible: false }]);
  await act(async () => root.unmount());
});

test("under a key: the menu hangs under it", async () => {
  const host = document.getElementById("r")!;
  const anchor = document.createElement("button");
  anchor.className = "anchor";
  anchor.type = "button";
  host.appendChild(anchor);
  const { root, menu, float, closed } = await open({ anchor });
  assert.ok(menu());
  const f = float()!;
  assert.equal(f.style.top, "330px", "6 px under the key");
  assert.equal(f.style.left, "400px");
  assert.equal(closed(), 0);
  await act(async () => root.unmount());
});

test("a header: what the menu is about", async () => {
  const { root, menu } = await open({ title: "Motor tuning", subtitle: "notes/Motor tuning.md" });
  const head = menu()!.querySelector(".menu-head");
  assert.ok(head, "a head line");
  assert.match(head!.textContent!, /Motor tuning/);
  assert.match(head!.textContent!, /notes\/Motor tuning\.md/);
  await act(async () => root.unmount());
});

test("Esc, a press outside, or a scroll closes it", async () => {
  const { root, host, menu, press, key, closed } = await open({ point: { x: 300, y: 200 } });
  assert.ok(menu());
  await key("Escape");
  assert.equal(closed(), 1, "Esc");
  await press(host);
  assert.equal(closed(), 2, "a press outside");
  await act(async () => {
    host.dispatchEvent(new dom.window.Event("scroll"));
  });
  assert.equal(closed(), 3, "a scroll");
  await act(async () => root.unmount());
});

test("an entry runs and closes it", async () => {
  const { root, menu, click, ran, closed } = await open({ point: { x: 300, y: 200 } });
  const items = [...menu()!.querySelectorAll<HTMLElement>(".menu-item")];
  assert.equal(items.length, 3, "two entries and a rule");
  await click(items[1]);
  assert.deepEqual(ran, ["rename"]);
  assert.equal(closed(), 1, "the menu closes after an entry ran");
  await act(async () => root.unmount());
});

test("the focus goes into the menu when it opens", async () => {
  const { root, menu } = await open({ point: { x: 300, y: 200 } });
  await tick();
  assert.equal(document.activeElement?.textContent, "Open note");
  assert.ok(menu());
  await act(async () => root.unmount());
});

test("ActionKey: the ⋯ opens the menu and closes it again", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const ran: string[] = [];
  const changes: boolean[] = [];
  await act(async () =>
    root.render(
      h(ActionKey, {
        entries: entries(ran),
        title: "Motor tuning",
        label: "More actions",
        onOpenChange: (o: boolean) => changes.push(o),
      }),
    ),
  );
  const key = host.querySelector("button")!;
  assert.equal(key.getAttribute("aria-haspopup"), "menu");
  assert.equal(key.getAttribute("aria-expanded"), "false");
  assert.equal(key.getAttribute("aria-label"), "More actions");
  assert.equal(menu(), null);
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }));
    });
  await click(key);
  assert.equal(key.getAttribute("aria-expanded"), "true");
  assert.ok(menu(), "open");
  assert.match(menu()!.textContent!, /Rename…/);
  assert.deepEqual(changes, [true]);
  await click(key);
  assert.equal(key.getAttribute("aria-expanded"), "false");
  assert.equal(menu(), null, "toggled shut by its own key");
  assert.deepEqual(changes, [true, false]);
  await act(async () => root.unmount());
});

test("ActionKey: an entry runs, the menu closes, and the focus is back on the key", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const ran: string[] = [];
  await act(async () => root.render(h(ActionKey, { entries: entries(ran), label: "More actions" })));
  const key = host.querySelector("button")!;
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, detail: 1 }));
    });
  await click(key);
  const items = [...menu()!.querySelectorAll<HTMLElement>(".menu-item")];
  await click(items[1]);
  assert.deepEqual(ran, ["rename"]);
  assert.equal(menu(), null, "closed");
  await tick();
  assert.equal(document.activeElement, key, "the focus is back on the key that opened it");
  await act(async () => root.unmount());
});

test("an entry's hint shows on hover; a disabled one says why instead", async () => {
  const { root, menu } = await open({
    point: { x: 300, y: 200 },
    entries: [
      { id: "from", label: "Install from…", hint: "A Git address or a folder", run: () => {} },
      { id: "make", label: "Make…", hint: "Make one", disabled: true, why: "No files", run: () => {} },
    ],
  });
  const titles = [...menu()!.querySelectorAll(".menu-item")].map((b) => b.getAttribute("title"));
  assert.deepEqual(titles, ["A Git address or a folder", "No files"]);
  await act(async () => root.unmount());
});
