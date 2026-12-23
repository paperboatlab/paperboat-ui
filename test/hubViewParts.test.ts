// HubHead and HubStats: a hub's view as the Launcher's Hubs window and a shared hub's page draw it.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { formatBytes } from "../src/values/format.ts";

const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-view-parts-test.mjs");
await build({
  stdin: {
    contents: 'export { HubHead, HubStats } from "./src/hub/index.ts";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});

const { HubHead, HubStats } = await import(pathToFileURL(out).href);
const { createElement: h } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const page = (el: ReturnType<typeof h>) => new JSDOM(renderToStaticMarkup(el)).window.document.body;
const texts = (at: Element, selector: string) => [...at.querySelectorAll(selector)].map((e) => e.textContent);

test("the head says the hub's name, how it stands, its facts and the keys given", () => {
  const body = page(
    h(
      HubHead,
      { name: "Furuta Lab", status: { state: "live", label: "active" }, facts: ["this computer", "hub format 3"] },
      h("button", null, "Close hub"),
    ),
  );
  assert.deepEqual(texts(body, ".detail-name"), ["Furuta Lab"]);
  assert.equal(body.querySelector(".detail-name")!.getAttribute("title"), "Furuta Lab");
  assert.deepEqual(texts(body, '.detail-name-row [role="status"]'), ["active"]);
  assert.deepEqual(texts(body, ".detail-tags .tag"), ["this computer", "hub format 3"]);
  assert.deepEqual(texts(body, ".detail-end button"), ["Close hub"]);
});

test("a head with no status or facts shows neither", () => {
  const body = page(h(HubHead, { name: "Rig Bench" }));
  assert.equal(body.querySelector('[role="status"]'), null);
  assert.equal(body.querySelector(".tag"), null);
});

test("what a hub holds, in five numbers, the size written out", () => {
  const body = page(h(HubStats, { holds: { notes: 2, runs: 0, models: 1, files: 4, bytes: 4_200_000 } }));
  assert.deepEqual(texts(body, ".hub-stats > div > b"), ["2", "0", "1", "4", formatBytes(4_200_000)]);
  assert.deepEqual(texts(body, ".hub-stats > div > small"), ["notes", "runs", "model", "files", "on disk"]);
});

test("one of a thing is named as one", () => {
  const body = page(h(HubStats, { holds: { notes: 1, runs: 1, models: 1, files: 1, bytes: 1 } }));
  assert.deepEqual(texts(body, ".hub-stats > div > small"), ["note", "run", "model", "file", "on disk"]);
});
