// Settings opened at one setting (Ctrl K's rows, src/settings/settingItems.ts): the page is shown and the focus is on the
// setting's control, whatever kind it is. Every setting that has a row in the search has one there. Driven in jsdom.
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
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/settings-at-test.mjs");
await build({
  stdin: {
    contents: `export { AppSettings, GeneralSettings, Settings, settingItems } from "./src/index.ts";
      export { EditorSettingsPane } from "./src/editor/EditorSettingsPane.tsx";
      export { DEFAULT_EDITOR_SETTINGS } from "./src/editor/settings.ts";
      export { parseSettings } from "./src/workspace/settings.ts";`,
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
const kit = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const settings = kit.parseSettings({});
const set = () => {};
const page = (id: string, body: unknown) => ({ id, label: id, icon: "a-settings", body });
const PAGES = [
  page("general", h(kit.GeneralSettings, { settings, set })),
  page("editor", h(kit.EditorSettingsPane, { settings: kit.DEFAULT_EDITOR_SETTINGS, onSettings: set })),
  ...["malachite", "simplicial", "launcher"].map((app) => page(app, h(kit.AppSettings, { app, settings, set }))),
];
async function openAt(at: string | undefined) {
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(kit.Settings, { app: "Demo", pages: PAGES, page: at, onClose: set }) as never));
  const focus = document.activeElement;
  const shown = {
    page: document.querySelector('.settings-nav [aria-current="page"]')?.textContent,
    setting: focus?.closest("[data-setting]")?.getAttribute("data-setting") ?? null,
    control: focus?.tagName,
  };
  await act(async () => root.unmount());
  return shown;
}

test("each setting of the search opens Settings on its page, with the focus on its control", async () => {
  const at: string[] = [];
  for (const it of kit.settingItems(PAGES, (p: string) => at.push(p))) it.run();
  assert.ok(at.length > 20, `${at.length} settings`);
  for (const p of at) {
    const { page, setting, control } = await openAt(p);
    assert.equal(`${page}#${setting}`, p);
    assert.match(control!, /BUTTON|INPUT/, p);
  }
});

test("a page alone opens as before, and so does a setting that isn't there", async () => {
  assert.equal((await openAt("editor")).page, "editor");
  assert.equal((await openAt("editor#gone")).page, "editor");
  assert.equal((await openAt(undefined)).page, "general");
});
