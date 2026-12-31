// The window of a guest who is out of a shared hub (paperboat-ui#1032), once for every app: what it says when a sign-in
// ended and when somebody took them out, its keys, the focus on its words, and an app's own keys and list.
// Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><textarea></textarea><div id=r></div>", {
  pretendToBeVisual: true,
  url: "http://hub.test/h/h_lab/julix/?open=a.jl",
});
const opened: unknown[][] = [];
Object.assign(dom.window, { open: (...a: unknown[]) => void opened.push(a) });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Element: dom.window.Element,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  cancelAnimationFrame: (n: number) => clearTimeout(n),
});
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
for (const k of ["innerWidth", "innerHeight", "location"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/access-ended-test.mjs");
await build({
  stdin: {
    contents: 'export { AccessEnded } from "./src/workspace/index.ts";',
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
const { AccessEnded } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function dialog(props: Record<string, unknown> = {}) {
  document.querySelector("textarea")!.focus(); // it opens as someone types
  const root = createRoot(document.getElementById("r")!);
  const said: string[] = [];
  await act(async () => root.render(h(AccessEnded, { onClose: () => said.push("close"), ...props })));
  const box = document.querySelector<HTMLElement>('[role="dialog"]')!;
  const title = () => box.querySelector(".dialog-head h2")?.textContent;
  const lines = () => [...box.querySelectorAll("p")].map((p) => p.textContent);
  const keys = () => [...box.querySelectorAll<HTMLButtonElement>("button")];
  const names = () => keys().map((k) => k.textContent);
  const primary = () =>
    keys()
      .filter((k) => k.classList.contains("primary"))
      .map((k) => k.textContent);
  const press = (name: string) =>
    act(async () =>
      keys()
        .find((k) => k.textContent === name)!
        .click(),
    );
  const pressEscape = () =>
    act(async () => {
      box.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
  const close = () => act(async () => root.unmount());
  return { said, box, title, lines, names, primary, press, pressEscape, close };
}

test("a sign-in that ended: Close, and the key that opens the hub's own address in a new tab", async () => {
  const d = await dialog({ help: "demo.dialog.server-gone" });
  assert.equal(d.title(), "Access ended");
  assert.deepEqual(d.lines(), ["Your sign-in to this hub has ended."]);
  assert.deepEqual(d.names(), ["Close", "Sign in, in a new tab"]);
  assert.deepEqual(d.primary(), ["Sign in, in a new tab"]);
  assert.equal(document.activeElement, d.box.querySelector("p"), "Enter or Space from someone typing presses nothing");
  assert.equal(d.box.closest("[data-help]")?.getAttribute("data-help"), "demo.dialog.server-gone");
  await d.press("Sign in, in a new tab");
  assert.deepEqual(opened.splice(0), [["/h/h_lab/", "_blank", "noopener"]]);
  assert.deepEqual(d.said, [], "it stays, for the app to take away once the sign-in works again");
  await d.press("Close");
  await d.pressEscape();
  assert.deepEqual(d.said, ["close", "close"]);
  await d.close();
});

test("where an app shares by itself, the sign-in page is the root", async () => {
  dom.reconfigure({ url: "http://lab.test:7000/?open=a.md" });
  const d = await dialog();
  await d.press("Sign in, in a new tab");
  assert.deepEqual(opened.splice(0), [["/", "_blank", "noopener"]]);
  await d.close();
});

test("somebody taken out reads who did it, and has no key back in", async () => {
  const d = await dialog({ by: "Grace" });
  assert.equal(d.title(), "Taken out of this hub");
  assert.deepEqual(d.lines(), ["Grace has taken you out of this hub.", "To come back, ask for a new invitation."]);
  assert.deepEqual(d.names(), ["Close"]);
  assert.deepEqual(d.primary(), ["Close"]);
  assert.equal(document.activeElement, d.box.querySelector("p"));
  await d.close();
});

test("an app's key for what wasn't sent stands after Close, before the key back in", async () => {
  const keys = h("button", { className: "key" }, "Download draft");
  const ended = await dialog({ keys });
  assert.deepEqual(ended.names(), ["Close", "Download draft", "Sign in, in a new tab"]);
  await ended.close();
  const out = await dialog({ by: "Grace", keys });
  assert.deepEqual(out.names(), ["Close", "Download draft"]);
  assert.deepEqual(out.primary(), [], "the app says which key of its own goes on");
  await out.close();
});

test("a list of what wasn't sent makes it a sheet, its keys in the bar and no ×", async () => {
  const list = h("textarea", { readOnly: true, value: "words of mine", "aria-label": "What you typed" });
  for (const [by, names] of [
    [undefined, ["Close", "Sign in, in a new tab"]],
    ["Grace", ["Close"]],
  ] as const) {
    const d = await dialog({ by, children: list });
    assert.ok(d.box.classList.contains("sheet"));
    assert.equal(d.box.querySelector("textarea")?.value, "words of mine");
    assert.deepEqual(d.names(), names);
    assert.equal(d.box.querySelector(".dialog-head .remove"), null);
    assert.equal(d.box.querySelector(".dialog-actions"), null);
    assert.equal(document.activeElement, d.box.querySelector("p"));
    await d.press("Close");
    assert.deepEqual(d.said, ["close"]);
    await d.close();
  }
});
