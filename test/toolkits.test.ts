import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { cardTowards, shortRepo, toolkitGroups, toolkitState } from "../src/toolkits/toolkitsModel.ts";

test("a repository as a tag says it", () => {
  assert.equal(
    shortRepo("https://github.com/paperboatlab/simplicial-toolkit-control.git"),
    "github.com/paperboatlab/simplicial-toolkit-control",
  );
  assert.equal(shortRepo("git@github.com:paperboatlab/x.git"), "github.com/paperboatlab/x");
  assert.equal(shortRepo("https://example.org/tk/"), "example.org/tk");
});

test("the list's headings: a run of toolkits each, in their order", () => {
  const t = (name: string, group?: string) => ({ name, group });
  assert.deepEqual(
    toolkitGroups([t("base", "Built in"), t("math", "Built in"), t("control", "Not installed"), t("rig")]).map((r) => [
      r.group,
      r.toolkits.map((x) => x.name),
    ]),
    [
      ["Built in", ["base", "math"]],
      ["Not installed", ["control"]],
      [undefined, ["rig"]],
    ],
  );
  assert.deepEqual(toolkitGroups([t("a"), t("b")]).length, 1, "no groups: one run, no heading");
});

test("the pill: the work going on, else installed or available", () => {
  assert.equal(toolkitState({ installed: true }), "installed");
  assert.equal(toolkitState({ installed: false }), "available");
  assert.equal(toolkitState({ installed: false, busy: "installing" }), "installing");
});

test("the arrows in a grid of cards: across in order, up and down to the nearest row, nearest across", () => {
  // three across, two rows; the second row has two
  const box = (col: number, row: number) => ({
    left: col * 100,
    right: col * 100 + 90,
    top: row * 80,
    bottom: row * 80 + 70,
  });
  const grid = [box(0, 0), box(1, 0), box(2, 0), box(0, 1), box(1, 1)];
  assert.equal(cardTowards(grid, 1, "down"), 4);
  assert.equal(cardTowards(grid, 2, "down"), 4, "no card under it: the nearest across");
  assert.equal(cardTowards(grid, 3, "up"), 0);
  assert.equal(cardTowards(grid, 0, "up"), 0, "nothing above: stays");
  assert.equal(cardTowards(grid, 4, "right"), 4);
  assert.equal(cardTowards(grid, 0, "left"), 0);
  assert.equal(cardTowards(grid, 2, "right"), 3, "right runs on to the next row");
});

// the components, rendered to markup as an app bundles them (esbuild; Node can't read JSX)
const out = path.join(import.meta.dirname, "../node_modules/.cache/toolkits-test.mjs");
async function components() {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await build({
    stdin: {
      contents:
        'export * from "./src/toolkits/index.ts"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
  return import(pathToFileURL(out).href);
}

test("the list: rows under their headings, the picked one selected, a pill each", async () => {
  const { h, html, ToolkitList } = await components();
  const list = [
    { name: "base", kind: "base", installed: true, group: "Built in" },
    { name: "control", kind: "optional", installed: false, group: "Not installed" },
    { name: "opencv", kind: "optional", installed: false, busy: "installing", group: "Not installed" },
  ];
  const m: string = html(h(ToolkitList, { toolkits: list, selected: "control", onSelect: () => {} }));
  assert.match(m, /role="listbox" aria-label="Toolkits"/);
  assert.deepEqual(
    [...m.matchAll(/class="item-group">([^<]+)</g)].map((x) => x[1]),
    ["Built in", "Not installed"],
  );
  assert.match(m, /aria-selected="true"[^>]*data-toolkit="control"/);
  assert.match(m, /class="item-row tk-row absent"[^>]*data-toolkit="control"/, "not installed: the dashed mark");
  assert.deepEqual(
    [...m.matchAll(/class="pill (\w+)"/g)].map((x) => x[1]),
    ["idle", "plain", "working"],
  );
  const counts: string = html(
    h(ToolkitList, {
      toolkits: list.slice(0, 1),
      onSelect: () => {},
      sub: () => "24 blocks",
      end: () => h("small", null, "24"),
    }),
  );
  assert.match(counts, /<small>24 blocks<\/small>/);
  assert.doesNotMatch(counts, /class="pill/, "an app's end in place of the pill");
  const dense: string = html(
    h(ToolkitList, { dense: true, toolkits: list.slice(0, 1), onSelect: () => {}, sub: () => 0, end: () => null }),
  );
  assert.match(dense, /class="item-row tk-row dense"/);
  assert.match(dense, /<b>base<\/b><small>0<\/small><\/span><\/div>/, "a count of 0 is said, and no end");
});

test("a toolkit's own icon takes the mark's place, in a row and in the head", async () => {
  const { h, html, ToolkitList, ToolkitHead } = await components();
  const art = h("img", { src: "tk.svg", alt: "" });
  const row: string = html(
    h(ToolkitList, {
      toolkits: [
        { name: "mine", installed: false, art },
        { name: "plain", installed: true },
      ],
      onSelect: () => {},
    }),
  );
  assert.match(row, /class="item-mark absent art" aria-hidden="true"><img src="tk.svg" alt=""\/><\/span>/);
  assert.match(row, /class="item-mark"[^>]*><svg class="pb-icon/, "no art: the registry's icon");
  assert.match(
    html(h(ToolkitHead, { toolkit: { name: "mine", installed: true, art } })),
    /class="item-mark big art"[^>]*><img src="tk.svg"/,
  );
});

test("the head and the cards: version, short repository, licence, kind, the app's keys", async () => {
  const { h, html, ToolkitHead, ToolkitCard, ToolkitBlocks } = await components();
  const m: string = html(
    h(ToolkitHead, {
      toolkit: {
        name: "control",
        version: "0.1.2",
        repo: "https://github.com/paperboatlab/simplicial-toolkit-control.git",
        licence: "GPL-3.0",
        kind: "optional",
        installed: true,
      },
      actions: h("button", null, "Install"),
    }),
  );
  assert.match(m, /control<small>0\.1\.2<\/small>/);
  assert.deepEqual(
    [...m.matchAll(/class="tag">([^<]+)</g)].map((x) => x[1]),
    ["github.com/paperboatlab/simplicial-toolkit-control", "GPL-3.0", "optional"],
  );
  assert.match(m, /class="detail-end"><button>Install/);
  const card: string = html(
    h(ToolkitCard, { title: "Blocks", count: 2, foot: "Offline" }, h(ToolkitBlocks, { blocks: ["pid", "lqr"] })),
  );
  assert.match(card, /<b>Blocks<\/b><span class="detail-count">2<\/span>/);
  assert.match(card, /<code>pid<\/code><code>lqr<\/code>/);
  assert.match(card, /class="detail-card-foot">Offline/);
  assert.match(
    html(h(ToolkitCard, { title: "From the repository", text: "offline", failed: true })),
    /class="detail-text failed"/,
  );
});

test("a block card: name, kind, what it does, ports; the app's handlers on the card; the search counts while asked", async () => {
  const { h, html, BlockCard, BlockSection, BlockSearch } = await components();
  const m: string = html(
    h(
      BlockSection,
      { title: "Math", count: 2 },
      h(BlockCard, {
        name: "Gain",
        kind: "function",
        description: "Multiplies by k",
        ports: "u → y",
        note: "2 on the Flow",
        plate: "k",
        selected: true,
        draggable: true,
        "data-i": 0,
      }),
    ),
  );
  assert.match(m, /<h3 class="tk-section-head"><span class="group-label">Math<\/span><small>2<\/small>/);
  assert.match(m, /role="option" aria-selected="true" class="tk-block" draggable="true" data-i="0"/);
  assert.match(m, /<b>Gain<\/b><span class="tag">function<\/span>/);
  assert.match(m, /<p>Multiplies by k<\/p>/);
  assert.match(m, /<code>u → y<\/code><small>2 on the Flow<\/small>/);
  assert.doesNotMatch(html(h(BlockSearch, { value: "", onChange: () => {}, count: 3 })), /match/);
  assert.match(html(h(BlockSearch, { value: "g", onChange: () => {}, count: 1 })), /<small>1 match<\/small>/);
});

test("the list, head and cards are the kit's generic list/detail classes (paperboat-ui#158): any app's list takes them", async () => {
  const { h, html, ToolkitList, ToolkitHead, ToolkitCard } = await components();
  const m: string = html(
    h(ToolkitList, { toolkits: [{ name: "base", installed: true }], selected: "base", onSelect: () => {} }),
  );
  assert.match(m, /class="item-list tk-list" role="listbox"/);
  assert.match(m, /class="item-row tk-row"[^>]*role="option" aria-selected="true"/);
  assert.match(m, /<span class="item-row-name"><b>base<\/b>/);
  const head: string = html(h(ToolkitHead, { toolkit: { name: "base", version: "1.0", installed: true } }));
  assert.match(head, /class="detail-head tk-head"/);
  assert.match(head, /class="detail-head-text"/);
  assert.match(head, /class="detail-name tk-name">base<small>1\.0<\/small>/);
  assert.match(head, /class="detail-tags"/);
  assert.match(
    html(h(ToolkitCard, { title: "About", text: "x" })),
    /<section class="detail-card tk-card"[^>]*><div class="detail-card-head"><b>About<\/b>/,
  );
  const fs = await import("node:fs");
  const read = (f: string) =>
    fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const ui = read("ui.css"),
    tk = read("toolkits/toolkits.css");
  for (const c of [
    "item-list",
    "item-group",
    "item-row",
    "item-row-name",
    "item-mark",
    "detail-head",
    "detail-name",
    "detail-tags",
    "detail-end",
    "detail-card",
    "detail-card-head",
    "detail-card-foot",
    "detail-count",
    "detail-text",
  ])
    assert.match(ui, new RegExp(`\\.${c}[\\s,{.:\\[]`), `ui.css draws .${c}`);
  assert.doesNotMatch(
    tk,
    /\.tk-(list|group|row|mark|head|name|tags|end|card|count|text)\b/,
    "toolkits.css keeps only what is the toolkits' own",
  );
});
