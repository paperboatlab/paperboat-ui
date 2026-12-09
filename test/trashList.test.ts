// The Trash list (paperboat-ui#205), the same in every app: newest first, where each was, when and who; Restore
// right away; Delete forever and Empty trash ask first. From Malachite's TrashList. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/trash-list-test.mjs");
await build({
  stdin: {
    contents: 'export { Trash } from "./src/files/index.ts"; export { ago } from "./src/feedback/toastModel.ts";',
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
const { Trash, ago } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const NOW = Date.parse("2026-12-06T12:00:00Z");
const LIST = [
  { id: "1", path: "data/data.csv", kind: "file", time: "2026-12-06T12:00:00Z", actor: "Julix" },
  { id: "2", path: "src/old-fit.jl", kind: "file", time: "2026-12-06T10:00:00Z", actor: "Julix" },
  { id: "3", path: "draft.md", kind: "file", time: "2026-12-03T09:00:00Z", actor: "Malachite" },
];

async function open(props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const said: string[] = [];
  await act(async () =>
    root.render(
      h(Trash, {
        list: LIST,
        now: NOW,
        onRestore: (t: { path: string }) => said.push(`restore ${t.path}`),
        onDelete: (t: { path: string }) => said.push(`delete ${t.path}`),
        onEmpty: () => said.push("empty"),
        ...props,
      }),
    ),
  );
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  const dialogKeys = () => [...document.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  return { root, host, said, click, dialogKeys };
}

test("each row: the name, where it was, when and who; the head says where and how long it keeps", async () => {
  const { root, host } = await open({ where: "~/fitting", keep: "kept 30 days" });
  assert.equal(host.querySelector(".trash-head")?.textContent, "Trash~/fitting · kept 30 days");
  assert.deepEqual(
    [...host.querySelectorAll(".trash-row b")].map((b) => b.textContent),
    ["data.csv", "old-fit.jl", "draft.md"],
  );
  assert.deepEqual(
    [...host.querySelectorAll(".trash-row small")].map((b) => b.textContent),
    [
      "data/ · now · Julix",
      "src/ · 2 h ago · Julix",
      `the root · ${ago(Date.parse("2026-12-03T09:00:00Z"), NOW)} · Malachite`,
    ],
  );
  assert.equal(host.querySelector(".trash-foot span")?.textContent, "3 in the trash");
  assert.equal(host.querySelector(".trash-row")?.getAttribute("title"), "data/data.csv");
  await act(async () => root.unmount());
});

test("Restore at once; Delete forever and Empty trash ask first, red, and Cancel takes nothing", async () => {
  const { root, host, said, click, dialogKeys } = await open({});
  const row = host.querySelectorAll(".trash-row")[1];
  await click([...row.querySelectorAll("button")].find((b) => b.textContent === "Restore")!);
  assert.deepEqual(said, ["restore src/old-fit.jl"]);
  await click(row.querySelector('button[aria-label="Delete forever"]')!);
  assert.equal(document.querySelector(".dialog h2")?.textContent, "Delete old-fit.jl forever?");
  assert.match(
    document.querySelector(".dialog")!.textContent!,
    /src\/old-fit\.jl leaves for good; it can't be restored/,
  );
  assert.match(dialogKeys()[0].className, /danger/);
  await click(dialogKeys()[1]); // Cancel
  assert.deepEqual(said, ["restore src/old-fit.jl"]);
  await click(host.querySelector(".trash-foot button")!);
  assert.equal(document.querySelector(".dialog h2")?.textContent, "Empty the trash?");
  assert.match(document.querySelector(".dialog")!.textContent!, /3 items leave for good; they can't be restored/);
  await click(dialogKeys()[0]);
  assert.deepEqual(said, ["restore src/old-fit.jl", "empty"]);
  await act(async () => root.unmount());
});

test("empty, it says what the trash is for; read-only (an example) offers no keys", async () => {
  const { root, host } = await open({ list: [] });
  assert.match(
    host.textContent!,
    /The trash is empty\. A file or folder moved to the trash waits here until you delete it for good\./,
  );
  assert.equal(host.querySelector(".trash-foot"), null);
  await act(async () =>
    root.render(h(Trash, { list: LIST, now: NOW, readOnly: true, onRestore() {}, onDelete() {}, onEmpty() {} })),
  );
  assert.equal(host.querySelectorAll(".trash-row button").length, 0);
  await act(async () => root.unmount());
});
