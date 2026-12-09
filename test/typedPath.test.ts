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
    contents: 'export { TypedPath } from "./src/workspace/index.ts";',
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
const { TypedPath } = await import(pathToFileURL(out).href);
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
