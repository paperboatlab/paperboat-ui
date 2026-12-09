// The floating search on a line of text (an editor's "/" menu): under the line, the field touching it and the list
// growing down; with no room below, above it, the field at the bottom touching the line and the list over it read
// bottom to top, so filtering never moves the field. Both on the text's left edge. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/search-line-test.mjs");
await build({
  stdin: {
    contents: 'export { Search, lineSide, LINE_GAP } from "./src/commands/Search.tsx";',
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
const { Search, lineSide, LINE_GAP } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const items = [
  { id: "h1", label: "Heading 1", group: "Basic", run: () => {} },
  { id: "h2", label: "Heading 2", group: "Basic", run: () => {} },
  { id: "eq", label: "Equation", group: "Math", run: () => {} },
  { id: "tb", label: "Table", group: "Insert", run: () => {} },
];

test("the side: below when the box fits under the line, above when it doesn't and there's more room above", () => {
  assert.equal(lineSide({ top: 100, bottom: 120, left: 40 }, 400, 900).side, "below");
  assert.equal(lineSide({ top: 700, bottom: 720, left: 40 }, 400, 900).side, "above");
  assert.equal(
    lineSide({ top: 300, bottom: 320, left: 40, limit: 600 }, 400, 900).side,
    "above",
    "a pane's bottom limits the room",
  );
  assert.deepEqual(
    lineSide({ top: 150, bottom: 170, left: 40 }, 800, 900),
    { side: "below", room: 900 - 170 - LINE_GAP - 8 },
    "fits nowhere: the side with more room, and its height",
  );
});

async function open(line: { top: number; bottom: number; left: number }, tall: number, zoom = 1) {
  Object.defineProperty(dom.window, "innerHeight", { value: 900, configurable: true });
  document.documentElement.style.zoom = zoom === 1 ? "" : String(zoom);
  Object.defineProperty(dom.window.HTMLElement.prototype, "scrollHeight", { get: () => tall, configurable: true });
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(h(Search, { items, line, action: "insert", onClose: () => {} })));
  const el = host.querySelector<HTMLElement>(".search")!;
  return {
    root,
    el,
    rows: () => [...el.querySelectorAll<HTMLElement>(".search-list > div")],
    input: el.querySelector("input")!,
  };
}
const key = async (input: Element, k: string) =>
  act(async () => {
    input.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true }));
  });
const selected = (el: HTMLElement) => el.querySelector('[aria-selected="true"]')?.id;

test("below the line: the field touches it, groups read down, ↓ goes to the next result", async () => {
  const { root, el, rows, input } = await open({ top: 100, bottom: 120, left: 64 }, 400);
  assert.match(el.className, /\bsearch at line below\b/);
  assert.equal(el.querySelector(".search-scrim"), null, "no scrim");
  assert.equal(el.style.getPropertyValue("--search-x"), "64px", "on the text's left edge");
  assert.equal(el.style.getPropertyValue("--search-y"), `${120 + LINE_GAP}px`, "its top just under the line");
  assert.deepEqual(
    rows().map((r) => r.querySelector(".search-group")?.textContent ?? ""),
    ["Basic", "", "Math", "Insert"],
    "a label over each group's first row",
  );
  await key(input, "ArrowDown");
  assert.equal(selected(el), "pb-search-h2");
  await act(async () => root.unmount());
});

test("above the line: its bottom on the line, the list read upward, ↑ goes to the next result", async () => {
  const { root, el, rows, input } = await open({ top: 700, bottom: 720, left: 64 }, 400);
  assert.match(el.className, /\bsearch at line above\b/);
  assert.equal(
    el.style.getPropertyValue("--search-b"),
    `${900 - 700 + LINE_GAP}px`,
    "the box's bottom just over the line: the field is anchored there",
  );
  // the list is laid out bottom to top (column-reverse): the best match, first in the list, sits next to the field;
  // a group's label is on the row read last, its top
  assert.deepEqual(
    rows().map((r) => r.querySelector(".search-group")?.textContent ?? ""),
    ["", "Basic", "Math", "Insert"],
  );
  assert.equal(selected(el), "pb-search-h1", "the best match is chosen, next to the field");
  await key(input, "ArrowUp");
  assert.equal(selected(el), "pb-search-h2", "up, away from the field, is the next result");
  await key(input, "ArrowDown");
  assert.equal(selected(el), "pb-search-h1");
  // typing filters: the side (and so the field) stays, though the box is short now
  Object.defineProperty(dom.window.HTMLElement.prototype, "scrollHeight", { get: () => 60, configurable: true });
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, "tab");
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  assert.equal(rows().length, 1);
  assert.match(el.className, /\babove\b/, "the field doesn't move: still above, its bottom on the line");
  await act(async () => root.unmount());
});

test("no room either side: capped to the larger side's room, so it never runs past the window; the list scrolls", async () => {
  const { root, el } = await open({ top: 380, bottom: 400, left: 64 }, 700);
  assert.match(el.className, /\bbelow\b/, "below has more room (900 − 400 > 380)");
  assert.equal(el.style.getPropertyValue("--search-room"), `${900 - 400 - LINE_GAP - 8}px`);
  await act(async () => root.unmount());
  const fits = await open({ top: 100, bottom: 120, left: 64 }, 400);
  assert.equal(fits.el.style.getPropertyValue("--search-room"), "", "a box that fits isn't capped");
  await act(async () => fits.root.unmount());
});

test("at 125 % page zoom: measured on screen, placed in the page's px", async () => {
  const z = 1.25;
  const { root, el } = await open({ top: 700, bottom: 720, left: 100 }, 400 / z, z); // 400 px on screen
  assert.match(el.className, /\babove\b/);
  assert.equal(el.style.getPropertyValue("--search-x"), `${100 / z}px`);
  assert.equal(
    el.style.getPropertyValue("--search-b"),
    `${(900 - 700 + LINE_GAP) / z}px`,
    "the bottom just over the line, in page px",
  );
  assert.equal(el.style.getPropertyValue("--search-room"), "");
  await act(async () => root.unmount());
  const below = await open({ top: 100, bottom: 120, left: 100 }, 400 / z, z);
  assert.equal(below.el.style.getPropertyValue("--search-y"), `${(120 + LINE_GAP) / z}px`);
  await act(async () => below.root.unmount());
  document.documentElement.style.zoom = "";
});

test("the stylesheet: above, the box is bottom-anchored and its field and list run upward", async () => {
  const css = (await import("node:fs")).readFileSync(path.join(import.meta.dirname, "../src/ui.css"), "utf8");
  assert.match(
    css,
    /\.search\.line\.above \.search-box \{[^}]*bottom: var\(--search-b\)[^}]*flex-direction: column-reverse/,
  );
  assert.match(css, /\.search\.line\.above \.search-list \{[^}]*flex-direction: column-reverse/);
  assert.match(css, /\.search\.line\.below \.search-box \{ top: var\(--search-y\)/);
  assert.match(css, /\.search\.line \.search-box \{ max-height: var\(--search-room, none\)/);
  assert.match(css, /\.search\.line \.search-list \{ min-height: 0/);
});

test("extra: rows for what is typed come after the results, and Enter runs one", async () => {
  Object.defineProperty(dom.window, "innerHeight", { value: 900, configurable: true });
  document.documentElement.style.zoom = "";
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let made = "";
  const extra = (q: string) =>
    q
      ? [
          {
            id: "new",
            label: `Create “${q}”`,
            group: "New",
            run: () => {
              made = q;
            },
          },
        ]
      : [];
  await act(async () =>
    root.render(h(Search, { items, line: { top: 100, bottom: 120, left: 64 }, extra, onClose: () => {} })),
  );
  const el = host.querySelector<HTMLElement>(".search")!,
    input = el.querySelector("input")!;
  const labels = () => [...el.querySelectorAll(".search-row")].map((r) => r.textContent);
  assert.ok(!labels().some((l) => l?.startsWith("Create")), "nothing typed: no extra row");
  const type = async (v: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, v);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  await type("Tab");
  assert.deepEqual(labels(), ["Table", "Create “Tab”"], "the match, then the row for what is typed");
  await type("Pump notes");
  assert.deepEqual(labels(), ["Create “Pump notes”"], "no match: only it, and no 'Nothing matches'");
  assert.equal(el.querySelector(".search-empty"), null);
  await key(input, "Enter");
  assert.equal(made, "Pump notes");
  await act(async () => root.unmount());
});
