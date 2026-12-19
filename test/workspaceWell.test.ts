// WorkspaceWell's guest hub control uses one button for the Malachite mark, hub name and Files action.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/workspace-well-test.mjs");
await build({
  stdin: {
    contents: 'export { WorkspaceWell } from "./src/workspace/Workspace.tsx";',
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
const { WorkspaceWell } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("guest hub well combines the mark and name into the Files button; a local hub keeps its switch menu", async () => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  let files = 0;
  const base = {
    recent: [],
    onOpenFolder() {},
    onClose() {},
    onFiles() {
      files++;
    },
    workspace: { kind: "hub" as const, root: "/hub", hub: "h", name: "Shared hub" },
  };
  await act(async () => root.render(h(WorkspaceWell, { ...base, onHubFiles: base.onFiles })));
  const guestControl = host.querySelector<HTMLButtonElement>(".ws-well")!;
  assert.equal(guestControl.textContent?.replace(/\s/g, ""), "Sharedhub");
  assert.ok(guestControl.querySelector(".hub-mark"), "the kit Malachite mark is in the button");
  assert.equal(host.querySelector(".ws-files"), null, "there is no separate Files button");
  assert.equal(guestControl.hasAttribute("aria-haspopup"), false, "it does not open the host workspace menu");
  await act(async () => guestControl.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.equal(files, 1, "clicking the icon or name opens the current hub's files");
  assert.equal(host.querySelector("[role=menu]"), null);
  await act(async () =>
    root.render(
      h(WorkspaceWell, {
        ...base,
        workspace: { kind: "hub", root: "/hub", hub: "h1", name: "Local hub" },
        hubs: [
          { id: "h1", name: "Local hub", place: "local", path: "/hub" },
          { id: "h2", name: "Another hub", place: "local", path: "/another" },
        ],
      }),
    ),
  );
  const localControl = host.querySelector<HTMLButtonElement>(".ws-well")!;
  await act(async () => localControl.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.ok(host.querySelector('[role="menu"]'), "a normal local hub still opens its switch menu");
  assert.match(host.querySelector('[role="menu"]')?.textContent ?? "", /Another hub/);
  await act(async () => root.unmount());
});
