// The floating search's preview line (paperboat-ui#164): `footer` draws a line for the selected result over the key
// footer: what Enter will do with it (Articula's quick add on a wire: the splice it will make, or why it can't). It
// follows the selection; nothing is drawn when it has nothing to say. `limit` keeps a long list (a library's
// thousands of classes) to its best rows. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/search-footer-test.mjs");
await build({
  stdin: {
    contents: 'export { Search } from "./src/commands/Search.tsx";',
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
const { Search } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const items = ["Resistor", "Capacitor", "Inductor", "Ground", "VoltageSource"].map((label) => ({
  id: label,
  label,
  group: "Parts",
  detail: "Modelica.Electrical.Analog",
  run: () => {},
}));

async function open(props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(h(Search, { items, at: { x: 100, y: 100 }, action: "insert", onClose: () => {}, ...props })),
  );
  const el = host.querySelector<HTMLElement>(".search")!;
  const input = el.querySelector("input")!;
  const key = (k: string) =>
    act(async () => {
      input.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true }));
    });
  const type = (v: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, v);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  return { root, el, key, type, preview: () => el.querySelector<HTMLElement>(".search-preview") };
}

test("the preview line follows the selected result, between the list and the key footer", async () => {
  const { root, el, key, preview } = await open({
    footer: (it?: { label: string }) => it && `R1.n - [${it.label}] - L1.p`,
  });
  assert.equal(preview()?.textContent, "R1.n - [Resistor] - L1.p");
  const kids = [...el.querySelector(".search-box")!.children].map((c) => c.className);
  assert.deepEqual(kids.slice(-3), ["search-list", "search-preview", "search-foot"]);
  await key("ArrowDown");
  assert.equal(preview()?.textContent, "R1.n - [Capacitor] - L1.p");
  await act(async () => root.unmount());
});

test("nothing to say, no line: no footer, an empty answer, or no result", async () => {
  const none = await open({});
  assert.equal(none.preview(), null);
  await act(async () => none.root.unmount());
  const empty = await open({ footer: () => null });
  assert.equal(empty.preview(), null);
  await act(async () => empty.root.unmount());
  const { root, type, preview } = await open({ footer: (it?: { label: string }) => (it ? it.label : null) });
  await type("zzz");
  assert.equal(preview(), null, "no result selected");
  await act(async () => root.unmount());
});

test("limit: only the best rows", async () => {
  const many = ["Resistor", "Capacitor", "ResistorArray", "ResistorLadder"].map((label) => ({
    ...items[0],
    id: label,
    label,
  }));
  const { root, el, type } = await open({ limit: 2, items: many });
  const rows = () => [...el.querySelectorAll(".search-row")].map((r) => r.id.replace("pb-search-", ""));
  assert.deepEqual(rows(), ["Resistor", "Capacitor"], "unsearched: the first two");
  await type("res");
  assert.deepEqual(rows(), ["Resistor", "ResistorArray"], "typed: the best two of three");
  await act(async () => root.unmount());
});
