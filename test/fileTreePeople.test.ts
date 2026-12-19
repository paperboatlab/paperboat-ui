// The people beside a file in the Files panel (FileEntry.people, FileTree): one small disc a person in order, with
// their state and label, before the badge or warning; a row without them is unchanged; a click on a disc is the row's.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { FileEntry, FilePerson } from "../src/files/index.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  innerWidth: 1280,
  innerHeight: 800,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  addEventListener: dom.window.addEventListener.bind(dom.window),
  removeEventListener: dom.window.removeEventListener.bind(dom.window),
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-people-test.mjs");
await build({
  stdin: {
    contents:
      'export { FileTree } from "./src/files/index.ts"; export { HubFiles } from "./src/workspace/index.ts"; export { act, createElement as h } from "react"; export { createRoot } from "react-dom/client";',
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
  loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty", ".ttf": "empty" },
});
const { FileTree, HubFiles, act, h, createRoot } = await import(pathToFileURL(out).href);

async function captureConsole<T>(run: () => Promise<T>): Promise<{ value: T; messages: string[] }> {
  const messages: string[] = [];
  const origError = console.error;
  const origWarn = console.warn;
  console.error = (...args: unknown[]) => messages.push(args.map(String).join(" "));
  console.warn = (...args: unknown[]) => messages.push(args.map(String).join(" "));
  try {
    return { value: await run(), messages };
  } finally {
    console.error = origError;
    console.warn = origWarn;
  }
}

async function draw(entries: FileEntry[], actions: Record<string, unknown> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(h(FileTree, { entries, actions, closed: false, compact: false })));
  return {
    row: (p: string) => host.querySelector(`[data-path="${p}"]`) as HTMLElement,
    done: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

const PEOPLE: FilePerson[] = [
  { name: "Iris", color: 1 },
  { name: "Jonas", color: 2, state: "away", others: ["Jill"], label: "Jonas, another note" },
  { name: "Kemi", color: 3, state: "lost" },
];

test("a row's people show as one small disc each, in order, with their state and label", async () => {
  const { row, done } = await draw([
    { path: "note.md", name: "note.md", depth: 0, kind: "file", badge: "md", people: PEOPLE },
  ]);
  try {
    const r = row("note.md");
    const group = r.querySelector(".file-people") as HTMLElement;
    assert.ok(group, "the row has its people");
    assert.equal(group.tagName, "SPAN");
    assert.equal(group.getAttribute("aria-hidden"), null);
    const discs = [...group.querySelectorAll(".pb-person")] as HTMLElement[];
    assert.equal(discs.length, 3);
    assert.deepEqual(
      discs.map((d) => d.className),
      ["pb-person here small", "pb-person away two small", "pb-person lost small"],
    );
    assert.deepEqual(
      discs.map((d) => d.textContent),
      ["I", "JO", "K"],
    );
    assert.deepEqual(
      discs.map((d) => d.getAttribute("aria-label")),
      ["Iris", "Jonas, another note", "Kemi"],
    );
    assert.deepEqual(
      discs.map((d) => d.title),
      ["Iris", "Jonas, another note", "Kemi"],
    );
    for (const [i, d] of discs.entries()) {
      assert.equal(d.getAttribute("role"), "img");
      assert.equal(d.getAttribute("aria-hidden"), null);
      assert.match(d.getAttribute("style") ?? "", new RegExp(`--person: var\\(--person-${i + 1}\\)`));
      assert.equal(d.tagName, "SPAN", "not a control of its own");
      assert.equal(d.getAttribute("tabindex"), null);
    }
    assert.deepEqual(
      [...r.children].map((c) => c.className),
      ["caret", "file-icon", "nm", "file-people", "k"],
      "after the name, before the badge",
    );
    assert.equal(r.querySelector(".nm")?.textContent, "note.md");
    assert.equal(r.querySelector(".k")?.textContent, "md");
  } finally {
    await done();
  }
});

test("people sit before a row's warning too", async () => {
  const { row, done } = await draw([
    {
      path: "draft.md",
      name: "draft.md",
      depth: 0,
      kind: "file",
      warn: "not in the hub yet",
      people: [{ name: "Mira", color: 5 }],
    },
  ]);
  try {
    const r = row("draft.md");
    assert.deepEqual(
      [...r.children].map((c) => c.className),
      ["caret", "file-icon", "nm", "file-people", "file-warn"],
      "after the name, before the warning",
    );
    assert.equal(r.querySelector(".file-warn")?.getAttribute("title"), "not in the hub yet");
    assert.match(r.querySelector(".file-warn")?.textContent ?? "", /not in the hub yet/);
  } finally {
    await done();
  }
});

test("a row without people, or with an empty list, is unchanged", async () => {
  const entry: FileEntry = { path: "a.jl", name: "a.jl", depth: 0, kind: "file", badge: "jl" };
  const first = await draw([entry]);
  let plain = "";
  try {
    const r = first.row("a.jl");
    plain = r.innerHTML;
    assert.equal(r.querySelector(".file-people"), null);
    assert.equal(r.querySelector(".pb-person"), null);
    assert.deepEqual(
      [...r.children].map((c) => c.className),
      ["caret", "file-icon", "nm", "k"],
    );
  } finally {
    await first.done();
  }
  const second = await draw([{ ...entry, people: [] }]);
  try {
    const r = second.row("a.jl");
    assert.equal(r.innerHTML, plain, "an empty list draws nothing");
    assert.equal(r.querySelector(".file-people"), null);
    assert.equal(r.querySelector(".pb-person"), null);
  } finally {
    await second.done();
  }
});

test("a click on a disc is the row's click", async () => {
  const opened: string[] = [];
  const entry: FileEntry = {
    path: "note.md",
    name: "note.md",
    depth: 0,
    kind: "file",
    people: [{ name: "Iris", color: 1 }],
  };
  const { row, done } = await draw([entry], {
    onOpen: (e: FileEntry) => {
      opened.push(e.path);
    },
  });
  try {
    const disc = row("note.md").querySelector(".pb-person") as HTMLElement;
    await act(async () => {
      disc.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
    assert.deepEqual(opened, ["note.md"]);
  } finally {
    await done();
  }
});

test("the file people are styled in tokens and never shrink", () => {
  const css = fs.readFileSync(new URL("../src/files/files.css", import.meta.url), "utf8");
  const rule = css.match(/\.file-people \{([^}]*)\}/);
  assert.ok(rule, ".file-people is styled");
  assert.match(rule[1], /flex: none/);
  assert.match(rule[1], /display: inline-flex/);
  assert.match(rule[1], /align-items: center/);
  assert.match(rule[1], /gap: var\(--space-1\)/);
  assert.match(
    css,
    /\.file-row:has\(\.file-people\) \.nm \{ flex-basis: auto; \}/,
    "with discs, a warning shares the row",
  );
});

test("duplicate namesakes with distinct ids render separate discs without duplicate-key warnings and keep identity by id", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const alex1: FilePerson = { id: "actor-1", name: "Alex", color: 1, label: "Alex (laptop)" };
  const alex2: FilePerson = { id: "actor-2", name: "Alex", color: 2, label: "Alex (desktop)" };
  try {
    const first = await captureConsole(async () => {
      await act(async () =>
        root.render(
          h(FileTree, {
            entries: [{ path: "note.md", name: "note.md", depth: 0, kind: "file", people: [alex1, alex2] }],
            actions: {},
            closed: false,
            compact: false,
          }),
        ),
      );
    });
    assert.deepEqual(first.messages, [], "no React duplicate-key warning for distinct ids");
    const row = host.querySelector('[data-path="note.md"]') as HTMLElement;
    const discs = [...row.querySelectorAll(".pb-person")] as HTMLElement[];
    assert.equal(discs.length, 2);
    assert.deepEqual(
      discs.map((d) => d.getAttribute("aria-label")),
      ["Alex (laptop)", "Alex (desktop)"],
    );
    assert.deepEqual(
      discs.map((d) => d.getAttribute("id")),
      [null, null],
      "FilePerson.id is a React key, never a DOM id",
    );
    const secondDisc = discs[1];

    // removing actor-1 keeps actor-2's existing DOM element because the key is person.id
    const second = await captureConsole(async () => {
      await act(async () =>
        root.render(
          h(FileTree, {
            entries: [{ path: "note.md", name: "note.md", depth: 0, kind: "file", people: [alex2] }],
            actions: {},
            closed: false,
            compact: false,
          }),
        ),
      );
    });
    assert.deepEqual(second.messages, []);
    const remaining = [...row.querySelectorAll(".pb-person")] as HTMLElement[];
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0], secondDisc, "actor-2 keeps its DOM element by id");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("duplicate namesakes without ids still render distinct discs without duplicate-key warnings", async () => {
  const { value, messages } = await captureConsole(() =>
    draw([
      {
        path: "note.md",
        name: "note.md",
        depth: 0,
        kind: "file",
        people: [
          { name: "Alex", color: 1 },
          { name: "Alex", color: 2 },
        ],
      },
    ]),
  );
  try {
    assert.deepEqual(messages, [], "index fallback prevents duplicate-key warnings when id is omitted");
    const discs = [...value.row("note.md").querySelectorAll(".pb-person")] as HTMLElement[];
    assert.equal(discs.length, 2);
  } finally {
    await value.done();
  }
});

test("HubFiles overlays live people without re-calling load, remounting, or losing focus and scroll", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  let loads = 0;
  const loaded: FileEntry[] = [
    { path: "a.md", name: "a.md", depth: 0, kind: "file" },
    { path: "b.md", name: "b.md", depth: 0, kind: "file", people: [{ name: "Sam", color: 4 }] },
    { path: "toString", name: "toString", depth: 0, kind: "file" },
  ];
  const load = async () => {
    loads++;
    return loaded;
  };
  const render = async (people?: Readonly<Record<string, readonly FilePerson[]>>) => {
    await act(async () =>
      root.render(
        h(HubFiles, {
          open: true,
          onClose: () => {},
          load,
          name: "lab",
          people,
          onOpen: () => {},
        }),
      ),
    );
  };
  try {
    const first = await captureConsole(async () => {
      await render({ "a.md": [{ id: "u1", name: "Iris", color: 1 }] });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    });
    assert.deepEqual(first.messages, []);
    assert.equal(loads, 1);

    const treeEl = host.querySelector(".files-tree") as HTMLElement;
    const rowA = host.querySelector('[data-path="a.md"]') as HTMLElement;
    const rowB = host.querySelector('[data-path="b.md"]') as HTMLElement;
    const rowProto = host.querySelector('[data-path="toString"]') as HTMLElement;
    assert.deepEqual(
      [...rowA.querySelectorAll(".pb-person")].map((d) => d.getAttribute("aria-label")),
      ["Iris"],
    );
    assert.deepEqual(
      [...rowB.querySelectorAll(".pb-person")].map((d) => d.getAttribute("aria-label")),
      ["Sam"],
      "rows absent from people keep entry.people",
    );
    assert.equal(rowProto.querySelector(".file-people"), null, "prototype property names are ignored");

    // Put focus on row B and scroll the tree before live people change
    await act(async () => {
      rowB.focus();
    });
    treeEl.scrollTop = 42;
    assert.equal(document.activeElement, rowB);

    const second = await captureConsole(async () => {
      await render({
        "a.md": [
          { id: "u1", name: "Iris", color: 1, label: "Iris (one)" },
          { id: "u2", name: "Iris", color: 2, label: "Iris (two)" },
        ],
        "b.md": [{ id: "u3", name: "Jonas", color: 3, state: "away" }],
      });
    });
    assert.deepEqual(second.messages, []);
    assert.equal(loads, 1, "updating people never re-calls load");
    assert.equal(host.querySelector(".files-tree"), treeEl, "FileTree is not remounted");
    assert.equal(host.querySelector('[data-path="b.md"]'), rowB, "rows are updated in place");
    assert.equal(document.activeElement, rowB, "focused row keeps focus");
    assert.equal(treeEl.scrollTop, 42, "scroll position is preserved");
    assert.deepEqual(
      [...rowA.querySelectorAll(".pb-person")].map((d) => d.getAttribute("aria-label")),
      ["Iris (one)", "Iris (two)"],
    );
    assert.deepEqual(
      [...rowB.querySelectorAll(".pb-person")].map((d) => d.getAttribute("aria-label")),
      ["Jonas"],
    );

    // Removing a.md from people falls back to entry.people (none); explicit [] clears b.md's entry.people
    await render({ "b.md": [] });
    assert.equal(loads, 1);
    assert.equal(rowA.querySelector(".file-people"), null);
    assert.equal(rowB.querySelector(".file-people"), null);
    assert.equal(document.activeElement, rowB);
    assert.equal(treeEl.scrollTop, 42);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

test("HubFiles stays backwards-compatible when people prop is omitted", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  let loads = 0;
  try {
    await act(async () =>
      root.render(
        h(HubFiles, {
          open: true,
          onClose: () => {},
          load: async () => {
            loads++;
            return [{ path: "note.md", name: "note.md", depth: 0, kind: "file", people: [{ name: "Mira", color: 5 }] }];
          },
          name: "lab",
          onOpen: () => {},
        }),
      ),
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    assert.equal(loads, 1);
    const row = host.querySelector('[data-path="note.md"]') as HTMLElement;
    assert.deepEqual(
      [...row.querySelectorAll(".pb-person")].map((d) => d.getAttribute("aria-label")),
      ["Mira"],
    );
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
