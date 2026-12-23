// Undo history (paperboat-ui#205): a file keeps its history while other files show. DocStates holds what an editor
// leaves behind, by path, within its limits; the kit's Editor keeps and restores through it (driven in jsdom).
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { DocStates } from "../../src/editor/history.ts";

test("kept by path, the last used first; a closed file's entry stays within the limits", () => {
  const s = new DocStates({ files: 3 });
  for (const p of ["a", "b", "c"]) s.keep(p, `text of ${p}`, { p });
  assert.deepEqual(s.take("a", "text of a")?.data, { p: "a" }); // used: a is the newest now
  s.keep("d", "text of d", { p: "d" });
  assert.equal(s.has("b"), false, "b was used longest ago, so it goes first");
  assert.deepEqual(s.paths(), ["d", "a", "c"]);
});

test("the shown, a pinned or an unsaved file is never dropped for room", () => {
  const s = new DocStates({ files: 2 });
  s.hold = (p) => p === "a";
  s.keep("a", "1", 1);
  s.keep("b", "2", 2);
  s.keep("c", "3", 3);
  assert.equal(s.has("a"), true);
  assert.equal(s.has("b"), false);
});

test("about 8 MB of text in all, and a file over 2 MB keeps nothing", () => {
  const s = new DocStates({ bytes: 100, fileMax: 60 });
  s.keep("big", "x".repeat(61), 0);
  assert.equal(s.has("big"), false, "over the per-file size");
  s.keep("a", "x".repeat(50), 0);
  s.keep("b", "x".repeat(50), 0);
  assert.deepEqual(s.paths(), ["b", "a"]);
  s.keep("c", "x".repeat(10), 0);
  assert.deepEqual(s.paths(), ["c", "b"], "the oldest leaves to keep the total under the limit");
  assert.equal(s.bytes(), 60);
  const d = new DocStates();
  assert.deepEqual([d.limits.files, d.limits.bytes, d.limits.fileMax], [20, 8 * 1024 * 1024, 2 * 1024 * 1024]);
});

test("a note's two views are two entries of one file: a rename moves both, a trash drops both", () => {
  const s = new DocStates({ files: 1 });
  s.keep("n.md#blocks", "t", "pm");
  s.keep("n.md#source", "t", "cm");
  assert.equal(s.paths().length, 2, "one file, so the limit of 1 keeps both");
  s.rename("n.md", "notes/n.md");
  assert.deepEqual(s.paths().sort(), ["notes/n.md#blocks", "notes/n.md#source"]);
  s.rename("notes", "old"); // a folder moved: what is inside follows
  assert.deepEqual(s.paths().sort(), ["old/n.md#blocks", "old/n.md#source"]);
  s.drop("old/n.md");
  assert.deepEqual(s.paths(), []);
});

test("take: the kept entry with the text it belongs to, whatever the text is now", () => {
  const s = new DocStates();
  s.keep("a", "one", 1);
  assert.deepEqual(s.take("a", "one"), { text: "one", data: 1, same: true });
  assert.deepEqual(
    s.take("a", "two"),
    { text: "one", data: 1, same: false },
    "changed elsewhere: the host adds it as a step",
  );
  assert.equal(s.take("nope", "x"), undefined);
});

// the Editor, mounted and remounted as a host does with its key
const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Window: dom.window.Window,
  MutationObserver: dom.window.MutationObserver,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  requestAnimationFrame: (f: (t: number) => void) => setTimeout(() => f(Date.now()), 0),
  cancelAnimationFrame: (id: number) => clearTimeout(id),
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
dom.window.document.createRange = () => {
  const r = new dom.window.Range();
  Object.assign(r, {
    getClientRects: () => [],
    getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }),
  });
  return r;
};
const out = path.join(import.meta.dirname, "../../node_modules/.cache/editor-history-test.mjs");
await build({
  stdin: {
    contents:
      'export { Editor, DEFAULT_EDITOR_SETTINGS, DocStates, reloadText, plaintext } from "./src/editor/index.ts"; export { undo, redo, undoDepth } from "@codemirror/commands";',
    resolveDir: path.join(import.meta.dirname, "../.."),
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
const kit = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

type View = import("@codemirror/view").EditorView;
async function mount(
  root: ReturnType<typeof createRoot>,
  file: string,
  value: string,
  states: InstanceType<typeof DocStates>,
  onChange?: (t: string) => void,
) {
  let view: View | null = null;
  await act(async () =>
    root.render(
      h(kit.Editor, {
        key: file,
        path: file,
        states,
        value,
        onChange,
        language: kit.plaintext,
        settings: kit.DEFAULT_EDITOR_SETTINGS,
        appTheme: "light",
        ariaLabel: file,
        onView: (v: View | null) => {
          if (v) view = v;
        },
      }),
    ),
  );
  return view! as View;
}
const type = (v: View, at: number, text: string) =>
  v.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: "input.type" });

test("back to a file: Ctrl Z still takes back the typing, the caret where it was", async () => {
  const states = new kit.DocStates();
  const root = createRoot(document.getElementById("r")!);
  let v = await mount(root, "fit.jl", "function fit(d)\nend\n", states);
  type(v, 16, "  w = 1\n");
  assert.equal(kit.undoDepth(v.state), 1);
  const typed = v.state.doc.toString(),
    caret = v.state.selection.main.head;
  v = await mount(root, "model.jl", "step(x)\n", states);
  assert.equal(kit.undoDepth(v.state), 0, "another file: its own history");
  v = await mount(root, "fit.jl", typed, states);
  assert.equal(v.state.doc.toString(), typed);
  assert.equal(v.state.selection.main.head, caret, "the caret where it was");
  assert.equal(kit.undoDepth(v.state), 1);
  kit.undo(v);
  assert.equal(v.state.doc.toString(), "function fit(d)\nend\n");
  kit.redo(v);
  assert.equal(v.state.doc.toString(), typed, "Ctrl Shift Z brings it back");
  await act(async () => root.unmount());
});

test("changed on disk while away: the disk's text, and one Ctrl Z brings back what was there", async () => {
  const states = new kit.DocStates();
  const root = createRoot(document.getElementById("r")!);
  let v = await mount(root, "a.jl", "x = 1\n", states);
  type(v, 5, "0"); // x = 10
  v = await mount(root, "b.jl", "", states);
  v = await mount(root, "a.jl", "x = 10\ny = 2\n", states); // git added a line
  assert.equal(v.state.doc.toString(), "x = 10\ny = 2\n");
  assert.equal(kit.undoDepth(v.state), 2, "the typing, and the change from elsewhere as one more step");
  kit.undo(v);
  assert.equal(v.state.doc.toString(), "x = 10\n");
  kit.undo(v);
  assert.equal(v.state.doc.toString(), "x = 1\n");
  await act(async () => root.unmount());
});

test("changed on disk while shown: reloadText makes the same step in place, with no remount", async () => {
  const states = new kit.DocStates();
  const root = createRoot(document.getElementById("r")!);
  const v = await mount(root, "a.jl", "a\nb\nc\n", states);
  v.dispatch({ selection: { anchor: 6 } });
  assert.equal(kit.reloadText(v, "a\nb\nc\n"), false, "the same text: nothing to do");
  assert.equal(kit.reloadText(v, "a\nB\nc\n"), true);
  assert.equal(v.state.doc.toString(), "a\nB\nc\n");
  assert.equal(v.state.selection.main.head, 6, "only the changed part is replaced, so the caret stays");
  kit.undo(v);
  assert.equal(v.state.doc.toString(), "a\nb\nc\n");
  await act(async () => root.unmount());
});

// paperboat-ui#488: the document ends every line with "\n"; what the app is handed ends them as the file does
test("a file's line endings: kept through typing, a tab shown again, and a change on disk", async () => {
  const states = new kit.DocStates();
  const root = createRoot(document.getElementById("r")!);
  let saved = "";
  const onChange = (t: string) => {
    saved = t;
  };
  let v = await mount(root, "a.jl", "x = 1\r\ny = 2\r\n", states, onChange);
  type(v, 5, "0");
  assert.equal(saved, "x = 10\r\ny = 2\r\n");
  type(v, v.state.doc.length, "z = 3\n");
  assert.equal(saved, "x = 10\r\ny = 2\r\nz = 3\r\n", "a new line takes the file's endings");
  v = await mount(root, "b.jl", "", states);
  v = await mount(root, "a.jl", saved, states, onChange);
  assert.equal(kit.undoDepth(v.state), 2, "the two typings: no step for a change from elsewhere");
  type(v, 0, "#");
  assert.equal(saved, "#x = 10\r\ny = 2\r\nz = 3\r\n");

  assert.equal(kit.reloadText(v, saved), false, "the same text: nothing to do");
  const steps = kit.undoDepth(v.state);
  assert.equal(kit.reloadText(v, "#x = 10\ny = 2\nz = 3\n"), true, "the endings alone changed");
  assert.equal(kit.undoDepth(v.state), steps, "nothing to see, so nothing for Ctrl Z");
  type(v, 0, "#");
  assert.equal(saved, "##x = 10\ny = 2\nz = 3\n");

  // another program wrote CR LF and a line more while the file was away
  v = await mount(root, "b.jl", "", states);
  v = await mount(root, "a.jl", "##x = 10\r\ny = 2\r\nz = 3\r\nw = 4\r\n", states, onChange);
  type(v, 0, "%");
  assert.equal(saved, "%##x = 10\r\ny = 2\r\nz = 3\r\nw = 4\r\n");
  kit.undo(v);
  kit.undo(v);
  assert.equal(saved, "##x = 10\ny = 2\nz = 3\n", "Ctrl Z goes back to what was there, endings too");
  await act(async () => root.unmount());
});

// the file that shows (the review of #206): a rename or a trash reaches its live editor, not only what was kept
test("renamed while it shows: the history goes with it to the new path", async () => {
  const states = new kit.DocStates();
  const root = createRoot(document.getElementById("r")!);
  let v = await mount(root, "a.jl", "x\n", states);
  type(v, 0, "y");
  states.rename("a.jl", "b.jl"); // the host renames, then the tab's key changes
  v = await mount(root, "b.jl", "yx\n", states);
  assert.equal(kit.undoDepth(v.state), 1);
  assert.deepEqual(states.paths(), ["b.jl"], "nothing left under the old path");
  await act(async () => root.unmount());
  assert.deepEqual(states.paths(), ["b.jl"]);
});

test("trashed while it shows: its history is dropped, not kept again when the tab closes", async () => {
  const states = new kit.DocStates();
  const root = createRoot(document.getElementById("r")!);
  const v = await mount(root, "a.jl", "x\n", states);
  type(v, 0, "y");
  states.drop("a.jl");
  await act(async () => root.unmount());
  assert.deepEqual(states.paths(), []);
});

test("without path and states the editor is as before: a new history per mount", async () => {
  const root = createRoot(document.getElementById("r")!);
  let view: View | null = null;
  const props = {
    value: "x",
    language: kit.plaintext,
    settings: kit.DEFAULT_EDITOR_SETTINGS,
    appTheme: "light",
    ariaLabel: "x",
    onView: (v: View | null) => {
      if (v) view = v;
    },
  };
  await act(async () => root.render(h(kit.Editor, { key: 1, ...props })));
  type(view!, 1, "y");
  await act(async () => root.render(h(kit.Editor, { key: 2, ...props })));
  assert.equal(kit.undoDepth((view! as View).state), 0);
  await act(async () => root.unmount());
});
