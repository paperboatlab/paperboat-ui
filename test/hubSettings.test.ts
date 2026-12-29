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
    contents: 'export { HubSettings, OpenHubSettings } from "./src/hub/Hub.tsx";',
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
const { HubSettings, OpenHubSettings } = await import(pathToFileURL(out).href);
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
        hub: { id: "2", name: "pump-rig", place: "google-drive", path: "My Drive/Paperboat/pump-rig" },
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

test("the open hub in an app's Settings: its keys, why one is off, and where the hub's own settings are", async () => {
  const root = createRoot(document.getElementById("r")!);
  const page = () => document.querySelector(".hub-settings")!;
  const names = () => [...page().querySelectorAll(".set-row b")].map((el) => el.textContent);
  const keys = () => [...page().querySelectorAll<HTMLButtonElement>("button")];
  const done: string[] = [];
  const hub = {
    name: "tank-lab",
    path: "/home/lab/hubs/tank-lab",
    onSwitch: () => done.push("switch"),
    onClose: () => done.push("close"),
  };
  const note =
    "The hub's own settings (its name, author, history and what it leaves out) are set in the Launcher, or in Malachite.";

  await act(async () => root.render(h(OpenHubSettings, hub)));
  assert.deepEqual(names(), ["Name", "Folder", "Close hub"]);
  assert.equal(page().querySelector("h3")?.textContent, "The hub");
  assert.equal(page().querySelector(".settings-note")?.textContent, note);
  assert.equal(page().querySelector(".well.wide")?.textContent, "\u200e/home/lab/hubs/tank-lab");
  assert.equal(page().querySelectorAll("small").length, 0, "no words the app didn't say");
  assert.deepEqual(
    keys().map((k) => [k.textContent, k.disabled]),
    [
      ["Switch hub…", false],
      ["Close hub", false],
    ],
  );
  await act(async () => {
    for (const k of keys()) k.click();
  });
  assert.deepEqual(done, ["switch", "close"]);

  // no Hubs window here, a folder written short, a guest who may not close it, and what the app says of each
  await act(async () =>
    root.render(
      h(OpenHubSettings, {
        ...hub,
        onSwitch: undefined,
        shown: "~/hubs/tank-lab",
        closeOff: "the host decides",
        hints: { name: "Its scripts are here", folder: "On this computer", close: "Back to the Start page" },
      }),
    ),
  );
  assert.deepEqual(
    [...page().querySelectorAll("small")].map((el) => el.textContent),
    ["Its scripts are here", "On this computer", "Back to the Start page"],
  );
  assert.equal(page().querySelector(".well.wide")?.textContent, "\u200e~/hubs/tank-lab");
  assert.equal(page().querySelector(".well.wide")?.getAttribute("title"), "/home/lab/hubs/tank-lab");
  assert.deepEqual(
    keys().map((k) => [k.textContent, k.disabled, k.title]),
    [["Close hub", true, "the host decides"]],
  );

  await act(async () => root.render(h(OpenHubSettings, { ...hub, switchOff: "a run is going" })));
  assert.deepEqual([keys()[0].disabled, keys()[0].title], [true, "a run is going"]);
  await act(async () => root.unmount());
});

test("Author and Leave out: Escape gives a text up, Enter and leaving take it, one emptied is saved as empty", async () => {
  const root = createRoot(document.getElementById("r")!);
  const sets: string[][] = [];
  const pane = (id: string) =>
    h(HubSettings, {
      ...props,
      hub: { id, name: id, place: "local", path: `~/hubs/${id}` },
      onSet: (key: string, value: string) => sets.push([id, key, value]),
    });
  const field = (label: string) => document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  const type = (label: string, text: string) =>
    act(async () => {
      field(label).focus();
      // past React's own setter, so that it hears the change
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(field(label), text);
      field(label).dispatchEvent(new window.Event("input", { bubbles: true }));
    });
  const press = (label: string, key: string) =>
    act(async () => void field(label).dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true })));
  const leave = (label: string) => act(async () => field(label).blur());

  await act(async () => root.render(pane("tank-lab")));
  for (const [label, was] of [
    ["Author", "lab"],
    ["Leave out", "*.tmp"],
  ]) {
    await type(label, "half");
    await press(label, "Escape");
    assert.equal(field(label).value, was, `${label}: the value shows again`);
    await leave(label);
  }
  assert.deepEqual(sets, [], "given up");
  await type("Author", "");
  await leave("Author");
  await type("Leave out", "*.log");
  await press("Leave out", "Enter");
  assert.deepEqual(sets.splice(0), [
    ["tank-lab", "author", ""],
    ["tank-lab", "ignore", "*.log"],
  ]);
  // another hub shown while a text is typed: it goes to the hub it was typed for
  await type("Author", "bench");
  await act(async () => root.render(pane("pump-rig")));
  assert.deepEqual(sets, [["tank-lab", "author", "bench"]]);
  assert.equal(field("Author").value, "lab");
  await act(async () => root.unmount());
});
