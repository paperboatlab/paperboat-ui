// useUnsavedFiles (paperboat#698): what it says to a Paperboat window as the files change, and when leaving the page
// asks. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=root></div>");
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });

const out = path.join(import.meta.dirname, "../node_modules/.cache/unsaved-files-test.mjs");
await build({
  stdin: {
    contents: 'export { useUnsavedFiles } from "./src/workspace/useUnsavedFiles.ts";',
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
const { useUnsavedFiles } = await import(pathToFileURL(out).href);
const { act, createElement: h, StrictMode } = await import("react");
const { createRoot } = await import("react-dom/client");

/** Does leaving the page ask now? */
function asks() {
  const e = new dom.window.Event("beforeunload", { cancelable: true });
  dom.window.dispatchEvent(e);
  return e.defaultPrevented;
}

function Page({ files, save, running }: { files: string[]; save: () => Promise<unknown>; running?: boolean }) {
  useUnsavedFiles(files, save, running);
  return null;
}

test("in a Paperboat window the files are named as they change, and Save saves with the page's latest", async () => {
  const said: string[][] = [];
  let save: (() => Promise<unknown>) | undefined;
  Object.assign(dom.window, {
    paperboatWindow: {
      unsaved(files: string[], fn?: () => Promise<unknown>) {
        said.push(files);
        save = fn ?? save;
      },
    },
  });
  const saved: string[] = [];
  const root = createRoot(document.getElementById("root")!);
  const show = (files: string[], version: string) =>
    act(() => root.render(h(Page, { files, save: async () => void saved.push(version) })));

  await show(["a.md", "b.md"], "first");
  assert.deepEqual(said, [["a.md", "b.md"]]);
  assert.equal(asks(), true);
  said.length = 0;
  // one is written: the rest are said, with no word of none between (the window would close on it)
  await show(["b.md"], "second");
  assert.deepEqual(said, [["b.md"]]);
  assert.equal(asks(), true);
  await save!();
  assert.deepEqual(saved, ["second"]);
  said.length = 0;
  await show([], "third");
  assert.deepEqual(said, [[]]);
  assert.equal(asks(), false);

  await show(["c.md"], "fourth");
  said.length = 0;
  await act(() => root.unmount());
  assert.deepEqual(said, [[]]);
  assert.equal(asks(), false);
});

test("in strict mode the files stay said", async () => {
  const said: string[][] = [];
  Object.assign(dom.window, { paperboatWindow: { unsaved: (files: string[]) => void said.push(files) } });
  const root = createRoot(document.getElementById("root")!);
  await act(() => root.render(h(StrictMode, null, h(Page, { files: ["a.md"], save: async () => {} }))));
  assert.deepEqual(said.at(-1), ["a.md"]);
  assert.equal(asks(), true);
  await act(() => root.unmount());
});

test("in a browser tab, or an older Launcher, leaving still asks", async () => {
  for (const paperboatWindow of [undefined, {}]) {
    Object.assign(dom.window, { paperboatWindow });
    const root = createRoot(document.getElementById("root")!);
    await act(() => root.render(h(Page, { files: ["a.md"], save: async () => {} })));
    assert.equal(asks(), true);
    await act(() => root.unmount());
    assert.equal(asks(), false);
  }
});

test("when running, closing only reports and asks on the last window", async () => {
  const reported: Array<[string[], boolean]> = [];
  Object.assign(dom.window, {
    paperboatWindow: {
      unsaved: (files: string[], _save?: () => Promise<unknown>, running?: boolean) =>
        void reported.push([files, !!running]),
    },
  });
  const was = (globalThis as { paperboatWindows?: number }).paperboatWindows;
  const root = createRoot(document.getElementById("root")!);
  try {
    (globalThis as { paperboatWindows?: number }).paperboatWindows = 2;
    await act(() => root.render(h(Page, { files: [], save: async () => {}, running: true })));
    assert.deepEqual(reported.at(-1), [[], false]);
    assert.equal(asks(), false);

    (globalThis as { paperboatWindows?: number }).paperboatWindows = 1;
    await act(() => root.render(h(Page, { files: ["a.md"], save: async () => {}, running: true })));
    assert.deepEqual(reported.at(-1), [["a.md"], true]);
    assert.equal(asks(), true);

    await act(() => root.render(h(Page, { files: [], save: async () => {}, running: true })));
    assert.deepEqual(reported.at(-1), [[], true]);
    assert.equal(asks(), true);

    await act(() => root.unmount());
    assert.deepEqual(reported.at(-1), [[], false]);
    assert.equal(asks(), false);
  } finally {
    (globalThis as { paperboatWindows?: number }).paperboatWindows = was;
  }
});
