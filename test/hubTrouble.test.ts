// A hub that is listed but cannot be used (`paperboat hub list --json`: `missing` with `notHub` for a folder that is there
// and has no .paperboat/hub.toml, or with `problem` for a hub.toml that cannot be read; `missing` alone is a folder that
// is gone): the Hub model, the bar's well, the Connect to a hub rows and the Hub pill each say which, in the same words.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { describeHubButton, hubStatus, hubTrouble, MISSING_FOLDER, NOT_A_HUB, type Hub } from "../src/hub/hubModel.ts";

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
const out = path.join(import.meta.dirname, "../node_modules/.cache/hub-trouble-test.mjs");
await build({
  stdin: {
    contents:
      'export { ConnectHub, HubButton, hubTrouble, MISSING_FOLDER, NOT_A_HUB } from "./src/hub/index.ts"; export { WorkspaceWell } from "./src/workspace/index.ts";',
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
  loader: { ".css": "empty", ".webp": "file" },
});
const kit = await import(pathToFileURL(out).href);
const { ConnectHub, HubButton, WorkspaceWell } = kit;
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const WHY = "hub.toml: line 3: expected a key";
const hub = (more: Partial<Hub> = {}): Hub => ({
  id: "h1",
  name: "tank-lab",
  place: "local",
  path: "~/hubs/tank-lab",
  ...more,
});
// what `hub list --json` gives for each: gone, a folder with no hub settings, a hub.toml that can't be read
const GONE = hub({ missing: true });
const NOT_HUB = hub({ missing: true, notHub: true });
const BROKEN = hub({ missing: true, problem: WHY });

test("a hub that can't be used says why: the folder is gone, it isn't a hub, or its hub.toml can't be read", () => {
  assert.equal(MISSING_FOLDER, "can't find the folder");
  assert.equal(NOT_A_HUB, "isn't a hub");
  assert.equal(hubTrouble(hub()), null);
  assert.equal(hubTrouble(GONE), MISSING_FOLDER, "missing alone is as it was");
  assert.equal(hubTrouble(NOT_HUB), NOT_A_HUB);
  assert.equal(hubTrouble(BROKEN), WHY);
  assert.equal(hubTrouble(hub({ notHub: true })), NOT_A_HUB, "the flags say it without `missing`");
  assert.equal(hubTrouble({ ...BROKEN, notHub: true }), NOT_A_HUB, "a folder that is no hub has no hub.toml to read");
  assert.deepEqual(hubStatus(GONE), { text: MISSING_FOLDER, bad: true });
  assert.deepEqual(hubStatus(NOT_HUB), { text: NOT_A_HUB, bad: true });
  assert.deepEqual(hubStatus(BROKEN), { text: WHY, bad: true });
});

test("the words and the function are exported from the hub entry, for the apps to share", () => {
  assert.equal(kit.MISSING_FOLDER, MISSING_FOLDER);
  assert.equal(kit.NOT_A_HUB, NOT_A_HUB);
  assert.equal(kit.hubTrouble(NOT_HUB), NOT_A_HUB);
});

test("the Hub pill's tooltip and label say it too, and `missing` alone still says the folder is gone", () => {
  assert.equal(describeHubButton(NOT_HUB).title, `tank-lab · local (~/hubs/tank-lab) · ${NOT_A_HUB}`);
  assert.equal(describeHubButton(BROKEN).title, `tank-lab · local (~/hubs/tank-lab) · ${WHY}`);
  assert.equal(describeHubButton(GONE).title, `tank-lab · local (~/hubs/tank-lab) · ${MISSING_FOLDER}`);
  assert.equal(describeHubButton(NOT_HUB).missing, true);
  assert.equal(describeHubButton(NOT_HUB).name, "tank-lab", "the name is the hub's own, with no suffix");
  // the app's own override: true says the same words the hub carries; false says nothing is wrong
  assert.equal(describeHubButton(NOT_HUB, true).title.endsWith(NOT_A_HUB), true);
  assert.equal(describeHubButton(hub(), true).title.endsWith(MISSING_FOLDER), true);
  assert.equal(describeHubButton(NOT_HUB, false).missing, false);
});

async function mount(node: unknown) {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(node as never));
  return { host, done: () => act(async () => root.unmount()) };
}

test("the Hub pill says it isn't a hub, or the problem, and the folder is gone only when it is", async () => {
  for (const [h1, words] of [
    [NOT_HUB, NOT_A_HUB],
    [BROKEN, WHY],
    [GONE, MISSING_FOLDER],
  ] as const) {
    const m = await mount(h(HubButton, { hub: h1 }));
    const pill = m.host.querySelector(".pb-hub-pill")!;
    assert.equal(pill.querySelector(".pb-hub-pill-status.is-missing")?.textContent, words);
    assert.equal(pill.querySelector(".pb-hub-pill-name")?.textContent, "tank-lab", "the name has no suffix");
    assert.ok(pill.classList.contains("is-missing"));
    assert.ok((pill.getAttribute("aria-label") ?? "").endsWith(words));
    await m.done();
  }
  // the app's `missing` override on a hub that carries nothing: the folder is gone
  const m = await mount(h(HubButton, { hub: hub(), missing: true }));
  assert.equal(m.host.querySelector(".pb-hub-pill-status.is-missing")?.textContent, MISSING_FOLDER);
  await m.done();
});

test("the Connect to a hub rows say it isn't a hub, or the problem, and can't be picked; a gone folder is as it was", async () => {
  const picked: string[] = [];
  const m = await mount(
    h(ConnectHub, {
      app: "Simplicial",
      hubs: [
        hub({ id: "ok", name: "pump-rig", holds: "3 flows" }),
        { ...GONE, id: "gone", name: "old-rig" },
        { ...NOT_HUB, id: "nh", name: "plain-folder" },
        { ...BROKEN, id: "bad", name: "broken-rig" },
      ],
      onConnect: (id: string) => picked.push(id),
      onNew() {},
      onClose() {},
    }),
  );
  const rows = [...document.querySelectorAll<HTMLButtonElement>(".hub-pick")];
  const row = (name: string) => rows.find((r) => r.querySelector("b")?.textContent === name)!;
  assert.equal(row("pump-rig").querySelector("em")?.textContent, "3 flows");
  assert.equal(row("pump-rig").disabled, false);
  for (const [name, words] of [
    ["old-rig", MISSING_FOLDER],
    ["plain-folder", NOT_A_HUB],
    ["broken-rig", WHY],
  ]) {
    assert.equal(row(name).querySelector("em")?.textContent, words, name);
    assert.ok(row(name).querySelector("em")?.classList.contains("bad"), `${name}: in the danger colour`);
    assert.equal(row(name).disabled, true, `${name}: not offered`);
  }
  await m.done();
});

test("the well says it isn't a hub, or the problem, and its menu greys that hub with the same words", async () => {
  const well = (current: Hub) =>
    h(WorkspaceWell, {
      workspace: { kind: "hub", root: "/hub", hub: current.id, name: current.name },
      recent: [],
      hubs: [
        current,
        hub({ id: "other", name: "other-rig" }),
        { ...NOT_HUB, id: "nh", name: "plain-folder" },
        { ...BROKEN, id: "bad", name: "broken-rig" },
      ],
      onOpenFolder() {},
      onClose() {},
      onSwitchHub() {},
    });
  for (const [current, words] of [
    [{ ...NOT_HUB, id: "nh", name: "plain-folder" }, NOT_A_HUB],
    [{ ...BROKEN, id: "bad", name: "broken-rig" }, WHY],
    [{ ...GONE, id: "gone", name: "old-rig" }, MISSING_FOLDER],
  ] as const) {
    const m = await mount(well(current));
    assert.equal(m.host.querySelector(".ws-well .st")?.textContent, words, current.name);
    assert.ok(m.host.querySelector(".ws-well")!.classList.contains("bad"));
    await m.done();
  }
  const m = await mount(well(hub()));
  const trigger = m.host.querySelector<HTMLButtonElement>(".ws-well")!;
  await act(async () => trigger.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  const item = (name: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"], [role="menuitem"]')].find((i) =>
      i.textContent?.startsWith(name),
    )!;
  assert.ok(!item("other-rig").hasAttribute("disabled") && item("other-rig").getAttribute("aria-disabled") !== "true");
  for (const [name, words] of [
    ["plain-folder", NOT_A_HUB],
    ["broken-rig", WHY],
  ]) {
    const i = item(name);
    assert.ok(i.hasAttribute("disabled") || i.getAttribute("aria-disabled") === "true", `${name}: greyed`);
    assert.ok((i.textContent ?? "").includes(words), `${name}: says ${words}`);
  }
  await m.done();
});
