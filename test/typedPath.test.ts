// TypedPath, the browser's fallback for a folder or file dialog: Enter opens the path typed, and only that. Its
// keypress is kept from the button focus goes back to when the box closes (the Change… that opened it), which would
// otherwise open the box again (articula#204). Driven in jsdom.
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
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/typed-path-test.mjs");
await build({
  stdin: {
    contents: 'export { TypedPath, usePickSave } from "./src/workspace/index.ts";',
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
const { TypedPath, usePickSave } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("Enter opens the path typed, and its keypress goes no further", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const said: string[] = [];
  await act(async () =>
    root.render(
      h(TypedPath, {
        title: "Where to make the package",
        onOpen: (p: string) => said.push(`open ${p}`),
        onClose: () => said.push("close"),
      }),
    ),
  );
  const input = host.querySelector<HTMLInputElement>("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, " ~/work/out ");
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  const enter = new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await act(async () => {
    input.dispatchEvent(enter);
  });
  assert.deepEqual(said, ["open ~/work/out"]);
  assert.equal(enter.defaultPrevented, true, "the keypress would click the button focus returns to");
  await act(async () => root.unmount());
});

const type = async (input: HTMLInputElement, text: string) => {
  const { act: run } = await import("react");
  await run(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
};
const press = (el: Element, key: string) =>
  act(async () => {
    el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

test("save mode: where to save, its key, and only a whole path (paperboat-ui#280)", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const said: string[] = [];
  await act(async () =>
    root.render(
      h(TypedPath, {
        save: true,
        title: "Save the figure",
        initial: "~/figures/fig-1.png",
        onOpen: (p: string) => said.push(`save ${p}`),
        onClose: () => said.push("close"),
      }),
    ),
  );
  assert.match(host.textContent!, /type where to save the file/);
  assert.ok([...host.querySelectorAll("button")].some((b) => b.textContent === "Save"));
  const input = host.querySelector<HTMLInputElement>("input")!;
  assert.equal(input.value, "~/figures/fig-1.png");
  await type(input, "fig-1.png");
  await press(input, "Enter");
  assert.deepEqual(said, [], "not a whole path");
  assert.match(host.textContent!, /A whole path/);
  await type(input, "/tmp/fig-1.png");
  await press(input, "Enter");
  assert.deepEqual(said, ["save /tmp/fig-1.png"]);
  await act(async () => root.unmount());
});

test("usePickSave: the system's dialog in a Paperboat window, else the path typed with ~ as home", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let api: { pick: (o: object) => Promise<string | null>; element: unknown } | undefined;
  const Uses = () => {
    api = usePickSave();
    return h("div", null, api!.element as never);
  };
  await act(async () => root.render(h(Uses)));
  // a browser tab: typed, starting at the name with home as ~
  let picked = api!.pick({ name: "/home/me/a/untitled.jl", types: ["jl"], title: "New script", home: "/home/me" });
  await act(async () => {});
  const input = host.querySelector<HTMLInputElement>("input")!;
  assert.equal(input.value, "~/a/untitled.jl");
  await type(input, "~/b/x.jl");
  await press(input, "Enter");
  assert.equal(await picked, "/home/me/b/x.jl");
  assert.equal(host.querySelector("input"), null, "closed");
  // Esc: null
  picked = api!.pick({ name: "x.jl", title: "New script", typed: "~/x.jl", ok: "Create" });
  await act(async () => {});
  assert.equal(host.querySelector<HTMLInputElement>("input")!.value, "~/x.jl");
  assert.ok([...host.querySelectorAll("button")].some((b) => b.textContent === "Create"));
  await act(async () => {
    [...host.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Cancel"))!.click();
  });
  assert.equal(await picked, null);
  // a Paperboat window: its shell's dialog, nothing drawn
  const asked: unknown[] = [];
  Object.assign(dom.window, {
    paperboatShell: { pickSave: async (...a: unknown[]) => (asked.push(a), "/home/me/y.png") },
  });
  try {
    assert.equal(await api!.pick({ name: "y.png", types: ["png"], title: "Save the figure" }), "/home/me/y.png");
    assert.deepEqual(asked, [["y.png", ["png"], "Save the figure"]]);
    assert.equal(host.querySelector("input"), null);
  } finally {
    delete (dom.window as { paperboatShell?: unknown }).paperboatShell;
  }
  await act(async () => root.unmount());
});
