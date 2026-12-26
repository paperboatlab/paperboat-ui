// Malachite reader's parts (paperboat-ui#300; the approved mockup malachite-reader-4ed7). The pure half: the reading
// order, previous and next, the crumbs, "page 9 of 17" and "not in the contents", the chapters open on arrival, the
// lockup, the heading On this page marks, and when On this page fits. Then the frame in jsdom, at a width given: the
// default bar and the hub's own, the contents (a chapter's caret, Other pages listed or left out), previous and next,
// the foot, and the narrow fit (the contents folded at 480 px, Ctrl B laying them over the page, a page chosen there
// folding them again). The browser test (readerBrowser.test.ts) measures it in Chromium.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import {
  activeHeading,
  countWords,
  findPage,
  GUIDE_SCOPES,
  guideName,
  guideSearch,
  lockupOf,
  openFor,
  outlineFits,
  pageWords,
  placeOf,
  readingOrder,
  trailTo,
  unreleasedOf,
  versionOf,
} from "../src/reader/readerModel.ts";
import { GUIDE, GUIDES, OTHER_PAGES, VERSIONS, WIRING_HEADINGS } from "./fixtures/readerGuide.ts";

test("the reading order walks the contents depth first from the start note", () => {
  const order = readingOrder(GUIDE.root).map((e) => e.title);
  assert.equal(order.length, 17);
  assert.deepEqual(order.slice(0, 6), [
    "Simplicial user guide",
    "Getting started",
    "Installing Simplicial",
    "The window",
    "Your first station",
    "Stations",
  ]);
  assert.equal(order[8], "Wiring a station");
  assert.deepEqual(order.slice(-3), ["Your own toolkit", "The manifest", "Blocks of your own"]);
});

test("a page's place: previous and next in reading order, crumbs, page 9 of 17", () => {
  const p = placeOf(GUIDE, "stations/wiring");
  assert.equal(p.page?.title, "Wiring a station");
  assert.equal(p.at, 8);
  assert.equal(pageWords(p.at, p.count), "page 9 of 17");
  assert.equal(p.prev?.title, "Placing blocks");
  assert.equal(p.next?.title, "Running and stopping");
  assert.deepEqual(
    p.crumbs.map((c) => c.title),
    ["Simplicial user guide", "Stations", "Wiring a station"],
  );
  // a chapter's last page leads into the next chapter, through its index note
  assert.equal(placeOf(GUIDE, "stations/reading-a-scope").next?.title, "Toolkits");
  // the ends
  const first = placeOf(GUIDE, "index"),
    last = placeOf(GUIDE, "toolkits/own/blocks");
  assert.equal(first.prev, undefined);
  assert.equal(first.next?.title, "Getting started");
  assert.equal(last.next, undefined);
  assert.equal(pageWords(last.at, last.count), "page 17 of 17");
});

test("a page aside isn't one of the row: its chapter's place and neighbours, the count unchanged", () => {
  const message = { id: "messages/one", title: "A message", aside: true };
  const root = {
    ...GUIDE.root,
    kids: GUIDE.root.kids?.map((k) => (k.id === "stations" ? { ...k, kids: [...(k.kids ?? []), message] } : k)),
  };
  const contents = { ...GUIDE, root };
  const chapter = placeOf(GUIDE, "stations"),
    p = placeOf(contents, message.id);
  assert.equal(p.page?.title, "A message");
  assert.equal(pageWords(p.at, p.count), pageWords(chapter.at, chapter.count));
  assert.equal(p.prev?.id, chapter.prev?.id);
  assert.equal(p.next?.id, chapter.next?.id);
  assert.deepEqual(
    p.crumbs.map((c) => c.title),
    ["Simplicial user guide", "Stations", "A message"],
  );
  assert.equal(findPage(contents, message.id), message);
  // the pages of the row count and lead as before
  assert.deepEqual(
    readingOrder(contents.root).map((e) => e.id),
    readingOrder(GUIDE.root).map((e) => e.id),
  );
});

test("an Other page: no previous or next, its own title as crumbs, not in the contents", () => {
  const p = placeOf(GUIDE, "stations/old-wiring-notes");
  assert.equal(p.at, -1);
  assert.equal(p.prev, undefined);
  assert.equal(p.next, undefined);
  assert.deepEqual(
    p.crumbs.map((c) => c.title),
    ["Old wiring notes"],
  );
  assert.equal(pageWords(p.at, p.count), "not in the contents");
  assert.equal(findPage(GUIDE, "glossary")?.title, "Glossary");
  // a page no one knows
  assert.deepEqual(placeOf(GUIDE, "nowhere").crumbs, []);
  assert.deepEqual(trailTo(GUIDE.root, "nowhere"), []);
});

test("arriving at a page opens the chapters and sections it is in", () => {
  assert.deepEqual([...openFor(GUIDE.root, "toolkits/own/manifest")], ["toolkits", "toolkits/own"]);
  assert.deepEqual([...openFor(GUIDE.root, "stations")], ["stations"]);
  assert.deepEqual([...openFor(GUIDE.root, "index")], []);
  assert.deepEqual([...openFor(GUIDE.root, "glossary")], []);
  assert.equal(countWords(17), "17 pages");
  assert.equal(countWords(1), "1 page");
});

test("the lockup: Malachite reader with the hub in the well, or the hub's own title and icon", () => {
  assert.deepEqual(lockupOf({ hub: "Simplicial user guide" }), { kind: "default", hub: "Simplicial user guide" });
  assert.deepEqual(lockupOf({ hub: "Guide", title: "  " }), { kind: "default", hub: "Guide" }, "empty is the default");
  assert.deepEqual(lockupOf({ hub: "Guide", title: "Simplicial user guide", icon: "assets/s.png" }), {
    kind: "own",
    title: "Simplicial user guide",
    icon: "assets/s.png",
  });
  assert.deepEqual(lockupOf({ hub: "Guide", title: "Own", icon: "" }), { kind: "own", title: "Own", icon: undefined });
});

test("On this page marks the heading that has reached the top, the last at the foot", () => {
  const tops = [100, 600, 1200];
  assert.equal(activeHeading([], 0), -1);
  assert.equal(activeHeading(tops, 0), 0);
  assert.equal(activeHeading(tops, 580), 1);
  assert.equal(activeHeading(tops, 1300), 2);
  assert.equal(activeHeading(tops, 700, { end: true }), 2);
});

test("On this page goes first in a narrow window", () => {
  assert.equal(outlineFits(1280), true);
  assert.equal(outlineFits(900), true);
  assert.equal(outlineFits(860), false);
  assert.equal(outlineFits(480), false);
});

// ── the docs site (paperboat-ui#330): versions, the Unreleased line, search across guides ──
test("the version shown, and the Unreleased line only on an unreleased one, going to the newest release", () => {
  const docs = { guides: GUIDES, guide: "simplicial", versions: VERSIONS, version: "next" };
  assert.equal(versionOf(docs)?.id, "next");
  assert.deepEqual(unreleasedOf(docs, "Simplicial user guide"), { name: "Simplicial", released: VERSIONS[1] });
  assert.equal(unreleasedOf({ ...docs, version: "0.4.0" }, "x"), null);
  assert.equal(unreleasedOf({ ...docs, version: "0.3.1" }, "x"), null);
  // no guides: the hub's name; only next listed: no release to go to
  assert.deepEqual(unreleasedOf({ versions: [VERSIONS[0]], version: "next" }, "Julix"), {
    name: "Julix",
    released: undefined,
  });
  assert.equal(unreleasedOf(undefined, "x"), null);
  assert.equal(guideName(docs, "x"), "Simplicial");
  assert.equal(guideName({}, "x"), "x");
});

test("search across guides: this guide's results first in their groups, then the others' by guide", () => {
  const run = () => {};
  const own = [
    { id: "stations/wiring", label: "Wiring a station", group: "Pages", run },
    { id: "stations/wiring#0", label: "Ports and what they carry", group: "Headings", run },
  ];
  const others = OTHER_PAGES.map(([guide, id, label, detail]) => ({ guide, id, label, detail, run }));
  others.push({ guide: "simplicial", id: "x", label: "This guide again", detail: "", run });
  others.push({ guide: "gone", id: "y", label: "A guide not listed", detail: "", run });
  const items = guideSearch(own, others, { guides: GUIDES, guide: "simplicial", name: "Simplicial", version: "0.4.0" });
  assert.deepEqual(
    items.map((i) => [i.group, i.label, i.groupMeta ?? "", i.scope ?? ""]),
    [
      ["Simplicial · Pages", "Wiring a station", "0.4.0", "This guide"],
      ["Simplicial · Headings", "Ports and what they carry", "0.4.0", "This guide"],
      ["Paperboat", "Wires between apps", "0.3.0", ""],
      ["Malachite", "A station's flow in a note", "1.0.0", ""],
      ["Julix", "Signals from a station", "0.3.0", ""],
      ["Articula", "Building a document", "0.2.1", ""],
      ["Developers' guide", "Wire routing", "next", ""],
      ["gone", "A guide not listed", "", ""],
    ],
  );
  // each other guide's result names its guide (for its mark), its id kept apart from this guide's
  assert.equal(items[2].guide, "paperboat");
  assert.equal(items[2].id, "paperboat:with-other-apps/wires");
  assert.deepEqual(GUIDE_SCOPES, ["All guides", "This guide"]);
});

// ── the frame, in jsdom ──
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
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener", "getComputedStyle"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/reader-test.mjs");
await build({
  stdin: {
    contents: 'export * from "./src/reader/index.ts";',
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
const { Reader } = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

/** The reader on the guide at `width`, going where it is told; `props` more of Reader's. */
async function open(width: number, props: Record<string, unknown> = {}, start = "stations/wiring") {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  const went: string[] = [];
  function Host() {
    const [cur, setCur] = useState(start);
    return h(
      Reader,
      {
        contents: GUIDE,
        current: cur,
        onGo: (id: string) => {
          went.push(id);
          setCur(id);
        },
        hub: "Simplicial user guide",
        headings: cur === "stations/wiring" ? WIRING_HEADINGS : [],
        width,
        windowKeys: false,
        ...props,
      },
      h("h1", null, "page"),
    );
  }
  await act(async () => root.render(h(Host)));
  const $ = (s: string) => host.querySelector<HTMLElement>(s);
  const $$ = (s: string) => [...host.querySelectorAll<HTMLElement>(s)];
  const click = async (el: HTMLElement | null) => {
    assert.ok(el, "nothing to click");
    await act(async () => el.click());
  };
  const ctrlB = () =>
    act(async () => {
      window.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "b", ctrlKey: true, bubbles: true }));
    });
  const close = () => act(async () => root.unmount());
  return { host, $, $$, click, ctrlB, went, close };
}

test("the default bar: Malachite reader, the hub in a read-only well, Search and Contents", async () => {
  let searched = 0;
  const r = await open(1280, { onSearch: () => searched++ });
  assert.equal(r.$(".pb-reader-bar .wm")?.firstChild?.textContent, "Malachite");
  assert.equal(r.$(".pb-reader-bar .wm small")?.textContent, "reader");
  const well = r.$(".pb-reader-bar .ws-well");
  assert.equal(well?.getAttribute("aria-disabled"), "true");
  assert.equal(well?.textContent, "Simplicial user guide");
  await r.click(r.$(".pb-reader-search"));
  assert.equal(searched, 1);
  assert.equal(r.$(".pb-reader-contents-key")?.getAttribute("aria-pressed"), "true");
  // nothing that edits: no text field, no editable element
  assert.equal(r.$$("input, textarea, [contenteditable]").length, 0);
  await r.close();
});

test("the hub's own bar: its title and icon, no well; no Search key without search", async () => {
  const r = await open(1280, { title: "Simplicial user guide", icon: "assets/simplicial.png" });
  assert.equal(r.$(".pb-reader-bar .wm")?.textContent, "Simplicial user guide");
  assert.equal(r.$(".pb-reader-icon")?.getAttribute("src"), "assets/simplicial.png");
  assert.equal(r.$(".ws-well"), null);
  assert.equal(r.$(".pb-reader-search"), null);
  await r.close();
});

test("the hub's own links: an icon each after Contents, named by their title; a wrong icon or address is left out", async () => {
  const links = [
    { title: "Lab site", icon: "github", url: "https://example.org/lab" },
    { title: "Write to us", icon: "comment", url: "mailto:lab@example.org" },
    { title: "No such icon", icon: "toString", url: "https://example.org/a" },
    { title: "A script", icon: "github", url: "javascript:alert(1)" },
    { title: "A file here", icon: "github", url: "/etc/hosts" },
  ];
  const r = await open(1280, { onSearch: () => {}, links });
  const keys = r.$$(".pb-reader-bar .bend > *");
  assert.deepEqual(
    keys.map((k) => k.getAttribute("aria-label") ?? k.querySelector(".bar-label")?.textContent),
    ["Search", "Contents", "Lab site", "Write to us"],
  );
  const [site, mail] = keys.slice(2);
  assert.equal(site.textContent, "", "its icon alone");
  assert.ok(site.querySelector("svg.pb-icon"));
  assert.deepEqual(
    ["href", "title", "target", "rel"].map((k) => site.getAttribute(k)),
    ["https://example.org/lab", "Lab site", "_blank", "noreferrer"],
  );
  assert.equal(mail.getAttribute("href"), "mailto:lab@example.org");
  assert.equal(mail.hasAttribute("target"), false, "a letter opens no tab");
  await r.close();
  const none = await open(1280);
  assert.equal(none.$(".pb-reader-link"), null);
  await none.close();
});

test("the hub's accent is on the reader's frame, and nothing of it without one", async () => {
  const r = await open(1280, { accent: "purple" });
  assert.equal(r.$(".pb-reader")?.dataset.accent, "purple");
  await r.close();
  const none = await open(1280);
  assert.equal(none.$(".pb-reader")?.hasAttribute("data-accent"), false);
  assert.equal(document.documentElement.hasAttribute("data-accent"), false, "the page keeps its own");
  await none.close();
});

test("the contents: Introduction, the chapters, the page shown, Other pages apart", async () => {
  const r = await open(1280);
  const names = () => r.$$(".pb-reader-toc .file-row .nm").map((e) => e.textContent);
  assert.deepEqual(names(), [
    "Introduction",
    "Getting started",
    "Stations",
    "What a station is",
    "Placing blocks",
    "Wiring a station",
    "Running and stopping",
    "Reading a Scope",
    "Toolkits",
    "Glossary",
    "Old wiring notes",
    "Release notes (draft)",
  ]);
  assert.equal(r.$(".pb-reader-toc [aria-current=page]")?.textContent, "Wiring a station");
  assert.equal(r.$(".pb-reader-contents .panel-head small")?.textContent, "17 pages");
  assert.equal(r.$$(".pb-reader-toc .file-row.off").length, 3, "Other pages in muted ink");
  // a chapter's caret folds and unfolds it without going there
  const toolkits = r.$$(".pb-reader-toc button.caret").find((b) => b.getAttribute("aria-label") === "Unfold Toolkits");
  await r.click(toolkits!);
  assert.ok(names().includes("Toolkits you have"));
  assert.deepEqual(r.went, []);
  // a row goes to its page
  await r.click(r.$$(".pb-reader-toc .nm").find((b) => b.textContent === "Glossary")!);
  assert.deepEqual(r.went, ["glossary"]);
  assert.equal(r.$(".pb-reader-foot")?.textContent, "glossary.mdnot in the contents");
  assert.equal(r.$(".pb-reader-pn"), null, "an Other page has no previous or next");
  await r.close();
});

test("the docs site's bar: the guides' key, the version key, the Unreleased line, the version in the foot", async () => {
  const picked: string[] = [];
  const docs = {
    guides: GUIDES,
    guide: "simplicial",
    onGuide: (id: string) => picked.push(`guide ${id}`),
    versions: VERSIONS,
    version: "next",
    onVersion: (id: string) => picked.push(`version ${id}`),
  };
  const r = await open(1280, { title: "Simplicial", docs });
  assert.equal(r.$(".pb-reader-guides .wm")?.textContent, "Simplicial");
  assert.equal(r.$(".pb-reader-guides")?.getAttribute("aria-haspopup"), "menu");
  assert.equal(r.$(".pb-reader-version .pick-label")?.textContent, "next");
  assert.ok(r.$(".pb-reader")?.classList.contains("has-banner"));
  assert.match(
    r.$(".pb-reader-unreleased")?.textContent ?? "",
    /^Unreleased\. These docs follow Simplicial's main branch/,
  );
  assert.match(r.$(".pb-reader-foot")?.textContent ?? "", /next · page 9 of 17$/);
  await r.click(r.$(".pb-reader-unreleased .key"));
  assert.deepEqual(picked, ["version 0.4.0"]);
  await r.close();
  // a release: no line; no docs at all: no keys, the foot as before
  const rel = await open(1280, { title: "Simplicial", docs: { ...docs, version: "0.4.0" } });
  assert.equal(rel.$(".pb-reader-unreleased"), null);
  assert.equal(rel.$(".pb-reader-version .pick-label")?.textContent, "0.4.0");
  await rel.close();
  const none = await open(1280);
  assert.equal(none.$(".pb-reader-version"), null);
  assert.equal(none.$(".pb-reader-guides"), null);
  assert.equal(none.$(".pb-reader-foot")?.textContent, "stations/wiring.mdpage 9 of 17");
  await none.close();
});

test("Other pages hidden by the hub: not listed", async () => {
  const r = await open(1280, { contents: { root: GUIDE.root } });
  assert.equal(r.$(".pb-reader-other"), null);
  await r.close();
});

test("the page frame: crumbs, read only, previous and next, the foot", async () => {
  const r = await open(1280);
  assert.equal(r.$(".pb-reader-trail")?.textContent, "Simplicial user guide / Stations / Wiring a station");
  assert.equal(r.$(".pb-reader-crumbs .tag")?.textContent, "read only");
  assert.equal(r.$(".pb-reader-foot")?.textContent, "stations/wiring.mdpage 9 of 17");
  assert.equal(r.$(".pb-reader-pn .pv b")?.textContent, "Placing blocks");
  assert.equal(r.$(".pb-reader-pn .nx b")?.textContent, "Running and stopping");
  await r.click(r.$(".pb-reader-pn .nx"));
  assert.equal(r.$(".pb-reader-foot")?.textContent, "stations/running.mdpage 10 of 17");
  // a crumb goes to its chapter
  await r.click(r.$$(".pb-reader-trail button").find((b) => b.textContent === "Stations")!);
  assert.deepEqual(r.went, ["stations/running", "stations"]);
  // On this page, wide, for a page with headings
  await r.click(r.$(".pb-reader-pn .nx"));
  await r.click(r.$(".pb-reader-pn .nx"));
  await r.click(r.$(".pb-reader-pn .nx"));
  assert.equal(r.$(".pb-reader-foot")?.textContent, "stations/wiring.mdpage 9 of 17");
  assert.deepEqual(
    r.$$(".pb-reader-outline button").map((b) => b.textContent),
    WIRING_HEADINGS.map((x) => x.text),
  );
  await r.close();
});

test("wide: Ctrl B hides the contents to their slim bar and shows them again", async () => {
  const r = await open(1280);
  const panel = () => r.$(".pb-reader-contents")!;
  assert.ok(!panel().classList.contains("hidden"));
  await r.ctrlB();
  assert.ok(panel().classList.contains("hidden"));
  assert.ok(!panel().classList.contains("overlay"));
  assert.equal(r.$(".pb-reader-contents-key")?.getAttribute("aria-pressed"), "false");
  await r.ctrlB();
  assert.ok(!panel().classList.contains("hidden"));
  await r.close();
});

test('keysOn "frame": Ctrl B only from inside the reader (an element on another site\'s page)', async () => {
  const r = await open(1280, { keysOn: "frame" });
  const panel = () => r.$(".pb-reader-contents")!;
  await r.ctrlB(); // from the page around it: not the reader's
  assert.ok(!panel().classList.contains("hidden"));
  await act(async () => {
    r.$(".pb-reader-body")!.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "b", ctrlKey: true, bubbles: true }),
    );
  });
  assert.ok(panel().classList.contains("hidden"));
  await r.close();
});

test("480 px: the contents fold to their slim bar; Ctrl B lays them over the page, a page chosen folds them", async () => {
  const r = await open(480);
  const panel = () => r.$(".pb-reader-contents")!;
  assert.ok(panel().classList.contains("hidden"), "folded");
  assert.equal(r.$(".pb-reader-onpage"), null, "On this page goes");
  assert.equal(r.$(".pb-reader-contents-key")?.getAttribute("aria-pressed"), "false");
  await r.ctrlB();
  assert.ok(panel().classList.contains("overlay"), "over the page");
  assert.equal(r.$(".pb-reader-contents-key")?.getAttribute("aria-pressed"), "true");
  await r.click(r.$$(".pb-reader-toc .nm").find((b) => b.textContent === "Placing blocks")!);
  assert.deepEqual(r.went, ["stations/placing"]);
  assert.ok(panel().classList.contains("hidden"));
  assert.ok(!panel().classList.contains("overlay"), "folded again");
  // the slim bar opens them over the page too, and the key puts them away
  await r.click(r.$(".pb-reader-contents .panel-slim"));
  assert.ok(panel().classList.contains("overlay"));
  await r.click(r.$(".pb-reader-contents-key"));
  assert.ok(!panel().classList.contains("overlay"));
  await r.close();
});
