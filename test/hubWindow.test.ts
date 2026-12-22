// HubWindow: the hub's window a page draws where no Launcher draws the Hubs window (a shared hub in a browser). This
// hub only: its head and keys, what it holds as it arrives, and no list of hubs.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-window-test.mjs");
await build({
  stdin: {
    contents: 'export { HubWindow } from "./src/hub/index.ts";',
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
const { HubWindow } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const DATA = {
  holds: { notes: 3, runs: 1, models: 2, files: 9, bytes: 2048 },
  fileTypes: { notes: 3, models: 2, runs: 1, media: 0, others: 3 },
  recent: [{ path: "notes/pendulum.md", modifiedAt: 0, category: "notes" }],
};

async function open(props: Record<string, unknown> = {}) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const said: string[] = [];
  await act(async () =>
    root.render(h(HubWindow, { name: "Furuta Lab", where: "shared hub", onClose: () => said.push("close"), ...props })),
  );
  const texts = (selector: string) => [...host.querySelectorAll(selector)].map((e) => e.textContent);
  const press = (label: string) =>
    act(async () => {
      const key = [...host.querySelectorAll("button")].find((b) => (b.ariaLabel ?? b.textContent) === label);
      assert.ok(key, `a key "${label}"`);
      key.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  return { host, said, texts, press, done: () => act(async () => root.unmount()) };
}

test("it is one hub's window: its name, how it stands, where it is, and the keys given", async () => {
  const said: string[] = [];
  const w = await open({ onCloseHub: () => said.push("close hub"), onSignOut: () => said.push("sign out") });
  assert.deepEqual(w.texts(".dialog-head h2"), ["Hub"]);
  assert.deepEqual(w.texts(".detail-name"), ["Furuta Lab"]);
  assert.deepEqual(w.texts('.detail-name-row [role="status"]'), ["active"]);
  assert.deepEqual(w.texts(".detail-tags .tag"), ["shared hub"]);
  assert.deepEqual(w.texts(".detail-end button"), ["Close hub", "Sign out"]);
  assert.equal(w.host.querySelector(".hub-pick, .item-list"), null, "no list of hubs");
  await w.press("Close hub");
  await w.press("Sign out");
  await w.press("Close");
  assert.deepEqual([said, w.said], [["close hub", "sign out"], ["close"]]);
  await w.done();
});

test("with no key given there is none, and with nothing to read, no counts", async () => {
  const w = await open();
  assert.equal(w.host.querySelector(".detail-end button"), null);
  assert.equal(w.host.querySelector(".hub-stats, .pb-hub-overview, .empty-state"), null);
  await w.done();
});

test("what the hub holds arrives: a wait, then its counts and cards", async () => {
  let give!: (d: typeof DATA) => void,
    reads = 0;
  const w = await open({
    load: () => {
      reads++;
      return new Promise((r) => {
        give = r;
      });
    },
  });
  assert.match(w.host.querySelector(".empty-state")!.textContent!, /reading hub overview/);
  await act(async () => give(DATA));
  assert.equal(w.host.querySelector(".empty-state"), null);
  assert.deepEqual(w.texts(".hub-stats > div > b"), ["3", "1", "2", "9", "2 kB"]);
  assert.match(w.host.querySelector(".pb-hub-overview")!.textContent!, /pendulum\.md/);
  assert.equal(reads, 1, "read once");
  await w.done();
});

test("a hub that cannot be read says so, and keeps its keys", async () => {
  const w = await open({
    load: () => Promise.reject(new Error("the host did not answer")),
    onSignOut: () => {},
  });
  assert.match(w.host.querySelector(".pb-hub-overview")!.textContent!, /the host did not answer/);
  assert.equal(w.host.querySelector(".hub-stats"), null);
  assert.deepEqual(w.texts(".detail-end button"), ["Sign out"]);
  await w.done();
});
