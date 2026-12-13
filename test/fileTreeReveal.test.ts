// Reveal in Files (a tab's menu, a link): the tree opens the folders down to the file, even those the user shut or a
// `closed` tree starts shut, chooses its row, scrolls it into view and gives it the focus. A path the tree doesn't list
// yet waits for it. Driven in jsdom.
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
const scrolled: string[] = [];
dom.window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
  scrolled.push(this.dataset.path ?? "");
};
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-reveal-test.mjs");
await build({
  stdin: {
    contents: 'export { FileTree } from "./src/files/index.ts";',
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
const { FileTree } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const entries = [
  { path: "docs", name: "docs", depth: 0, kind: "folder" },
  { path: "docs/site", name: "site", depth: 1, kind: "folder" },
  { path: "docs/site/index.html", name: "index.html", depth: 2, kind: "file" },
  { path: "main.jl", name: "main.jl", depth: 0, kind: "file" },
];
const rows = () => [...document.querySelectorAll<HTMLElement>("#r .file-row")].map((r) => r.dataset.path);
const chosen = () => [...document.querySelectorAll<HTMLElement>("#r .file-row.on")].map((r) => r.dataset.path);

test("Reveal opens a closed tree's folders down to the file, chooses it, scrolls to it and focuses it", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const picks: string[][] = [];
  const draw = (reveal?: { path: string }) =>
    act(async () =>
      root.render(
        h(FileTree, {
          entries,
          active: "main.jl",
          closed: true,
          compact: false, // docs/site stays two rows
          reveal,
          actions: {},
          onSelect: (c: { path: string }[]) => picks.push(c.map((e) => e.path)),
        }),
      ),
    );
  await draw();
  assert.deepEqual(rows(), ["docs", "main.jl"], "a closed tree shows only the top");
  scrolled.length = 0;
  await draw({ path: "docs/site/index.html" });
  assert.deepEqual(rows(), ["docs", "docs/site", "docs/site/index.html", "main.jl"]);
  assert.deepEqual(chosen(), ["docs/site/index.html", "main.jl"], "the revealed row is chosen (the shown file stays)");
  assert.deepEqual(picks.at(-1), ["docs/site/index.html"]);
  assert.deepEqual(scrolled, ["docs/site/index.html"]);
  assert.equal((document.activeElement as HTMLElement).dataset.path, "docs/site/index.html");
  await act(async () => root.unmount());
});

test("Reveal opens a folder the user shut, again for the same path, and waits for a path not listed yet", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const draw = (list: typeof entries, reveal?: { path: string }) =>
    act(async () => root.render(h(FileTree, { entries: list, reveal, closed: false, compact: false, actions: {} })));
  await draw(entries);
  assert.equal(rows().length, 4, "an open tree shows everything");
  const docs = document.querySelector<HTMLElement>('#r .file-row[data-path="docs"]')!;
  await act(async () => docs.click()); // shut it
  assert.deepEqual(rows(), ["docs", "main.jl"]);
  scrolled.length = 0;
  const once = { path: "docs/site/index.html" };
  await draw(entries, once);
  assert.deepEqual(rows(), ["docs", "docs/site", "docs/site/index.html", "main.jl"]);
  await act(async () => document.querySelector<HTMLElement>('#r .file-row[data-path="docs"]')!.click()); // shut again
  await draw(entries, once); // the same request isn't done twice
  assert.deepEqual(rows(), ["docs", "main.jl"]);
  await draw(entries, { path: "docs/site/index.html" }); // a new one is
  assert.deepEqual(rows(), ["docs", "docs/site", "docs/site/index.html", "main.jl"]);
  assert.deepEqual(scrolled, ["docs/site/index.html", "docs/site/index.html"]);
  // a file the tree doesn't list yet (just made, a hub still loading): revealed once it is
  scrolled.length = 0;
  const late = { path: "notes/new.md" };
  await draw(entries, late);
  assert.deepEqual(scrolled, []);
  const more = [
    ...entries,
    { path: "notes", name: "notes", depth: 0, kind: "folder" },
    { path: "notes/new.md", name: "new.md", depth: 1, kind: "file" },
  ];
  await draw(more, late);
  assert.deepEqual(scrolled, ["notes/new.md"]);
  assert.equal((document.activeElement as HTMLElement).dataset.path, "notes/new.md");
  await act(async () => root.unmount());
});
