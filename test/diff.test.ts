// The shared diff viewer (paperboat-ui#349). The pure half: the line diff on @codemirror/merge's Chunk.build (rows
// rebuild both texts, numbered in order; a line added or removed at an edge is one row, not a rewrite of its
// neighbour; two changes a line apart stay two changes), the counts, Split's pairs, the folded runs. Then DiffView in
// jsdom: Unified and Split, the switch, a band opening where it stands, the empty state, rows an app made itself.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import {
  collapseSame,
  diffLines,
  diffStats,
  numberRows,
  splitItems,
  splitRows,
  type DiffDisplayItem,
  type DiffRow,
} from "../src/diff/diffModel.ts";

const read = (f: string) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const kinds = (rows: readonly DiffRow[]) => rows.map((r) => r.kind[0]).join("");
const lines = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `line ${i + from}`);

// ── the pure half ──

test("a changed line is one removed and one added, each numbered on its own side", () => {
  assert.deepEqual(diffLines("a\nb\nc", "a\nx\nc"), [
    { kind: "same", a: 1, b: 1, text: "a" },
    { kind: "del", a: 2, text: "b" },
    { kind: "add", b: 2, text: "x" },
    { kind: "same", a: 3, b: 3, text: "c" },
  ]);
});

test("a line added or removed is one row, at the start, in the middle or at the end", () => {
  assert.equal(kinds(diffLines("a\nb", "a\nb\nc")), "ssa");
  assert.equal(kinds(diffLines("a\nb\nc", "a\nb")), "ssd");
  assert.equal(kinds(diffLines("b\nc", "a\nb\nc")), "ass");
  assert.equal(kinds(diffLines("a\nb\nc", "b\nc")), "dss");
  assert.deepEqual(diffLines("p\nq", "p\nr\nq"), [
    { kind: "same", a: 1, b: 1, text: "p" },
    { kind: "add", b: 2, text: "r" },
    { kind: "same", a: 2, b: 3, text: "q" },
  ]);
  // after a blank line, and before one
  assert.deepEqual(diffLines("a\n\n", "a\n\nx"), [
    { kind: "same", a: 1, b: 1, text: "a" },
    { kind: "same", a: 2, b: 2, text: "" },
    { kind: "add", b: 3, text: "x" },
  ]);
  assert.deepEqual(diffLines("x\ny", "x\n\ny"), [
    { kind: "same", a: 1, b: 1, text: "x" },
    { kind: "add", b: 2, text: "" },
    { kind: "same", a: 2, b: 3, text: "y" },
  ]);
});

test("two changes a line apart stay two changes: the line between them is the same line", () => {
  assert.deepEqual(diffLines("a\nb\nc", "a\nx\nc\ny"), [
    { kind: "same", a: 1, b: 1, text: "a" },
    { kind: "del", a: 2, text: "b" },
    { kind: "add", b: 2, text: "x" },
    { kind: "same", a: 3, b: 3, text: "c" },
    { kind: "add", b: 4, text: "y" },
  ]);
  assert.equal(kinds(diffLines("1\n2\n3\n4\n5", "1\nX\n3\nY\n5")), "sdasdas");
});

test("nothing in common: every line removed, then every line added", () => {
  assert.deepEqual(diffLines("a\nb", "c\nd"), [
    { kind: "del", a: 1, text: "a" },
    { kind: "del", a: 2, text: "b" },
    { kind: "add", b: 1, text: "c" },
    { kind: "add", b: 2, text: "d" },
  ]);
});

test("an empty text has no lines, and a final newline adds none", () => {
  assert.deepEqual(diffLines("", ""), []);
  assert.deepEqual(diffLines("", "a\nb\n"), [
    { kind: "add", b: 1, text: "a" },
    { kind: "add", b: 2, text: "b" },
  ]);
  assert.deepEqual(diffLines("a\nb\n", ""), [
    { kind: "del", a: 1, text: "a" },
    { kind: "del", a: 2, text: "b" },
  ]);
  assert.equal(kinds(diffLines("a\nb", "a\nb\n")), "ss");
  assert.equal(diffLines("a\nb", "a\nb\n").length, 2);
  assert.equal(kinds(diffLines("a\n", "a\n\n")), "sa", "a blank line added");
  assert.equal(kinds(diffLines("a\n\n", "a\n")), "sd", "a blank line removed");
  // Windows line ends are line ends, and don't travel into the rows
  assert.deepEqual(diffLines("a\r\nb\r\n", "a\r\nc\r\n"), [
    { kind: "same", a: 1, b: 1, text: "a" },
    { kind: "del", a: 2, text: "b" },
    { kind: "add", b: 2, text: "c" },
  ]);
});

test("several changes among long unchanged runs: each counted once", () => {
  const before = lines(200);
  const after = before.flatMap((l, i) => (i === 20 ? [`L${i}`] : i === 100 ? [] : i === 150 ? [l, "new"] : [l]));
  const rows = diffLines(before.join("\n"), after.join("\n"));
  assert.deepEqual(diffStats(rows), { added: 2, removed: 2, unchanged: 198 });
  const changed = rows.filter((r) => r.kind !== "same").map((r) => `${r.kind[0]}${r.a ?? r.b}:${r.text}`);
  assert.deepEqual(changed, ["d21:line 20", "a21:L20", "d101:line 100", "a151:new"]);
  // up to the removal, every unchanged row keeps its place in both texts
  for (const r of rows.filter((x) => x.kind === "same" && (x.a ?? 0) < 101)) assert.equal(r.a, r.b);
});

test("any two texts: the rows rebuild both, numbered in order, the same lines kept as they were", () => {
  let seed = 20261210;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const words = ["a", "b", "c", "", "x y", "  indented", "}", "end", "a"];
  const text = (n: number) => Array.from({ length: n }, () => words[Math.floor(rnd() * words.length)]);
  // what a text's lines are, as diffLines reads them: none for an empty text, and no empty line for a final newline
  const linesOf = (s: string) => {
    if (!s) return [];
    const out = s.split("\n");
    if (out.length > 1 && out[out.length - 1] === "") out.pop();
    return out;
  };
  for (let t = 0; t < 400; t++) {
    const before = text(Math.floor(rnd() * 16)).join("\n"),
      after = text(Math.floor(rnd() * 16)).join("\n");
    const rows = diffLines(before, after);
    assert.deepEqual(
      rows.filter((r) => r.kind !== "add").map((r) => r.text),
      linesOf(before),
      `before ${JSON.stringify(before)}`,
    );
    assert.deepEqual(
      rows.filter((r) => r.kind !== "del").map((r) => r.text),
      linesOf(after),
      `after ${JSON.stringify(after)}`,
    );
    let a = 0,
      b = 0;
    for (const r of rows) {
      if (r.kind === "same") assert.deepEqual([r.a, r.b], [++a, ++b]);
      else if (r.kind === "del") assert.deepEqual([r.a, r.b], [++a, undefined]);
      else assert.deepEqual([r.a, r.b], [undefined, ++b]);
    }
    assert.deepEqual([a, b], [linesOf(before).length, linesOf(after).length]);
    const s = diffStats(rows);
    assert.equal(s.added + s.removed + s.unchanged, rows.length);
    // Split keeps every row, on its own side and in order
    const pairs = splitRows(rows);
    assert.deepEqual(
      pairs.map((p) => p.left).filter(Boolean),
      rows.filter((r) => r.kind !== "add"),
    );
    assert.deepEqual(
      pairs.map((p) => p.right).filter(Boolean),
      rows.filter((r) => r.kind !== "del"),
    );
    // and so does a view with its folded runs opened again
    const shown = collapseSame(rows, 2).flatMap((it) => (it.kind === "fold" ? it.rows : [it.row]));
    assert.deepEqual(shown, rows);
  }
});

test("the counts: added, removed, unchanged", () => {
  const rows = diffLines("a\nb\nc", "a\nx\nc\ny\nz");
  assert.deepEqual(diffStats(rows), { added: 3, removed: 1, unchanged: 2 });
  assert.deepEqual(diffStats([]), { added: 0, removed: 0, unchanged: 0 });
  assert.deepEqual(diffStats(diffLines("a\nb", "a\nb")), { added: 0, removed: 0, unchanged: 2 });
});

test("Split's pairs: a same row on both sides, removed beside added, the longer run alone", () => {
  const rows = diffLines("a\nb\nc\nd\ne", "a\nx\ny\nc\nz");
  assert.deepEqual(
    splitRows(rows).map((p) => [p.left?.text, p.right?.text]),
    [
      ["a", "a"],
      ["b", "x"],
      [undefined, "y"],
      ["c", "c"],
      ["d", "z"],
      ["e", undefined],
    ],
  );
  // the same row stands on both sides: one object, not a copy
  assert.equal(splitRows(rows)[0].left, splitRows(rows)[0].right);
  // a run of its own, and runs that follow each other
  assert.deepEqual(
    splitRows(diffLines("a\nb\nc", "b\nc\nd")).map((p) => [p.left?.text, p.right?.text]),
    [
      ["a", undefined],
      ["b", "b"],
      ["c", "c"],
      [undefined, "d"],
    ],
  );
  assert.deepEqual(splitRows([]), []);
  // rows an app made itself, removed and added lines one after the other: paired in order
  const made: DiffRow[] = [
    { kind: "del", text: "old 1" },
    { kind: "add", text: "new 1" },
    { kind: "del", text: "old 2" },
    { kind: "add", text: "new 2" },
  ];
  assert.deepEqual(
    splitRows(made).map((p) => [p.left?.text, p.right?.text]),
    [
      ["old 1", "new 1"],
      ["old 2", "new 2"],
    ],
  );
});

test("a run of unchanged lines folds its middle, keeping the context at each end", () => {
  const rows = diffLines(
    [...lines(8), "old", ...lines(12, 100)].join("\n"),
    [...lines(8), "new", ...lines(12, 100)].join("\n"),
  );
  const items = collapseSame(rows);
  assert.deepEqual(
    items.map((it) => (it.kind === "fold" ? `fold ${it.count}` : `${it.index}:${it.row.kind[0]}`)),
    [
      "0:s",
      "1:s",
      "2:s",
      "fold 2",
      "5:s",
      "6:s",
      "7:s",
      "8:d",
      "9:a",
      "10:s",
      "11:s",
      "12:s",
      "fold 6",
      "19:s",
      "20:s",
      "21:s",
    ],
  );
  const folds = items.filter((it) => it.kind === "fold");
  assert.deepEqual(
    folds.map((f) => f.rows.map((r) => r.text)),
    [
      ["line 3", "line 4"],
      ["line 103", "line 104", "line 105", "line 106", "line 107", "line 108"],
    ],
  );
  assert.equal(new Set(folds.map((f) => f.id)).size, folds.length, "each band has a name of its own");
});

test("a run of twice the context or fewer shows in full; one line more, or no context, folds", () => {
  // `before` and `after` unchanged lines at each end of one changed line
  const rows = (before: number, after: number): DiffRow[] => [
    ...lines(before).map((text, i) => ({ kind: "same" as const, a: i + 1, b: i + 1, text })),
    { kind: "del", a: before + 1, text: "old" },
    { kind: "add", b: before + 1, text: "new" },
    ...lines(after, 100).map((text, i) => ({ kind: "same" as const, a: before + 2 + i, b: before + 2 + i, text })),
  ];
  const shape = (items: readonly DiffDisplayItem[]) =>
    items.map((it) => (it.kind === "fold" ? `fold ${it.count}` : it.row.kind[0]));
  assert.deepEqual(shape(collapseSame(rows(6, 6))), [
    "s",
    "s",
    "s",
    "s",
    "s",
    "s",
    "d",
    "a",
    "s",
    "s",
    "s",
    "s",
    "s",
    "s",
  ]);
  assert.deepEqual(shape(collapseSame(rows(7, 7))), [
    "s",
    "s",
    "s",
    "fold 1",
    "s",
    "s",
    "s",
    "d",
    "a",
    "s",
    "s",
    "s",
    "fold 1",
    "s",
    "s",
    "s",
  ]);
  assert.deepEqual(shape(collapseSame(rows(6, 6), 2)), [
    "s",
    "s",
    "fold 2",
    "s",
    "s",
    "d",
    "a",
    "s",
    "s",
    "fold 2",
    "s",
    "s",
  ]);
  assert.deepEqual(shape(collapseSame(rows(6, 6), 0)), ["fold 6", "d", "a", "fold 6"]);
  // a run at the start or the end of the text folds like any other
  assert.deepEqual(shape(collapseSame(rows(9, 1))), ["s", "s", "s", "fold 3", "s", "s", "s", "d", "a", "s"]);
  assert.deepEqual(shape(collapseSame(rows(1, 9))), ["s", "d", "a", "s", "s", "s", "fold 3", "s", "s", "s"]);
  // a context that isn't a whole number: the whole number below it, never negative
  assert.deepEqual(shape(collapseSame(rows(6, 6), 2.9)), shape(collapseSame(rows(6, 6), 2)));
  assert.deepEqual(shape(collapseSame(rows(6, 6), -1)), shape(collapseSame(rows(6, 6), 0)));
  // nothing unchanged, nothing to fold; no rows, no items
  assert.deepEqual(shape(collapseSame(diffLines("a", "b"))), ["d", "a"]);
  assert.deepEqual(collapseSame([]), []);
});

test("rows given without numbers are numbered here; numbers given are kept", () => {
  assert.deepEqual(
    numberRows([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "c" },
      { kind: "add", text: "d" },
      { kind: "same", text: "e" },
    ]),
    [
      { kind: "same", a: 1, b: 1, text: "a" },
      { kind: "del", a: 2, text: "b" },
      { kind: "add", b: 2, text: "c" },
      { kind: "add", b: 3, text: "d" },
      { kind: "same", a: 3, b: 4, text: "e" },
    ],
  );
  assert.deepEqual(
    numberRows(diffLines("a\nb", "a\nc")),
    diffLines("a\nb", "a\nc"),
    "already numbered rows come back as they are",
  );
});

test("Split draws the bands as they are, and pairs what stands between them", () => {
  const rows: DiffRow[] = [
    { kind: "same", a: 1, b: 1, text: "a" },
    { kind: "same", a: 2, b: 2, text: "x" },
    { kind: "same", a: 3, b: 3, text: "y" },
    { kind: "same", a: 4, b: 4, text: "z" },
    { kind: "same", a: 5, b: 5, text: "w" },
    { kind: "del", a: 6, text: "old" },
    { kind: "add", b: 6, text: "new" },
    { kind: "same", a: 7, b: 7, text: "b" },
  ];
  const shape = (items: ReturnType<typeof splitItems>) =>
    items.map((it) => (it.kind === "fold" ? `fold ${it.count}` : `${it.left?.text ?? "-"}|${it.right?.text ?? "-"}`));
  assert.deepEqual(shape(splitItems(collapseSame(rows, 1))), ["a|a", "fold 3", "w|w", "old|new", "b|b"]);
  assert.deepEqual(shape(splitItems(collapseSame(rows, 0))), ["fold 5", "old|new", "fold 1"]);
  // a band ends a run: a removed line before it and an added line after it are not paired
  const banded: DiffDisplayItem[] = [
    { kind: "row", row: { kind: "del", a: 1, text: "old" }, index: 0 },
    { kind: "fold", id: "f", count: 1, rows: [{ kind: "same", a: 2, b: 1, text: "kept" }] },
    { kind: "row", row: { kind: "add", b: 2, text: "new" }, index: 2 },
  ];
  assert.deepEqual(shape(splitItems(banded)), ["old|-", "fold 1", "-|new"]);
  // a band opened (its rows in place) pairs as the rows do
  assert.deepEqual(
    shape(
      splitItems(
        banded.flatMap((it) =>
          it.kind === "fold" ? it.rows.map((row, index) => ({ kind: "row" as const, row, index })) : [it],
        ),
      ),
    ),
    ["old|-", "kept|kept", "-|new"],
  );
});

test("the diff roles: teal for an added line, amber for a removed one, in both themes, never red", () => {
  const t = read("tokens.css");
  const esc = (s: string) => s.replace(/[.*+?^${}()|()[\]\\]/g, "\\$&");
  // one block for the selector that sets every one of `want`
  const has = (sel: string, want: string[]) => {
    const blocks = [...t.matchAll(new RegExp(`(?:^|\\n)${esc(sel)}\\s*\\{([^}]*)\\}`, "g"))].map((m) => m[1]);
    assert.ok(
      blocks.some((b) => want.every((w) => b.includes(w))),
      `${sel}: ${want.join(" ")}`,
    );
  };
  const light = [
    "--diff-add-bg: #e3f1ea;",
    "--diff-add-ink: #1c6b51;",
    "--diff-del-bg: #fbf0dd;",
    "--diff-del-ink: #7a5312;",
  ];
  const dark = [
    "--diff-add-bg: #16302a;",
    "--diff-add-ink: #93d6b9;",
    "--diff-del-bg: #33291a;",
    "--diff-del-ink: #e2b768;",
  ];
  for (const sel of [":root", ".theme-light"]) has(sel, light);
  for (const sel of [':root[data-theme="dark"]', ".theme-dark"]) has(sel, dark);
  // the stylesheet draws with those roles and the kit's own tokens, nothing else
  const c = read("diff/diff.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const v of ["--diff-add-bg", "--diff-add-ink", "--diff-del-bg", "--diff-del-ink", "--font-mono"])
    assert.match(c, new RegExp(`var\\(${v}\\)`), `${v} is used`);
  assert.doesNotMatch(c, /#[0-9a-f]{3,8}\b/i, "roles, never a raw colour");
  assert.doesNotMatch(c, /--danger|--signal/, "red is for what failed");
});

// ── DiffView, in jsdom ──
const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://localhost/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  Node: dom.window.Node,
  MutationObserver: dom.window.MutationObserver,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  KeyboardEvent: dom.window.KeyboardEvent,
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  CSS: { escape: (s: string) => s.replace(/[^\w-]/g, (c) => `\\${c}`) },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["addEventListener", "removeEventListener", "getComputedStyle"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/diff-test.mjs");
fs.mkdirSync(path.dirname(out), { recursive: true });
await build({
  stdin: {
    contents: 'export * from "./src/diff/index.ts";',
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
const { DiffView } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

/** DiffView with `props`; what is drawn, and ways to act on it. */
async function open(props: Record<string, unknown>) {
  const host = document.getElementById("r");
  assert.ok(host, "the page has a root to draw in");
  const root = createRoot(host);
  await act(async () => root.render(h(DiffView, props)));
  const $ = (s: string) => host.querySelector<HTMLElement>(s);
  const $$ = (s: string) => [...host.querySelectorAll<HTMLElement>(s)];
  const click = async (el: HTMLElement | null) => {
    assert.ok(el, "nothing to click");
    await act(async () => el.click());
  };
  const show = async (next: Record<string, unknown>) => act(async () => root.render(h(DiffView, next)));
  const close = () => act(async () => root.unmount());
  return { host, $, $$, click, show, close };
}
const cells = (r: { host: HTMLElement }) =>
  [...r.host.querySelectorAll<HTMLElement>(".pb-diff-row, .pb-diff-cell")].map((e) => {
    const n = [...e.querySelectorAll(".pb-diff-num")].map((x) => x.textContent);
    return `${e.className.replace(/pb-diff-(row|cell) /, "")} ${n.join(",")} ${e.querySelector(".pb-diff-text")?.textContent}`;
  });

test("Unified: each row with its number in both texts, the counts in the head, no switch to make for nothing", async () => {
  const r = await open({ before: "a\nb\nc", after: "a\nx\nc\ny", labels: { before: "Saved", after: "Now" } });
  assert.deepEqual(cells(r), ["same 1,1 a", "del 2, b", "add ,2 x", "same 3,3 c", "add ,4 y"]);
  assert.equal(r.$(".pb-diff-stats")?.textContent, "+2 -1");
  assert.equal(r.$(".pb-diff-caption")?.textContent, "Saved → Now");
  assert.deepEqual(
    r.$$(".seg button").map((b) => [b.textContent, b.getAttribute("aria-checked")]),
    [
      ["Unified", "true"],
      ["Split", "false"],
    ],
  );
  assert.equal(r.$(".pb-diff-body")?.className, "pb-diff-body unified wrap");
  await r.close();
});

test("a name stands first in the head, which stays with nothing changed", async () => {
  const r = await open({ name: "notes/swing-up.md", before: "a", after: "b" });
  assert.equal(r.$(".pb-diff-head")?.firstElementChild?.textContent, "notes/swing-up.md");
  await r.show({ name: "notes/swing-up.md", before: "a", after: "a" });
  assert.equal(r.$(".pb-diff-head")?.textContent, "notes/swing-up.md");
  assert.equal(r.$(".pb-diff-empty")?.textContent, "No changes");
  await r.show({ before: "a", after: "a" });
  assert.equal(r.$(".pb-diff-head"), null);
  await r.close();
});

test("the view switch: Split puts the two sides beside each other; an app can hold the view", async () => {
  const seen: string[] = [];
  const r = await open({ before: "a\nb\nc\nd", after: "a\nx\nc\ny", onModeChange: (m: string) => seen.push(m) });
  await r.click(r.$$(".seg button")[1]);
  assert.deepEqual(seen, ["split"]);
  assert.deepEqual(cells(r), [
    "same 1 a",
    "same 1 a",
    "del 2 b",
    "add 2 x",
    "same 3 c",
    "same 3 c",
    "del 4 d",
    "add 4 y",
  ]);
  assert.equal(r.$(".pb-diff-body")?.className, "pb-diff-body split wrap");
  // an app that holds the view: the switch says what it chose, and the app is told
  await r.show({
    before: "a\nb\nc\nd",
    after: "a\nx\nc\ny",
    mode: "unified",
    onModeChange: (m: string) => seen.push(m),
  });
  assert.equal(r.$(".pb-diff-body")?.className, "pb-diff-body unified wrap");
  await r.click(r.$$(".seg button")[1]);
  assert.deepEqual(seen, ["split", "split"]);
  assert.equal(r.$(".pb-diff-body")?.className, "pb-diff-body unified wrap", "the app's view stays");
  await r.close();
  // and one that starts in Split
  const s = await open({ before: "a", after: "b", defaultMode: "split" });
  assert.equal(s.$(".pb-diff-body")?.className, "pb-diff-body split wrap");
  await s.close();
});

test("a folded run opens where it stands, in either view", async () => {
  const before = ["a", ...lines(10), "old", "b"].join("\n"),
    after = ["a", ...lines(10), "new", "b"].join("\n");
  const r = await open({ before, after });
  assert.deepEqual(cells(r), [
    "same 1,1 a",
    "same 2,2 line 0",
    "same 3,3 line 1",
    "same 9,9 line 7",
    "same 10,10 line 8",
    "same 11,11 line 9",
    "del 12, old",
    "add ,12 new",
    "same 13,13 b",
  ]);
  const band = r.$(".pb-diff-fold");
  assert.equal(band?.textContent, "⋯5 unchanged lines");
  assert.equal(band?.getAttribute("aria-expanded"), "false");
  // Split: the band runs across both sides, the same rows on each
  await r.show({ before, after, mode: "split" });
  assert.equal(r.$(".pb-diff-fold")?.textContent, "⋯5 unchanged lines");
  assert.deepEqual(cells(r), [
    "same 1 a",
    "same 1 a",
    "same 2 line 0",
    "same 2 line 0",
    "same 3 line 1",
    "same 3 line 1",
    "same 9 line 7",
    "same 9 line 7",
    "same 10 line 8",
    "same 10 line 8",
    "same 11 line 9",
    "same 11 line 9",
    "del 12 old",
    "add 12 new",
    "same 13 b",
    "same 13 b",
  ]);
  // a click opens it where it stands: the band is gone, its rows are there, in the view it is in
  await r.click(r.$(".pb-diff-fold"));
  assert.equal(r.$(".pb-diff-fold"), null);
  assert.equal(cells(r).length, 26);
  assert.equal(cells(r)[8], "same 5 line 3");
  await r.show({ before, after });
  assert.equal(r.$(".pb-diff-fold"), null, "and it stays open in the other view");
  assert.equal(cells(r).length, 14);
  assert.deepEqual(cells(r).slice(3, 8), [
    "same 4,4 line 2",
    "same 5,5 line 3",
    "same 6,6 line 4",
    "same 7,7 line 5",
    "same 8,8 line 6",
  ]);
  assert.equal(cells(r)[11], "del 12, old");
  // the view is drawn again (a new array of rows each time): the band stays open
  await r.show({ rows: diffLines(before, after) });
  assert.equal(r.$(".pb-diff-fold"), null);
  // without folding, every row is there from the start; a wider context leaves fewer folded
  await r.show({ before, after, collapseUnchanged: false });
  assert.equal(r.$$(".pb-diff-row").length, 14);
  await r.show({ before, after, contextLines: 1 });
  assert.equal(r.$(".pb-diff-fold")?.textContent, "⋯9 unchanged lines");
  await r.show({ before, after, contextLines: 0 });
  assert.equal(r.$$(".pb-diff-fold").length, 2, "with no context each run is one band");
  await r.close();
});

test("nothing changed: one quiet line, and the app's own words for it", async () => {
  const r = await open({ before: "a\nb\nc", after: "a\nb\nc\n" });
  assert.equal(r.$(".pb-diff-empty")?.textContent, "No changes");
  assert.equal(r.$$(".pb-diff-row, .pb-diff-fold, .seg").length, 0);
  await r.show({ before: "", after: "" });
  assert.equal(r.$(".pb-diff-empty")?.textContent, "No changes");
  await r.show({ before: "a", after: "a", emptyText: "Same as the saved copy", className: "restore" });
  assert.equal(r.$(".pb-diff-empty")?.textContent, "Same as the saved copy");
  assert.equal(r.$(".pb-diff")?.className, "pb-diff restore is-empty");
  await r.close();
});

test("rows an app made itself: numbered here, drawn without a margin when asked, never wrapped when told", async () => {
  const rows: DiffRow[] = [
    { kind: "same", text: "def step(u, dt):" },
    { kind: "del", text: "    return u + dt" },
    { kind: "add", text: "    return u + dt * gain" },
    { kind: "same", text: "" },
  ];
  const r = await open({ rows, before: "ignored", after: "ignored" });
  assert.deepEqual(cells(r), [
    "same 1,1 def step(u, dt):",
    "del 2,     return u + dt",
    "add ,2     return u + dt * gain",
    "same 3,3  ",
  ]);
  assert.equal(r.$(".pb-diff-stats")?.textContent, "+1 -1");
  await r.show({ rows, lineNumbers: false, wrap: false, className: "tight" });
  assert.deepEqual(cells(r), [
    "same  def step(u, dt):",
    "del      return u + dt",
    "add      return u + dt * gain",
    "same   ",
  ]);
  assert.equal(r.$(".pb-diff-body")?.className, "pb-diff-body unified no-numbers");
  assert.equal(r.$(".pb-diff")?.className, "pb-diff tight");
  await r.close();
});

test("the kit's diff has no app's words in it", () => {
  for (const f of ["diff/DiffView.tsx", "diff/diffModel.ts", "diff/index.ts"])
    assert.doesNotMatch(read(f), /malachite|julix|hub|restore|version/i, f);
});
