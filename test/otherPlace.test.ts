// The dialog of a window whose folder or hub is no longer the open one while something isn't saved (paperboat-ui#667),
// once for every app: its title, its sentence, its keys, the focus on its words, and Copy once going back has failed.
// Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><textarea></textarea><div id=r></div>", { pretendToBeVisual: true });
const copied: string[] = [];
Object.assign(dom.window.navigator, { clipboard: { writeText: async (t: string) => void copied.push(t) } });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Element: dom.window.Element,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  cancelAnimationFrame: (n: number) => clearTimeout(n),
});
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/other-place-test.mjs");
await build({
  stdin: {
    contents: 'export { OtherPlace } from "./src/workspace/index.ts";',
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
const { OtherPlace } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function dialog(props: Record<string, unknown> = {}) {
  document.querySelector("textarea")!.focus(); // it opens as someone types
  const root = createRoot(document.getElementById("r")!);
  const said: string[] = [];
  await act(async () =>
    root.render(
      h(OtherPlace, {
        app: "Julix",
        own: { kind: "hub", name: "Furuta Lab" },
        open: { kind: "folder", name: "rig" },
        files: ["scripts/fit.jl"],
        onBack: async () => void said.push("back"),
        onDiscard: () => said.push("discard"),
        text: () => "x = 1",
        ...props,
      }),
    ),
  );
  const box = document.querySelector<HTMLElement>('[role="dialog"]')!;
  const title = () => box.querySelector(".dialog-head h2")?.textContent;
  const lines = () => [...box.querySelectorAll("p")].map((p) => p.textContent);
  const keys = () => [...box.querySelectorAll<HTMLButtonElement>("button")];
  const press = (name: string) =>
    act(async () =>
      keys()
        .find((k) => k.textContent === name)!
        .click(),
    );
  const close = () => act(async () => root.unmount());
  return { said, box, title, lines, keys, press, close };
}

test("one file: its name in the title, the folder or hub to go back to, and no way past the two keys", async () => {
  const d = await dialog({ help: "demo.dialog.other-place" });
  assert.equal(d.title(), "Your changes to fit.jl aren't saved");
  assert.deepEqual(d.lines(), [
    "Another Julix window opened the folder rig, and all Julix windows share one folder. To save your changes, go back to Furuta Lab.",
  ]);
  assert.deepEqual(
    d.keys().map((k) => k.textContent),
    ["Discard changes", "Go back to Furuta Lab"],
    "no × and no Copy before going back has failed",
  );
  assert.equal(document.activeElement, d.box.querySelector("p"), "Enter or Space from someone typing presses nothing");
  assert.equal(d.box.closest("[data-help]")?.getAttribute("data-help"), "demo.dialog.other-place");
  await act(async () => {
    d.box.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.ok(document.querySelector('[role="dialog"]'), "Esc leaves it open");
  await d.press("Go back to Furuta Lab");
  await d.press("Discard changes");
  assert.deepEqual(d.said, ["back", "discard"]);
  await d.close();
});

test("several files are counted in the title and named in the sentence", async () => {
  const d = await dialog({ files: ["scripts/fit.jl", "plot.jl", "a Board"] });
  assert.equal(d.title(), "Your changes to 3 files aren't saved");
  assert.match(
    d.lines()[0]!,
    /To save your changes to scripts\/fit\.jl, plot\.jl and a Board, go back to Furuta Lab\.$/,
  );
  await d.close();
});

test("with nothing open, it says its own was closed and offers to open it", async () => {
  for (const open of [null, { kind: null }]) {
    const d = await dialog({ open });
    assert.deepEqual(d.lines(), [
      "Another Julix window closed the hub Furuta Lab. To save your changes, open it again.",
    ]);
    assert.equal(d.keys().at(-1)!.textContent, "Open Furuta Lab");
    await d.close();
  }
});

test("why going back failed is said, and the changed text can then be copied", async () => {
  let fails = true;
  const d = await dialog({
    onBack: async () => {
      if (fails) throw new Error("No folder rig.");
    },
  });
  await d.press("Go back to Furuta Lab");
  assert.equal(d.box.querySelector('[role="alert"]')?.textContent, "No folder rig.");
  assert.deepEqual(
    d.keys().map((k) => k.textContent),
    ["Copy", "Discard changes", "Go back to Furuta Lab"],
    "the key that keeps the changes stands last, as in every dialog",
  );
  await d.press("Copy");
  assert.deepEqual(copied, ["x = 1"]);
  assert.ok(d.keys().some((k) => k.textContent === "Copied"));
  fails = false;
  await d.press("Go back to Furuta Lab");
  assert.equal(d.box.querySelector('[role="alert"]'), null, "nothing left to say");
  await d.close();
});

test("with no text of the changes there is no Copy", async () => {
  const d = await dialog({
    text: () => null,
    onBack: async () => {
      throw new Error("No folder rig.");
    },
  });
  await d.press("Go back to Furuta Lab");
  assert.deepEqual(
    d.keys().map((k) => k.textContent),
    ["Discard changes", "Go back to Furuta Lab"],
  );
  await d.close();
});
