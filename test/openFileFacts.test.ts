// Open file… in a hub says when the picked file was changed and how large it is, one way in every app, for an entry
// that brings them; what an app adds (`describe`) stands above. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/open-file-facts-test.mjs");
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

const file = (name: string, more: object = {}) => ({ path: name, name, depth: 0, kind: "file" as const, ...more });
const old = new Date(2026, 0, 5, 14, 2).getTime();
const entries = [
  file("now.jl", { modifiedAt: Date.now(), size: 1536 }),
  file("old.jl", { modifiedAt: new Date(old).toISOString() }),
  file("sized.jl", { size: 0 }),
  file("bare.jl"),
  file("notes.md", { modifiedAt: old, size: 12 }),
];

test("the picked file's time and size: its time today, else its date and time; only what it brings", async () => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () =>
    root.render(
      h(OpenFile, {
        what: "a script",
        types: ["jl"],
        hub: { id: "h", name: "lab", place: "local", path: "~/lab" },
        list: async () => entries,
        describe: (e: { name: string }) => h("small", null, `title of ${e.name}`),
        onOpen: () => {},
        onClose: () => {},
      }),
    ),
  );
  await act(async () => {});
  const pick = async (name: string) => {
    const row = [...host.querySelectorAll<HTMLElement>("[data-path]")].find((r) => r.dataset.path === name)!;
    await act(async () => row.click());
  };
  const preview = () => host.querySelector(".open-prev")!;
  const facts = () => [...preview().querySelectorAll(".facts > *")].map((el) => el.textContent);

  await pick("now.jl");
  const [changed, at, size, bytes] = facts();
  assert.deepEqual([changed, size, bytes], ["changed", "size", "1.5 kB"]);
  assert.match(at!, /^today \d\d:\d\d$/);
  // the app's own stands between the name and the facts
  const order = [...preview().children].map((el) => el.tagName);
  assert.deepEqual(order.slice(0, 3), ["B", "SMALL", "DL"]);

  await pick("old.jl");
  const day = new Date(old).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
  assert.deepEqual(facts(), ["changed", `${day} 14:02`]);

  await pick("sized.jl");
  assert.deepEqual(facts(), ["size", "0 B"]);

  await pick("bare.jl");
  assert.equal(preview().querySelector(".facts"), null);

  // a file this app doesn't open says only that
  const all = [...host.querySelectorAll<HTMLElement>('[role="radio"]')].find((r) => r.textContent === "All files")!;
  await act(async () => all.click());
  await pick("notes.md");
  assert.equal(preview().querySelector(".facts"), null);
  await act(async () => root.unmount());
});
