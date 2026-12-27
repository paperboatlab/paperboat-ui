// The line over a file that is in the trash or gone (paperboat-ui#826): its words, the keys for what the app can do,
// and why Restore didn't work in the words' place. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>");
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/gone-banner-test.mjs");
await build({
  stdin: {
    contents: 'export { GoneBanner, goneTitle } from "./src/files/index.ts";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  jsx: "automatic",
  loader: { ".css": "empty" },
  external: ["react", "react-dom"],
  outfile: out,
});
const { GoneBanner, goneTitle } = await import(pathToFileURL(out).href);
const React = await import("react");
const { createRoot } = await import("react-dom/client");

async function mount(props: Record<string, unknown>) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await React.act(async () => root.render(React.createElement(GoneBanner, props)));
  return {
    words: () => host.querySelector(".pb-banner p")?.textContent,
    keys: () => [...host.querySelectorAll(".pb-banner-keys button")].map((b) => b.textContent),
    press: (name: string) =>
      React.act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === name)!.click()),
    host,
    root,
  };
}

test("in the trash: Restore, Save as… and Download copy, each does what the app gave", async () => {
  const done: string[] = [];
  const m = await mount({
    onRestore: () => done.push("restore"),
    onSaveAs: () => done.push("save"),
    onDownload: () => done.push("download"),
  });
  assert.equal(m.words(), "Moved to the trash");
  assert.deepEqual(m.keys(), ["Restore", "Save as…", "Download copy"]);
  for (const name of m.keys()) await m.press(name!);
  assert.deepEqual(done, ["restore", "save", "download"]);
});

test("gone from the trash too: no Restore, and other words", async () => {
  const m = await mount({ onSaveAs: () => {}, onDownload: () => {} });
  assert.equal(m.words(), "This file is no longer there");
  assert.deepEqual(m.keys(), ["Save as…", "Download copy"]);
});

test("why Restore didn't work stands in the words' place, and an empty why doesn't", async () => {
  const why = "Could not restore it. Use Save as.";
  assert.equal((await mount({ onRestore: () => {}, why })).words(), why);
  assert.equal((await mount({ onRestore: () => {}, why: "" })).words(), "Moved to the trash");
});

test("with no text to save (a page that hasn't joined yet) the line has no keys", async () => {
  const m = await mount({ className: "file-strip" });
  assert.equal(m.words(), "This file is no longer there");
  assert.equal(m.host.querySelector(".pb-banner-keys"), null);
  assert.ok(m.host.querySelector(".pb-banner.file-strip"));
});

test("an app says the same words where it shows something else of the file", () => {
  assert.equal(goneTitle(true), "Moved to the trash");
  assert.equal(goneTitle(false), "This file is no longer there");
});
