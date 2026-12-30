// The run notch's parts (paperboat-ui#157), which Articula, Julix and Simplicial each wrote: the key at rest as data
// (NotchPeek), NotchSep, NotchTime, NotchChip, the turning ring, and what a narrow notch drops.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { NOTCH_SPIN_RING, notchDrops } from "../src/runtimes/notchModel.ts";

const out = path.join(import.meta.dirname, "../node_modules/.cache/notch-parts-test.mjs");
await build({
  stdin: {
    contents:
      'export { NotchChip, NotchKey, NotchRider, NotchSep, NotchTime, NotchWell } from "./src/runtimes/Notch.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
const { h, html, NotchChip, NotchKey, NotchRider, NotchSep, NotchTime, NotchWell } = await import(
  pathToFileURL(out).href
);

test("a narrow notch drops as few of its parts as let it fit, the least needed first; none fit: all go", () => {
  const drops = ["wide", "words", "tight"];
  const tried: string[][] = [];
  // a room that holds the content once the wide parts and the words are gone
  assert.deepEqual(
    notchDrops(drops, (d) => (tried.push(d), d.length >= 2)),
    ["wide", "words"],
  );
  assert.deepEqual(tried, [[], ["wide"], ["wide", "words"]]);
  assert.deepEqual(
    notchDrops(drops, () => true),
    [],
  );
  assert.deepEqual(
    notchDrops(drops, () => false),
    drops,
  );
  assert.deepEqual(
    notchDrops([], () => false),
    [],
  );
});

test("the key at rest as data draws as the apps drew it: a glyph or a ring, the grabber, the words and a muted unit", () => {
  // Simplicial running: a ring and a grabber that fill, the time and its unit
  assert.equal(
    html(h(NotchKey, { ring: 0.4, progress: 0.4, tone: "accent", text: "2.4", unit: "s" })),
    '<span class="notch-key"><span class="notch-ring" style="--notch-p:40%"></span><span class="notch-grab"><i style="width:40%"></i></span><span class="notch-text">2.4<i> s</i></span></span>',
  );
  // Julix failed at a line: danger, an icon, no grabber
  const failed: string = html(h(NotchKey, { icon: "error", tone: "danger", text: "line", unit: "12" }));
  assert.match(failed, /^<span class="notch-key danger"><svg/);
  assert.match(failed, /<span class="notch-text">line<i> 12<\/i><\/span><\/span>$/);
  assert.doesNotMatch(failed, /notch-grab/);
  // no unit: the words alone; children still work as before
  assert.match(html(h(NotchKey, { icon: "check", text: "balanced" })), /<span class="notch-text">balanced<\/span>/);
  assert.match(
    html(h(NotchKey, { icon: "play", progress: 0 }, "Run")),
    /<span class="notch-grab"><i style="width:0%"><\/i><\/span><span class="notch-text">Run<\/span>/,
  );
  assert.doesNotMatch(html(h(NotchKey, { icon: "play", progress: null, text: "Run" })), /notch-grab/);
});

test("a key that is busy with no known end turns its ring: a part of it, or its own (Articula's checking, building)", () => {
  assert.equal(
    html(h(NotchKey, { spin: true, text: "checking" })),
    `<span class="notch-key spin"><span class="notch-ring" style="--notch-p:${NOTCH_SPIN_RING * 100}%"></span><span class="notch-text">checking</span></span>`,
  );
  assert.match(
    html(h(NotchKey, { spin: true, ring: 1, icon: "check", text: "3.1", unit: "s" })),
    /^<span class="notch-key spin"><span class="notch-ring" style="--notch-p:100%"><\/span>/,
  );
  const css = readFileSync(new URL("../src/theme/parts.css", import.meta.url), "utf8");
  assert.match(css, /\.notch-key\.spin \.notch-ring \{ animation: notch-spin 1s linear infinite; \}/);
  // still with reduced motion
  assert.match(css, /prefers-reduced-motion: reduce\) \{[^\n]*\.notch-key\.spin \.notch-ring \{ animation: none; \}/);
});

test("the open notch's parts: a hairline, a time with its muted unit, a quiet mono text key", () => {
  assert.equal(html(h(NotchSep, {})), '<i class="sep" aria-hidden="true"></i>');
  assert.equal(html(h(NotchSep, { className: "rn-wide" })), '<i class="sep rn-wide" aria-hidden="true"></i>');
  assert.equal(
    html(h(NotchTime, { value: "2.4", unit: "/ 10 s" })),
    '<span class="notch-time">2.4 <i>/ 10 s</i></span>',
  );
  assert.equal(
    html(h(NotchTime, { className: "rn-wide" }, "last run ", "3.1", h("i", null, " s"))),
    '<span class="notch-time rn-wide">last run 3.1<i> s</i></span>',
  );
  assert.equal(
    html(h(NotchTime, { value: "3.1", unit: "s" }, h("i", { className: "rn-wide" }, " · a.jl"))),
    '<span class="notch-time">3.1 <i>s</i><i class="rn-wide"> · a.jl</i></span>',
  );
  assert.equal(
    html(h(NotchChip, { title: "Run settings", onClick: () => {} }, "RK45 · dt 0.01 s")),
    '<button type="button" class="notch-chip" title="Run settings">RK45 · dt 0.01 s</button>',
  );
  assert.equal(
    html(h(NotchChip, { className: "rn-rt", disabled: true }, "julia")),
    '<button type="button" class="notch-chip rn-rt" disabled="">julia</button>',
  );
  const css = readFileSync(new URL("../src/theme/parts.css", import.meta.url), "utf8");
  for (const rule of [
    ".notch-time {",
    ".notch-time i {",
    ".notch-chip {",
    ".notch-chip:hover:not(:disabled) {",
    ".notch-chip:focus-visible {",
  ])
    assert.ok(css.includes(rule), rule);
});

test("Notch takes the key at rest as data, drops a narrow room's parts in turn, and the kit exports the parts", () => {
  const src = readFileSync(new URL("../src/runtimes/Notch.tsx", import.meta.url), "utf8");
  assert.match(src, /isPeek\(peek\) \? <NotchKey \{\.\.\.peek\} \/> : peek/);
  assert.match(src, /notchDrops\(drops,/);
  // a room that narrows (960 px at 125 %): the centring margin of the wider shape before must not squeeze the content,
  // or its squeezed box would set the next shape and it would never come back (julix's notch e2e)
  assert.match(
    readFileSync(new URL("../src/theme/parts.css", import.meta.url), "utf8"),
    /\.notch-content \{ box-sizing: border-box; flex: none;/,
  );
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  for (const name of [
    "NotchSep",
    "NotchTime",
    "NotchChip",
    "NotchWell",
    "type NotchWellState",
    "useTicker",
    "type NotchPeek",
    "notchDrops",
  ])
    assert.ok(index.includes(name), name);
});

test("somebody else's run says whose: their disc leads the key and rides the open notch's line", () => {
  const owner = { name: "Ada", color: 2, label: "Ada’s run" };
  const key: string = html(h(NotchKey, { owner, progress: 0.4, text: "2.4", unit: "s" }));
  assert.match(key, /^<span class="notch-key"><span class="pb-person here small" style="--person:var\(--person-2\)"/);
  assert.match(key, /aria-label="Ada’s run" title="Ada’s run">A<\/span><span class="notch-grab">/);

  const line = h("i", { className: "done" });
  const ridden: string = html(h(NotchRider, { owner: { ...owner, state: "lost" }, at: 0.4, children: line }));
  assert.match(
    ridden,
    /^<span class="pb-notch-rider owned"><i class="done"><\/i><span class="pb-notch-head" style="left:40%"><span class="pb-person lost small"/,
  );
  // nobody's but the reader's: the line as it was
  assert.equal(
    html(h(NotchRider, { at: 0.4, children: line })),
    '<span class="pb-notch-rider"><i class="done"></i></span>',
  );
});

test("the thing a run goes to, in one well: its name as a key, its state with a dot, its key, a line while it is busy", () => {
  assert.equal(
    html(h(NotchWell, { name: "Uno R3", state: "ready", says: "Ready" }, h("button", null, "Upload"))),
    '<span class="pb-notch-well is-ready"><span class="pb-notch-well-thing"><b class="pb-notch-well-name">Uno R3</b></span><span class="pb-notch-well-says"><i class="pb-notch-well-dot" aria-hidden="true"></i>Ready</span><button>Upload</button></span>',
  );
  const busy: string = html(
    h(NotchWell, { name: "Uno R3", state: "busy", says: "Building", progress: 0.58, title: "Uno", onOpen: () => {} }),
  );
  assert.match(busy, /<button type="button" class="pb-notch-well-thing" title="Uno">/);
  assert.match(busy, /<span class="pb-notch-well-line" aria-hidden="true"><i style="width:58%"><\/i><\/span><\/span>$/);
  // what the name opens over the notch: said on the name, and the notch stays open for it
  const open: string = html(
    h(NotchWell, { name: "Uno R3", state: "ready", says: "Ready", expanded: true, onOpen: () => {} }),
  );
  assert.match(open, /<button type="button" class="pb-notch-well-thing" aria-expanded="true">/);
});
