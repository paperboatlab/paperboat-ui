// AskDialog (paperboat-ui#103): the one small dialog that asks for a word or a yes, written once for every app.
// A field (New folder, Rename): what it asks for named in the well, the value selected, OK only with something in it,
// Enter answers, and the answer trimmed. A confirm (Move to trash?): the question in words, the key red when it can't
// be taken back. A pick beside the field (New file's type). Cancel is the safe choice, at the left.
// Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/ask-dialog-test.mjs");
await build({
  stdin: {
    contents: 'export { AskDialog } from "./src/index.ts";',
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
const { AskDialog } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function open(ask: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const said: string[] = [];
  const run = (v: string, choice?: string) => {
    said.push(choice === undefined ? `run ${v}` : `run ${v} ${choice}`);
  };
  await act(async () => root.render(h(AskDialog, { ask: { run, ...ask }, onClose: () => said.push("close") })));
  const keys = () => [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  const input = () => host.querySelector<HTMLInputElement>(".well.ask input");
  const type = (v: string) =>
    act(async () => {
      const el = input()!;
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, v);
      el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  return { root, host, keys, input, type, click, said };
}

test("a field: named in its well, the value there and selected, focused; Cancel, with Esc, then OK", async () => {
  const { root, host, keys, input } = await open({
    title: "Rename",
    label: "Path in the folder",
    value: "src/fit.jl",
    ok: "Rename",
  });
  assert.equal(host.querySelector(".dialog h2")?.textContent, "Rename");
  const el = input()!;
  assert.equal(el.value, "src/fit.jl");
  assert.equal(el.getAttribute("aria-label"), "Path in the folder");
  assert.equal(host.querySelector(".well.ask em")?.textContent, "Path in the folder");
  assert.equal(document.activeElement, el);
  assert.deepEqual([el.selectionStart, el.selectionEnd], [0, "src/fit.jl".length], "selected: typing replaces it");
  assert.deepEqual(
    keys().map((k) => k.firstChild?.textContent),
    ["Cancel", "Rename"],
  );
  assert.equal(keys()[0].querySelector("kbd")?.textContent, "Esc", "Cancel shows the key that takes it");
  assert.equal(keys()[1].querySelector("kbd"), null);
  assert.match(keys()[1].className, /\bprimary\b/);
  await act(async () => root.unmount());
});

test("OK only with something in the field; Enter answers, trimmed, after the dialog has closed", async () => {
  const { root, keys, input, type, said } = await open({ title: "New folder", label: "Name", ok: "Create" });
  assert.equal(keys()[1].disabled, true, "nothing typed");
  await act(async () => {
    input()!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  assert.deepEqual(said, [], "Enter on an empty field does nothing");
  await type("  data  ");
  assert.equal(keys()[1].disabled, false);
  await act(async () => {
    input()!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  assert.deepEqual(said, ["close", "run data"], "closed first: an answer that asks again isn't closed by it");
  await act(async () => root.unmount());
});

test("a confirm: the question in words, a danger key; Cancel and Esc are the safe choice", async () => {
  const { root, host, keys, click, said } = await open({
    title: "Move fit.jl to the trash?",
    note: "It goes to the trash, so it can come back.",
    ok: "Move to trash",
    danger: true,
  });
  assert.equal(host.querySelector(".dialog-body > p")?.textContent, "It goes to the trash, so it can come back.");
  assert.equal(host.querySelector(".well.ask"), null, "no field");
  assert.match(keys()[1].className, /\bdanger\b/);
  assert.equal(keys()[1].disabled, false);
  await click(keys()[0]);
  assert.deepEqual(said, ["close"], "Cancel: closed, nothing run");
  await act(async () => {
    document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.deepEqual(said, ["close", "close"], "Esc");
  await click(keys()[1]);
  assert.deepEqual(said, ["close", "close", "close", "run "]);
  await act(async () => root.unmount());
});

test("a window never opens on a red key: a danger confirm starts on Cancel, so Enter deletes nothing (#396)", async () => {
  const sees = (el: Element | null, keys: HTMLButtonElement[], i: number) => el === keys[i];
  const danger = await open({ title: "Delete the figure?", ok: "Delete", danger: true });
  assert.deepEqual(
    danger.keys().map((k) => k.firstChild?.textContent),
    ["Cancel", "Delete"],
    "Cancel first, the answer's key last",
  );
  assert.ok(sees(document.activeElement, danger.keys(), 0), `on Cancel, not ${document.activeElement?.outerHTML}`);
  // Enter on a focused button presses it: it keeps the figure
  await danger.click(document.activeElement!);
  assert.deepEqual(danger.said, ["close"], "nothing was run");
  await act(async () => danger.root.unmount());
  // `safe` does the same for a confirm that isn't red
  const safe = await open({ title: "Overwrite the file?", ok: "Overwrite", safe: true });
  assert.ok(sees(document.activeElement, safe.keys(), 0), "the focus starts on Cancel");
  await act(async () => safe.root.unmount());
  // an ordinary confirm opens on its answer, never on the head's ×
  const plain = await open({ title: "Rename?", ok: "Rename" });
  assert.ok(sees(document.activeElement, plain.keys(), 1), `its answer, not ${document.activeElement?.outerHTML}`);
  await act(async () => plain.root.unmount());
  const field = await open({ title: "Rename", label: "Name", ok: "Rename", danger: true });
  assert.ok(document.activeElement === field.input(), "a field keeps the focus");
  await act(async () => field.root.unmount());
});

test("a pick beside the field: its first choice, or the one given, goes with the answer", async () => {
  const options = [
    { value: "md", label: "Note (.md)" },
    { value: "csv", label: "Table (.csv)" },
  ];
  const { root, host, keys, type, click, said } = await open({
    title: "New file",
    label: "Name",
    ok: "Create",
    choices: { label: "Type", options },
  });
  assert.equal(host.querySelector(".ask-choice .select-value")?.textContent, "Note (.md)");
  await type("plan");
  await click(keys()[1]);
  assert.deepEqual(said, ["close", "run plan md"]);
  await act(async () => root.unmount());
  const again = await open({
    title: "New file",
    label: "Name",
    ok: "Create",
    choices: { label: "Type", options, value: "csv" },
  });
  assert.equal(again.host.querySelector(".ask-choice .select-value")?.textContent, "Table (.csv)");
  await act(async () => again.root.unmount());
});

test("an answer that asks again: the next ask has its own value, selected and focused", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let ask: Record<string, unknown> | null = null;
  const draw = () =>
    root.render(
      ask
        ? h(AskDialog, {
            ask,
            onClose: () => {
              ask = null;
              draw();
            },
          })
        : null,
    );
  const second = { title: "Rename", label: "Path", value: "second-default", ok: "Rename", run: () => {} };
  ask = {
    title: "New folder",
    label: "Name",
    ok: "Create",
    run: () => {
      ask = second;
      draw();
    },
  };
  await act(async () => draw());
  const input = () => host.querySelector<HTMLInputElement>(".well.ask input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input(), "first");
    input().dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await act(async () => {
    input().dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  assert.equal(host.querySelector(".dialog h2")?.textContent, "Rename");
  assert.equal(input().value, "second-default", "not the first ask's typed value");
  assert.equal(document.activeElement, input());
  assert.deepEqual([input().selectionStart, input().selectionEnd], [0, "second-default".length]);
  await act(async () => root.unmount());
});

test("a live note: a function of the value typed (and the pick), under the field, said again as it changes", async () => {
  const options = [
    { value: ".md", label: "Note" },
    { value: ".csv", label: "Table" },
  ];
  const note = (v: string, choice?: string) =>
    `In runs/ as ${v.trim().toLowerCase().replace(/\s+/g, "-") || "…"}${choice ?? ""}.`;
  const { root, host, type } = await open({
    title: "New note from Run log",
    label: "Name",
    ok: "Make the note",
    note,
    choices: { label: "Type", options },
  });
  const said = () => host.querySelector(".ask-live")?.textContent;
  assert.equal(said(), "In runs/ as ….md.");
  assert.ok(
    host.querySelector(".well.ask")!.compareDocumentPosition(host.querySelector(".ask-live")!) &
      dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    "under the field",
  );
  assert.equal(host.querySelector(".dialog-body > p:not(.ask-live)"), null, "no note above it");
  await type("Pump 3 at 40");
  assert.equal(said(), "In runs/ as pump-3-at-40.md.");
  assert.equal(host.querySelector(".ask-live")?.getAttribute("aria-live"), "polite", "read out as it changes");
  await act(async () => root.unmount());
});
