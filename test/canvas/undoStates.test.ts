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
const { act, createElement: h, useLayoutEffect, useState } = await import("react");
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

test("Ctrl Z at once after going back to a diagram: its history is there (#650)", async () => {
  const states = new DocStates();
  let api!: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  let set!: (file: string, nodes: N[]) => void;
  let shown: N[] = [];
  function Host() {
    const [s, setS] = useState({ file: "a", nodes: [node("a1")] });
    set = (file, nodes) => setS({ file, nodes });
    shown = s.nodes;
    const setNodes = (nodes: N[]) => setS((o) => ({ ...o, nodes }));
    api = useUndo(s.nodes, [], setNodes, () => undefined, s.file, true, states);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const is = () => [shown.map((n) => n.id).join(), api.canUndo, api.canRedo];
  const go = (file: string, ...ids: string[]) =>
    act(async () =>
      set(
        file,
        ids.map((id) => node(id)),
      ),
    );
  await act(async () => root.render(h(Host)));
  await settle();
  await go("a", "a1", "a2");
  await settle();
  await go("b", "b1");
  await settle();

  await go("a", "a1", "a2");
  await act(async () => api.undo()); // the canvas hasn't settled yet
  assert.deepEqual(is(), ["a1", false, true]);
  await settle();
  await act(async () => api.redo());
  await settle();
  assert.deepEqual(is(), ["a1,a2", true, false]);

  await go("b", "b1");
  await settle();
  await go("a", "a1", "a2", "a3"); // changed while away: the change is a step
  await act(async () => api.undo());
  assert.deepEqual(is(), ["a1,a2", true, true]);
  await settle();
  await act(async () => api.undo());
  await settle();
  assert.deepEqual(is(), ["a1", false, true]);

  // a host that has the path first and the canvas later: the one still there is another file's
  await go("b", "b1");
  await settle();
  await go("a", "b1");
  await act(async () => api.undo());
  assert.deepEqual(is(), ["b1", false, false]);
  await go("a", "a1");
  await settle();
  assert.deepEqual(is(), ["a1", false, true], "and its history still comes");
  await act(async () => root.unmount());
});

test("Ctrl Z twice before the first is there takes back two steps, and each comes again", async () => {
  let api!: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  let set!: (nodes: N[]) => void;
  const seen: string[] = [];
  function Host() {
    const [nodes, setNodes] = useState([node("a1")]);
    set = setNodes;
    const ids = nodes.map((n) => n.id).join();
    if (seen.at(-1) !== ids) seen.push(ids);
    api = useUndo(
      nodes,
      [],
      (to: N[]) => void setTimeout(() => setNodes(to), 400),
      () => undefined,
      "a",
    );
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(h(Host)));
  await settle();
  for (const ids of [
    ["a1", "a2"],
    ["a1", "a2", "a3"],
  ]) {
    await act(async () => set(ids.map((id) => node(id))));
    await settle();
  }
  /** Pressed 50 ms apart; what showed since, once all of it is there and settled. */
  const press = async (...steps: ("undo" | "redo")[]) => {
    seen.splice(0, seen.length - 1);
    for (const one of steps)
      await act(async () => {
        api[one]();
        await new Promise((r) => setTimeout(r, 50));
      });
    // in short turns, as each canvas is drawn by itself
    for (let i = 0; i < 40; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    return [...seen.slice(1), api.canUndo, api.canRedo];
  };
  assert.deepEqual(await press("undo", "undo"), ["a1,a2", "a1", false, true]);
  assert.deepEqual(await press("redo"), ["a1,a2", true, true]);
  assert.deepEqual(await press("redo"), ["a1,a2,a3", true, false]);
  assert.deepEqual(await press("undo", "undo", "undo"), ["a1,a2", "a1", false, true], "no more than there is");
  assert.deepEqual(await press("redo", "redo"), ["a1,a2", "a1,a2,a3", true, false]);
  assert.deepEqual(await press("undo", "redo"), ["a1,a2", "a1,a2,a3", true, false]);
  assert.deepEqual(await press("undo"), ["a1,a2", true, true]);
  await act(async () => set([node("a1"), node("b")])); // the next change is a step, and not taken for an undo's
  await settle();
  assert.deepEqual([api.canUndo, api.canRedo], [true, false]);
  assert.deepEqual(await press("undo"), ["a1,a2", true, true]);
  await act(async () => root.unmount());
});

test("Ctrl Z as another file's canvas is drawn takes nothing of the file before", async () => {
  const states = new DocStates();
  let api!: { undo: () => void; canUndo: boolean };
  let set!: (file: string, nodes: N[]) => void;
  let press = false;
  const asked: string[] = [];
  function Host() {
    const [s, setS] = useState({ file: "a", nodes: [node("a1")] });
    set = (file, nodes) => setS({ file, nodes });
    const setNodes = (nodes: N[]) => {
      asked.push(`${s.file}: ${nodes.map((n) => n.id).join()}`);
      setS((o) => ({ ...o, nodes }));
    };
    api = useUndo(s.nodes, [], setNodes, () => undefined, s.file, true, states);
    // a key that waited while the browser drew comes right after, before React has run the effects
    useLayoutEffect(() => {
      if (press) api.undo();
    }, [s.file]);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(h(Host)));
  await settle();
  await act(async () => set("a", [node("a1"), node("a2")]));
  await settle();
  press = true;
  await act(async () => set("b", [node("b1")])); // has no history
  await settle();
  assert.deepEqual([asked, api.canUndo], [[], false]);
  await act(async () => set("a", [node("a1"), node("a2")])); // has its own
  assert.deepEqual(asked, ["a: a1"]);
  await act(async () => root.unmount());
});
