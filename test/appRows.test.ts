// What an app says it can't do stays off the page: a row of Settings › Editor, the Start page's words for a drop.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/app-rows-test.mjs");
await build({
  stdin: {
    contents: `export { EditorSettingsPane } from "./src/editor/EditorSettingsPane.tsx";
      export { DEFAULT_EDITOR_SETTINGS } from "./src/editor/settings.ts";
      export { Start } from "./src/workspace/Workspace.tsx";`,
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  loader: { ".css": "empty" },
  logLevel: "silent",
});
const kit = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function said(element: unknown, selector: string) {
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(element as never));
  const texts = [...document.querySelectorAll(selector)].map((e) => e.textContent);
  await act(async () => root.unmount());
  return texts;
}

test("the editor's settings leave out the rows of what the app doesn't do", async () => {
  const pane = (without?: string[]) =>
    h(kit.EditorSettingsPane, { settings: kit.DEFAULT_EDITOR_SETTINGS, onSettings: () => {}, without });
  const switches = async (without?: string[]) => (await said(pane(without), '[role="switch"]')).length;
  const all = await switches();
  assert.equal(await switches(["autocomplete", "lint"]), all - 2);
});

test("the Start page names what a drop takes", async () => {
  const page = (drops?: string) =>
    h(kit.Start, {
      app: "Demo",
      noun: "model",
      nouns: "models",
      hubs: false,
      recent: [],
      onOpenFolder: () => {},
      onOpenFile: () => {},
      onNew: () => {},
      onRecent: () => {},
      onDrop: () => {},
      drops,
    });
  assert.deepEqual(await said(page(), ".start-drop"), ["or drop a folder or a file here"]);
  assert.deepEqual(await said(page("a .mo file"), ".start-drop"), ["or drop a .mo file here"]);
});
