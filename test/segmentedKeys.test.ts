// Segmented and Tabs (paperboat-ui#98): an arrow key moves the focus with the choice. Only the chosen option is a
// stop of the Tab order, so the focus left on the old one was on a button Tab no longer reaches. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/segmented-keys-test.mjs");
await build({
  stdin: {
    contents: 'export { Segmented, Tabs } from "./src/index.ts";',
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
const { Segmented, Tabs } = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

const options = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
];
function Chooser({ Control, extra }: { Control: unknown; extra?: Record<string, unknown> }) {
  const [v, set] = useState("a");
  return h(Control as never, { label: "Pick", value: v, onChange: set, options, tabs: options, ...extra });
}
const mount = async (Control: unknown, extra?: Record<string, unknown>) => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(h(Chooser, { Control, extra })));
  const stops = () => [...host.querySelectorAll<HTMLButtonElement>("button")];
  const key = (k: string) =>
    act(async () => {
      document.activeElement?.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true }));
    });
  return { root, stops, key };
};
const at = (stops: HTMLElement[]) => stops.findIndex((b) => b === document.activeElement);

for (const [name, Control] of [
  ["Segmented", Segmented],
  ["Tabs", Tabs],
] as const)
  test(`${name}: the arrow keys move the focus with the choice, round at the ends (#98)`, async () => {
    const { root, stops, key } = await mount(Control);
    stops()[0].focus();
    await key("ArrowRight");
    assert.equal(at(stops()), 1, "focus on the next option");
    assert.equal(stops()[1].tabIndex, 0, "the one Tab reaches is the one focused");
    await key("ArrowDown");
    assert.equal(at(stops()), 2);
    await key("ArrowRight");
    assert.equal(at(stops()), 0, "round at the end");
    await key("ArrowLeft");
    assert.equal(at(stops()), 2, "round at the start");
    await key("ArrowUp");
    assert.equal(at(stops()), 1);
    await act(async () => root.unmount());
  });

test("Segmented: read-only keeps the focus and the choice where they are", async () => {
  const { root, stops, key } = await mount(Segmented, { readOnly: true });
  stops()[0].focus();
  await key("ArrowRight");
  assert.equal(at(stops()), 0);
  assert.equal(stops()[0].getAttribute("aria-checked"), "true");
  await act(async () => root.unmount());
});

test("Segmented: a choice that can't be had is greyed, and the arrows pass over it", async () => {
  const some = [options[0], { ...options[1], disabled: true, hint: "Needs a board" }, options[2]];
  const { root, stops, key } = await mount(Segmented, { options: some });
  assert.deepEqual(
    stops().map((b) => b.disabled),
    [false, true, false],
  );
  assert.equal(stops()[1].title, "Needs a board");
  stops()[0].focus();
  await key("ArrowRight");
  assert.equal(at(stops()), 2);
  await key("ArrowRight");
  assert.equal(at(stops()), 0);
  await act(async () => root.unmount());
});

test("Segmented: with no other choice to be had, an arrow changes nothing", async () => {
  const { root, stops, key } = await mount(Segmented, {
    options: [options[0], { ...options[1], disabled: true }],
  });
  stops()[0].focus();
  await key("ArrowRight");
  assert.equal(at(stops()), 0);
  assert.equal(stops()[0].getAttribute("aria-checked"), "true");
  await act(async () => root.unmount());
});
