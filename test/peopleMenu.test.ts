// The shared hub people presentation accepts normalized rows from local presence adapters.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/people-menu-test.mjs");
await build({
  stdin: {
    contents: 'export { PeopleMenu } from "./src/people/PeopleMenu.tsx";',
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
const { PeopleMenu } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("PeopleMenu groups by stable identity, keeps local paths and disconnected times accessible", async () => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  const opened: string[] = [];
  const disc = (id: string, name: string, state: "here" | "away" | "lost" = "here", label = name) => ({
    id,
    name,
    color: 1,
    state,
    label,
  });
  const rows = [
    { key: "a:one", personId: "a", disc: disc("a", "Alex"), place: "one.jl", path: "one.jl" },
    { key: "a:two", personId: "a", disc: disc("a", "Alex", "away"), place: "two.jl", path: "two.jl" },
    {
      key: "b:lost",
      personId: "b",
      disc: disc("b", "Alex", "lost", "Alex · Disconnected since 09:14 · three.jl"),
      place: "Disconnected since 09:14 · three.jl",
    },
    { key: "c:four", personId: "c", disc: disc("c", "Casey"), place: "four.jl", path: "four.jl" },
    { key: "d:five", personId: "d", disc: disc("d", "Dana"), place: "five.jl", path: "five.jl" },
    { key: "e:six", personId: "e", disc: disc("e", "Em"), place: "six.jl", path: "six.jl" },
  ];
  await act(async () => root.render(h(PeopleMenu, { rows, open: (path: string) => opened.push(path) })));
  const trigger = host.querySelector<HTMLButtonElement>('button[aria-label="People"]')!;
  assert.ok(trigger);
  assert.equal(trigger.textContent, "AACD+1", "duplicate windows collapse by person ID while namesakes stay separate");
  assert.equal(host.querySelectorAll(".pb-person").length, 4);
  await act(async () => trigger.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.equal(document.body.querySelectorAll('[role="menuitem"]').length, rows.length);
  assert.ok(document.body.textContent?.includes("Disconnected since 09:14 · three.jl"));
  const lostDisc = document.body.querySelector<HTMLElement>(".menu-item .pb-person[aria-label*='09:14']");
  assert.ok(lostDisc, "the disconnected time is in the accessible disc label");
  const inaccessible = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes("Disconnected since"),
  )!;
  assert.equal(inaccessible.getAttribute("aria-disabled"), "true");
  const casey = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((item) =>
    item.textContent?.includes("four.jl"),
  )!;
  await act(async () => {
    casey.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  assert.deepEqual(opened, ["four.jl"]);
  await act(async () => root.unmount());
});
