// An installed package chosen in the environment shows its information beneath the list, the card the registry's
// packages have: found, not found, no network, a folder's or Git's (never asked), and a quick switch between two.
// Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/installed-info-test.mjs");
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

const registry = { title: "General", items: [], add: () => {} };
const packages = [
  { name: "DataFrames", version: "1.9.0" },
  { name: "Plots", version: "1.40.0" },
  { name: "Mine", version: "0.1.0", from: { kind: "folder", where: "/home/me/Mine" } },
  { name: "Edge", version: "0.2.0", from: { kind: "git", where: "https://example.org/Edge.jl.git" } },
];
const found = (name: string, latest: string) => ({
  name,
  latest,
  description: `${name} does a thing`,
  repo: `https://github.com/x/${name}.jl`,
  versions: [latest, "1.0.0"],
  id: `uuid-${name}`,
  facts: ["12 stars"],
});
const later = <T>() => {
  let ok!: (v: T) => void, no!: (e: Error) => void;
  const promise = new Promise<T>((a, b) => ((ok = a), (no = b)));
  return { promise, ok, no };
};

async function show(info?: (name: string) => Promise<unknown>) {
  const host = document.body.appendChild(document.createElement("div")),
    root = createRoot(host);
  await act(async () =>
    root.render(
      h(PackagePanel, { runtime: null, registry, busy: "", environment: { title: "environment", packages, info } }),
    ),
  );
  const row = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>(".pk-pkg .pk-name")].find((b) => b.textContent === name)!;
  const choose = (name: string) => act(async () => row(name).click());
  const card = () => host.querySelector(".pk-card");
  return { host, root, row, choose, card, done: () => act(async () => root.unmount()) };
}

test("nothing is asked at load; choosing asks once, the spinner shows while it reads, then the registry's card", async () => {
  const asked: string[] = [];
  const wait = later<unknown>();
  const p = await show((n) => (asked.push(n), wait.promise));
  assert.deepEqual(asked, [], "not at load");
  assert.equal(p.card(), null);
  await p.choose("DataFrames");
  assert.deepEqual(asked, ["DataFrames"]);
  assert.ok(p.card()?.querySelector(".pk-busy .spinner"), "the folding paper while it reads");
  assert.equal(p.card()?.querySelector(".pk-card-head .tag")?.textContent, "1.9.0", "the installed version at once");
  await act(async () => wait.ok(found("DataFrames", "1.10.0")));
  const c = p.card()!;
  assert.equal(c.querySelector(".pk-busy"), null);
  assert.equal(c.querySelector(".pk-desc")?.textContent, "DataFrames does a thing");
  assert.equal(c.querySelector(".pk-card-head .tag")?.textContent, "1.9.0", "installed, not the newest");
  assert.deepEqual(
    [...c.querySelectorAll(".pk-facts span")].map((s) => s.textContent),
    ["newest 1.10.0", "12 stars"],
  );
  assert.equal(c.querySelector(".pk-repo")?.textContent, "x/DataFrames.jl");
  assert.equal(c.querySelector(".pk-installed")?.textContent, "installed");
  assert.equal(c.querySelector(".pk-quiet"), null);
  await p.done();
});

test("the registry has no such package, or no network: what is known and one quiet line, no error", async () => {
  for (const why of ["no package named Plots in the General registry", "offline"]) {
    const p = await show(() => Promise.reject(new Error(why)));
    await p.choose("Plots");
    const c = p.card()!;
    assert.equal(c.querySelector(".pk-card-head b")?.textContent, "Plots");
    assert.equal(c.querySelector(".pk-card-head .tag")?.textContent, "1.40.0");
    assert.equal(c.querySelector(".pk-quiet")?.textContent, "no more information");
    assert.equal(c.querySelector(".pk-busy"), null);
    assert.equal(p.host.querySelector(".pk-error"), null, "never an error");
    await p.done();
  }
  const none = await show(() => Promise.resolve(null));
  await none.choose("Plots");
  assert.equal(none.card()?.querySelector(".pk-quiet")?.textContent, "no more information");
  await none.done();
});

test("a package from a folder or Git is never asked of the registry; its card says where it is from", async () => {
  const asked: string[] = [];
  const p = await show((n) => (asked.push(n), Promise.resolve(found(n, "9.9.9"))));
  await p.choose("Mine");
  assert.equal(p.card()?.querySelector(".pk-facts")?.textContent, "from a folder: /home/me/Mine");
  assert.equal(p.card()?.querySelector(".pk-quiet")?.textContent, "no more information");
  await p.choose("Edge");
  assert.equal(p.card()?.querySelector(".pk-facts")?.textContent, "from Git: https://example.org/Edge.jl.git");
  assert.deepEqual(asked, [], "no lookup for either");
  await p.done();
});

test("quick switching: the answer of the package chosen before never shows under the one chosen now", async () => {
  const first = later<unknown>(),
    second = later<unknown>();
  const p = await show((n) => (n === "DataFrames" ? first.promise : second.promise));
  await p.choose("DataFrames");
  await p.choose("Plots");
  await act(async () => second.ok(found("Plots", "1.41.0")));
  assert.equal(p.card()?.querySelector(".pk-card-head b")?.textContent, "Plots");
  await act(async () => first.ok(found("DataFrames", "1.10.0"))); // late: DataFrames was left
  assert.equal(p.card()?.querySelector(".pk-card-head b")?.textContent, "Plots");
  assert.equal(p.card()?.querySelector(".pk-desc")?.textContent, "Plots does a thing");
  // and a late failure of the one left doesn't turn the card of the one chosen to "no more information"
  const a = later<unknown>(),
    b = later<unknown>();
  const q = await show((n) => (n === "DataFrames" ? a.promise : b.promise));
  await q.choose("DataFrames");
  await q.choose("Plots");
  await act(async () => a.no(new Error("offline")));
  assert.ok(q.card()?.querySelector(".pk-busy .spinner"), "Plots is still being read");
  await act(async () => b.ok(found("Plots", "1.40.0")));
  assert.equal(q.card()?.querySelector(".pk-desc")?.textContent, "Plots does a thing");
  assert.equal(
    q.card()?.querySelector(".pk-facts")?.textContent,
    "12 stars",
    "newest is the installed one: not said twice",
  );
  await p.done();
  await q.done();
});

test("the same package again closes its card; a panel without a lookup has no choosing", async () => {
  const p = await show((n) => Promise.resolve(found(n, "1.10.0")));
  await p.choose("Plots");
  assert.ok(p.card());
  await p.choose("Plots");
  assert.equal(p.card(), null);
  await p.done();
  const plain = await show(undefined);
  assert.equal(plain.host.querySelectorAll(".pk-pkg .pk-name").length, 0);
  await plain.done();
});
