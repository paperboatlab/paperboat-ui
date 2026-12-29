// The dialog of a file with unsaved changes that also changed on disk (paperboat-ui#666), once for every app: its
// title, its keys and their order, the focus on the one that loses nothing, and why Keep mine wrote nothing. The
// sentence is the app's own. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><textarea></textarea><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  cancelAnimationFrame: (n: number) => clearTimeout(n),
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/changed-on-disk-test.mjs");
await build({
  stdin: {
    contents: 'export { ChangedOnDisk } from "./src/workspace/index.ts";',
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
const { ChangedOnDisk } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function dialog(props: Record<string, unknown> = {}) {
  document.querySelector("textarea")!.focus(); // it opens as someone types
  const root = createRoot(document.getElementById("r")!);
  const said: string[] = [];
  await act(async () =>
    root.render(
      h(
        ChangedOnDisk,
        {
          name: "fit.jl",
          onLoad: () => said.push("load"),
          onKeep: () => said.push("keep"),
          onNotNow: () => said.push("not now"),
          ...props,
        },
        "Load from disk drops yours.",
      ),
    ),
  );
  const box = document.querySelector<HTMLElement>('[role="dialog"]')!;
  return { root, said, box, keys: [...box.querySelectorAll<HTMLElement>("button")] };
}

test("it names the file, says the app's sentence, and has Load from disk, Keep mine and Not now", async () => {
  const { root, said, box, keys } = await dialog({ help: "demo.dialog.changed-on-disk" });
  assert.equal(box.getAttribute("aria-label"), "fit.jl changed on disk");
  assert.equal(box.querySelector(".dialog-head h2")?.textContent, "fit.jl changed on disk");
  assert.deepEqual(
    [...box.querySelectorAll("p")].map((p) => p.textContent),
    ["Load from disk drops yours."],
  );
  assert.deepEqual(
    keys.map((k) => k.textContent),
    ["Load from disk", "Keep mine", "Not nowEsc"],
    "no ×: it must be answered",
  );
  assert.equal(box.closest("[data-help]")?.getAttribute("data-help"), "demo.dialog.changed-on-disk");
  for (const k of keys) await act(async () => k.click());
  assert.deepEqual(said, ["load", "keep", "not now"]);
  await act(async () => root.unmount());
});

test("someone who types on loses nothing: the focus is on Not now, and Esc is Not now too", async () => {
  const { root, said, keys } = await dialog();
  assert.equal(document.activeElement, keys[2]);
  await act(async () => {
    document.activeElement!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });
  assert.deepEqual(said, ["not now"]);
  await act(async () => root.unmount());
});

test("when Keep mine wrote nothing it says why, at once also for a screen reader", async () => {
  const { root, box } = await dialog({ refused: "the disk is full" });
  assert.equal(
    box.querySelector('[role="alert"]')?.textContent,
    "Yours isn't saved: the disk is full. What you typed is still here.",
  );
  await act(async () => root.unmount());
});

test("of a drawing it says that what was drawn is still here", async () => {
  const { root, box } = await dialog({ refused: "the disk is full", drawn: true });
  assert.equal(
    box.querySelector('[role="alert"]')?.textContent,
    "Yours isn't saved: the disk is full. What you drew is still here.",
  );
  await act(async () => root.unmount());
});
