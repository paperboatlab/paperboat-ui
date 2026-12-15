// Open's Nested ("By station") view (paperboat-ui#219): ↑ ↓ Home End move through its rows as they do in FileTree,
// picking the row they land on so Enter opens it. Driven in jsdom.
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
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/open-nested-keys-test.mjs");
await build({
  stdin: {
    contents: 'export { OpenFile } from "./src/hub/Hub.tsx";',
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
const { OpenFile } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const file = (p: string, parent?: string | null) => ({
  path: p,
  name: p.split("/").pop()!,
  depth: p.split("/").length - 1,
  kind: "file" as const,
  ...(parent === undefined ? {} : { parent }),
});
const entries = [
  file("a.psf"),
  file("a-1.pst", "a.psf"),
  file("a-2.pst", "a.psf"),
  file("b.psf"),
  file("b-1.pst", "b.psf"),
  file("lost.pst", null),
];

test("↑ ↓ Home End move through the Nested rows, picking each; Enter opens the one it is on (#219)", async () => {
  const opened: string[] = [];
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () =>
    root.render(
      h(OpenFile, {
        what: "a flow",
        types: ["psf", "pst"],
        hub: { id: "h", name: "lab", place: "local", path: "~/lab" },
        list: async () => entries,
        byParent: { label: "By station", orphans: "No station" },
        onOpen: (p: string) => opened.push(p),
        onClose: () => {},
      }),
    ),
  );
  await act(async () => {});
  const rows = () => [...host.querySelectorAll<HTMLElement>('[role="treeitem"]')];
  const names = () => rows().map((r) => r.dataset.path);
  assert.deepEqual(names(), ["a.psf", "a-1.pst", "a-2.pst", "b.psf", "b-1.pst", "lost.pst"]);
  const key = (k: string) =>
    act(async () => {
      document.activeElement?.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
      );
    });
  const on = () => (document.activeElement as HTMLElement).dataset.path;
  rows()[0].focus();
  await key("ArrowDown");
  assert.equal(on(), "a-1.pst");
  assert.equal(host.querySelector('[aria-selected="true"]')?.getAttribute("data-path"), "a-1.pst", "it is picked");
  await key("ArrowDown");
  await key("ArrowDown");
  assert.equal(on(), "b.psf");
  await key("ArrowUp");
  assert.equal(on(), "a-2.pst");
  await key("End");
  assert.equal(on(), "lost.pst");
  await key("ArrowDown");
  assert.equal(on(), "lost.pst", "it stops at the end");
  await key("Home");
  assert.equal(on(), "a.psf");
  await key("ArrowUp");
  assert.equal(on(), "a.psf", "it stops at the start");
  await key("ArrowDown");
  await key("Enter");
  assert.deepEqual(opened, ["a-1.pst"], "Enter opens the row the arrows reached");
  // a folded parent's children are not stops
  rows()[0].focus();
  await key("ArrowLeft");
  assert.deepEqual(names(), ["a.psf", "b.psf", "b-1.pst", "lost.pst"]);
  await key("ArrowDown");
  assert.equal(on(), "b.psf");
  await act(async () => root.unmount());
});
