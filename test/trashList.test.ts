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

test("empty, it says so and no more; read-only (an example) offers no keys", async () => {
  const { root, host } = await open({ list: [] });
  assert.equal(host.querySelector(".files-empty")?.textContent, "The trash is empty.");
  assert.doesNotMatch(host.textContent!, /until|kept|for good/);
  assert.equal(host.querySelector(".trash-foot"), null);
  await act(async () =>
    root.render(h(Trash, { list: LIST, now: NOW, readOnly: true, onRestore() {}, onDelete() {}, onEmpty() {} })),
  );
  assert.equal(host.querySelectorAll(".trash-row button").length, 0);
  await act(async () => root.unmount());
});

test("as a view of Files: a key in its head leads back to the files, and so does Esc from inside it", async () => {
  const said: string[] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const render = (extra: Record<string, unknown>) =>
    act(async () =>
      root.render(h(Trash, { list: LIST, now: NOW, onRestore() {}, onDelete() {}, onEmpty() {}, ...extra })),
    );
  await render({});
  assert.equal(host.querySelector(".trash-head"), null, "a dialog's list has no head and no way back of its own");
  await render({ onBack: () => said.push("back") });
  const key = host.querySelector<HTMLButtonElement>(".trash-head button")!;
  assert.equal(key.textContent?.replace(/\s+/g, " ").trim(), "FilesEsc");
  assert.equal(key.title, "Back to the files");
  await act(async () => {
    key.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    host
      .querySelector(".trash-row button")!
      .dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  assert.deepEqual(said, ["back", "back"]);
  await act(async () => root.unmount());
});

// paperboat#788: a row that leaves takes the focus with it, and Esc is heard only from inside the trash
test("a key that goes with its row hands the focus on, so Esc still leads back", async () => {
  let back = 0;
  let list = LIST;
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const render = () =>
    act(async () =>
      root.render(
        h(Trash, {
          list,
          now: NOW,
          onBack: () => back++,
          onRestore() {},
          onDelete() {},
          onEmpty() {},
        }),
      ),
    );
  const press = (el: HTMLElement) =>
    act(async () => {
      el.focus();
      el.click();
    });
  const gone = async (...ids: string[]) => {
    list = list.filter((t) => !ids.includes(t.id)); // as the app's answer brings it
    await render();
  };
  const at = () => document.activeElement as HTMLElement;
  const nameAt = () => at().closest(".trash-row")?.querySelector("b")?.textContent ?? at().textContent;
  const esc = async () => {
    const before = back;
    await act(async () => {
      at().dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    return back - before;
  };
  const key = (row: number, label: string) =>
    [...host.querySelectorAll(".trash-row")[row].querySelectorAll("button")].find(
      (b) => (b.getAttribute("aria-label") ?? b.textContent) === label,
    )!;
  await render();

  await press(key(1, "Restore"));
  await gone("2");
  assert.equal(nameAt(), "draft.md", "the row that came to its place");
  assert.equal(await esc(), 1);

  await press(key(1, "Delete forever"));
  await press(document.querySelector<HTMLButtonElement>(".dialog-actions .danger")!);
  await gone("3");
  assert.equal(nameAt(), "data.csv", "the last row: the one above");
  assert.equal(await esc(), 1);

  await press(host.querySelector<HTMLButtonElement>(".trash-foot button")!);
  await press(document.querySelector<HTMLButtonElement>(".dialog-actions .danger")!);
  await gone("1");
  assert.equal(at().title, "Back to the files", "nothing left: the Files key");
  assert.equal(await esc(), 1);

  // gone elsewhere while the focus was somewhere else: the trash leaves it there
  list = LIST;
  await render();
  await act(async () => key(0, "Restore").focus());
  const away = document.body.appendChild(document.createElement("button"));
  await act(async () => away.focus());
  await gone("1");
  assert.equal(at(), away);
  away.remove();
  await act(async () => root.unmount());
});
