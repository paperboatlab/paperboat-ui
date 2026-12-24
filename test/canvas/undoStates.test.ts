// Undo history (paperboat-ui#205): a canvas's history (a diagram file) is kept by path in the window's DocStates, so
// going to another file and back keeps it. A file whose canvas changed while away comes back with that change as one
// more step, so Ctrl Z goes back to what was there. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../../node_modules/.cache/undo-states-test.mjs");
await build({
  stdin: {
    contents: 'export { useUndo } from "./src/canvas/undo.ts"; export { DocStates } from "./src/editor/history.ts";',
    resolveDir: path.join(import.meta.dirname, "../.."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  logLevel: "silent",
});
const { useUndo, DocStates } = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

type N = { id: string; position: { x: number; y: number }; data: object };
const node = (id: string, x = 0): N => ({ id, position: { x, y: 0 }, data: {} });
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 350));
  });

test("back to a diagram: its undo is there, and a canvas changed while away is one more step", async () => {
  const states = new DocStates();
  let api!: { undo: () => void; canUndo: boolean };
  let set!: (file: string, nodes: N[]) => void;
  let shown: N[] = [];
  function Host() {
    const [s, setS] = useState({ file: "a.excalidraw", nodes: [node("a1")] });
    const [, setEdges] = useState<never[]>([]);
    set = (file, nodes) => setS({ file, nodes });
    shown = s.nodes;
    api = useUndo(
      s.nodes,
      [],
      (f: N[] | ((n: N[]) => N[])) => setS((o) => ({ ...o, nodes: typeof f === "function" ? f(o.nodes) : f })),
      setEdges,
      s.file,
      true,
      states,
    );
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Host)));
  await settle();
  await act(async () => set("a.excalidraw", [node("a1"), node("a2")])); // a block added
  await settle();
  assert.equal(api.canUndo, true);
  await act(async () => set("b.excalidraw", [node("b1")]));
  await settle();
  assert.equal(api.canUndo, false, "another file, its own history");
  await act(async () => set("b.excalidraw", [node("b1"), node("b2")]));
  await settle();
  assert.equal(api.canUndo, true);
  await act(async () => set("a.excalidraw", [node("a1"), node("a2")]));
  await settle();
  assert.equal(api.canUndo, true, "a's history came back");
  await act(async () => api.undo());
  assert.deepEqual(
    shown.map((n) => n.id),
    ["a1"],
  );
  await act(async () => set("b.excalidraw", [node("b1", 50)])); // b changed while away
  await settle();
  assert.equal(api.canUndo, true, "the change from elsewhere is one more step");
  await act(async () => api.undo());
  assert.deepEqual(
    shown.map((n) => [n.id, n.position.x]),
    [
      ["b1", 0],
      ["b2", 0],
    ],
    "back to what was there",
  );
  await act(async () => api.undo());
  assert.deepEqual(
    shown.map((n) => n.id),
    ["b1"],
    "and further back, b's own steps",
  );
  await act(async () => root.unmount());
});

test("a diagram renamed or trashed while it shows: its history follows the rename, and a trash drops it", async () => {
  const states = new DocStates();
  let set!: (file: string, nodes: N[]) => void;
  let api!: { canUndo: boolean };
  function Host() {
    const [s, setS] = useState({ file: "a.excalidraw", nodes: [node("a1")] });
    const [, setEdges] = useState<never[]>([]);
    set = (file, nodes) => setS({ file, nodes });
    api = useUndo(
      s.nodes,
      [],
      (f: N[] | ((n: N[]) => N[])) => setS((o) => ({ ...o, nodes: typeof f === "function" ? f(o.nodes) : f })),
      setEdges,
      s.file,
      true,
      states,
    );
    return null;
  }
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Host)));
  await settle();
  await act(async () => set("a.excalidraw", [node("a1"), node("a2")]));
  await settle();
  states.rename("a.excalidraw", "c.excalidraw");
  await act(async () => set("c.excalidraw", [node("a1"), node("a2")]));
  await settle();
  assert.equal(api.canUndo, true, "c has a's history");
  await act(async () => set("c.excalidraw", [node("a1"), node("a2"), node("a3")]));
  await settle();
  states.drop("c.excalidraw");
  await act(async () => set("d.excalidraw", [node("d1")]));
  await settle();
  assert.deepEqual(states.paths(), [], "nothing kept for the trashed one");
  await act(async () => root.unmount());
});

test("Ctrl Z right after an edit keeps the redo, where the canvas comes back later (a server makes the undo)", async () => {
  let api!: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  let set!: (nodes: N[]) => void;
  let shown: N[] = [];
  function Host() {
    const [nodes, setNodes] = useState([node("a1")]);
    const [, setEdges] = useState<never[]>([]);
    set = setNodes;
    shown = nodes;
    api = useUndo(nodes, [], (to: N[]) => void setTimeout(() => setNodes(to), 400), setEdges, "a");
    return null;
  }
  const div = document.createElement("div");
  const root = createRoot(div);
  await act(async () => root.render(h(Host)));
  await settle();
  const ids = () => shown.map((n) => n.id);
  const later = () => act(async () => void (await new Promise((r) => setTimeout(r, 800))));
  await act(async () => set([node("a1"), node("a2")]));
  await act(async () => api.undo()); // the edit hasn't settled yet
  await later();
  assert.deepEqual([ids(), api.canUndo, api.canRedo], [["a1"], false, true]);
  await act(async () => api.redo());
  await later();
  assert.deepEqual([ids(), api.canUndo, api.canRedo], [["a1", "a2"], true, false]);
  await act(async () => root.unmount());
});
