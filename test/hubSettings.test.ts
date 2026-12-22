// HubSettings: the pane's sections, with Location for where the hub is kept (owner, 2026-12-21), for a hub on this
// computer and one a sync app keeps.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-settings-test.mjs");
await build({
  stdin: {
    contents: 'export { HubSettings } from "./src/hub/Hub.tsx";',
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
const { HubSettings } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const props = {
  values: { author: "lab", keep: "1y", ignore: "*.tmp" },
  onSet() {},
  onRename() {},
  onMove() {},
  onRemove() {},
};

test("the Settings pane says Location for where a hub is kept: a folder here, or a cloud's", async () => {
  const root = createRoot(document.getElementById("r")!);
  const pane = () => document.querySelector(".hub-settings")!;
  const sections = () => [...pane().querySelectorAll("h3")].map((el) => el.textContent);
  const rows = () =>
    [...pane().querySelectorAll(".settings-section")]
      .find((s) => s.querySelector("h3")?.textContent === "Location")!
      .querySelectorAll(".set-row");

  await act(async () =>
    root.render(
      h(HubSettings, { ...props, hub: { id: "1", name: "tank-lab", place: "local", path: "~/hubs/tank-lab" } }),
    ),
  );
  assert.deepEqual(sections(), ["The hub", "Location", "History", "Remove"]);
  assert.ok(!pane().textContent?.includes("Where it lives"), "the old title is gone");
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].querySelector("b")?.textContent, "Folder");
  assert.equal(rows()[0].querySelector("small")?.textContent, "On this computer");
  assert.equal(rows()[0].querySelector(".well")?.textContent?.replace("\u200e", ""), "~/hubs/tank-lab");
  assert.equal(rows()[0].querySelector(".sctl .key")?.textContent, "Move…");

  await act(async () =>
    root.render(
      h(HubSettings, {
        ...props,
        hub: { id: "2", name: "pump-rig", place: "google-drive", path: "My Drive/paperboat/pump-rig" },
      }),
    ),
  );
  assert.deepEqual(sections(), ["The hub", "Location", "History", "Remove"]);
  assert.equal(
    rows()[0].querySelector("small")?.textContent,
    "In Google Drive: its app on this computer keeps it in sync",
  );
  await act(async () => root.unmount());
});
