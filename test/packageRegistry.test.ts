// PackagePanel's registry: one search field, a heading over the list, and what each state says (before a search, results,
// none, offline, a chosen package), for a registry the app searches and for one filtered here. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/package-registry-test.mjs");
await build({
  stdin: {
    contents: 'export { PackagePanel } from "./src/packages/PackagePanel.tsx";',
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
const { PackagePanel } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

type Found = { results: { name: string }[]; total?: number };
/** The panel on its registry tab. */
async function show(registry: Record<string, unknown>, noun?: string) {
  const host = document.body.appendChild(document.createElement("div")),
    root = createRoot(host);
  await act(async () =>
    root.render(
      h(PackagePanel, {
        runtime: null,
        environment: { title: "environment", packages: [] },
        registry: { title: "General", items: [], add: () => {}, ...registry },
        busy: "",
        noun,
      }),
    ),
  );
  await act(async () => host.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click());
  const input = host.querySelector<HTMLInputElement>(".pk-find input")!;
  const type = (text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300)); // the search waits for a pause in the typing
    });
  const text = (q: string) => [...host.querySelectorAll(q)].map((e) => e.textContent);
  return { host, input, type, text, done: () => act(async () => (root.unmount(), host.remove())) };
}
const shelf = [{ name: "Plots" }, { name: "DataFrames" }];
const general = (found: Found, more = {}) => ({
  placeholder: "Search Julia packages",
  source: "github.com/JuliaRegistries",
  items: shelf,
  typeVersion: true,
  search: async () => found,
  ...more,
});

test("before a search: the field says what to do, the list is headed Suggested, and nothing else is said", async () => {
  const p = await show(general({ results: [], total: 0 }));
  assert.equal(p.input.placeholder, "Search Julia packages");
  assert.equal(p.input.getAttribute("aria-label"), "Search Julia packages");
  assert.ok(p.host.querySelector(".pk-find svg"), "the search icon");
  assert.deepEqual(p.text(".pk-heading"), ["Suggested"]);
  assert.doesNotMatch(p.host.textContent!, /find|General|github|certain version/);
  assert.equal(p.host.querySelector(".pk-notice"), null);
  await p.done();
});

test("results: how many were found, one or more, and once how a version is added, with the name typed", async () => {
  const p = await show(general({ results: [{ name: "DataFrames" }, { name: "DataStructures" }], total: 12 }));
  await p.type("data");
  assert.deepEqual(p.text(".pk-heading"), ["12 packages found"]);
  assert.deepEqual(p.text(".hint"), ["For a certain version, type data@1.6"]);
  await p.type("dataframes"); // the registry's own spelling, when it has the name
  assert.deepEqual(p.text(".hint"), ["For a certain version, type DataFrames@1.6"]);
  await p.type("DataFrames@1.6"); // said once: not to someone who did it
  assert.deepEqual(p.text(".hint"), []);
  await p.done();
  const one = await show(general({ results: [{ name: "Plots" }], total: 1 }));
  await one.type("plots");
  assert.deepEqual(one.text(".pk-heading"), ["1 package found"]);
  await one.done();
});

test("no match: the sentence for none and the version line, no heading", async () => {
  const p = await show(general({ results: [], total: 0 }));
  await p.type("zzz");
  assert.deepEqual(p.text(".pk-heading"), []);
  assert.equal(p.text(".pk-results")[0], "No package matches “zzz”.For a certain version, type zzz@1.6", "no bare 0");
  assert.deepEqual(p.text(".hint"), ["No package matches “zzz”.", "For a certain version, type zzz@1.6"]);
  await p.done();
});

test("a name that was typed, not looked up: nothing is said to be found, and an empty shelf says nothing", async () => {
  const p = await show(general({ results: [{ name: "numpy" }] }, { items: [], placeholder: "Type a package name" }));
  assert.equal(p.input.placeholder, "Type a package name");
  assert.deepEqual([...p.text(".pk-heading"), ...p.text(".hint")], []);
  await p.type("n"); // too short to ask: no "none" of it
  assert.deepEqual([...p.text(".pk-heading"), ...p.text(".hint")], []);
  await p.type("numpy");
  assert.deepEqual(p.text(".pk-heading"), []);
  assert.deepEqual(p.text(".pk-row .nm"), ["numpy"]);
  await p.done();
});

test("offline: the app's sentence under the field, only while it gives one", async () => {
  const notice = "You are offline: this is the last copy of the list";
  const p = await show(general({ results: shelf, total: 2 }, { notice }));
  assert.deepEqual(p.text(".pk-notice"), [notice]);
  await p.done();
});

test("a chosen package: the registry it is from, a plain fact, its address the tip", async () => {
  const p = await show(
    general({ results: [], total: 0 }, { detail: async (name: string) => ({ name, facts: ["12 stars"] }) }),
  );
  await act(async () => p.host.querySelector<HTMLButtonElement>(".pk-row .pk-name")!.click());
  assert.deepEqual(p.text(".pk-facts span"), ["from General", "12 stars"]);
  assert.equal(p.host.querySelector<HTMLElement>(".pk-facts span")!.title, "github.com/JuliaRegistries");
  await p.done();
});

test("an app that gives no words (Simplicial's toolkits, Articula's libraries): the field and the heading by its noun", async () => {
  const p = await show(
    { title: "OpenModelica index", items: [{ name: "Modelica" }, { name: "Buildings" }] },
    "library",
  );
  assert.equal(p.input.placeholder, "Search libraries");
  assert.deepEqual(p.text(".pk-heading"), ["2 libraries"]);
  await p.type("buil");
  assert.deepEqual(p.text(".pk-heading"), ["1 library found"]);
  assert.deepEqual(p.text(".hint"), [], "its versions are picked on the card");
  await p.type("zzz");
  assert.deepEqual(p.text(".hint"), ["No library matches “zzz”."]);
  await p.done();
});
