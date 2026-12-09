// The F1 docs panel's pure half and F1 through it (paperboat-ui#301): a help id's place in the export's help.json, a
// page's address, the reader's message, the panel's state (shown, hidden, sent somewhere, a link followed inside), the
// export's files read once and tried again after a failure; F1 with a docs export (the id's page in the panel, the
// browser for an id no note documents or when help.json can't be read, the panel shown and hidden with no id) and
// without one (today's way); appDocs' `reader`; the foot's words; `block` as a help id's kind.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { appDocs } from "../src/help/appDocs.ts";
import {
  READER_PAGE,
  docsPanel,
  helpPlace,
  pageFromMessage,
  pageUrl,
  type DocsReader,
} from "../src/help/docsPanelModel.ts";
import { HELP_ID, helpAtFocus } from "../src/help/helpModel.ts";
import { helpIdProblems } from "../src/export/docs.ts";
import { docsFoot } from "../src/reader/readerModel.ts";
import { CONTENTS_JSON, EXPORT_FILES, HELP_JSON } from "./fixtures/docsExport.ts";

test("a help id's place in help.json: a page, or a page and its heading; none for an id no note documents", () => {
  assert.deepEqual(helpPlace(HELP_JSON, "simplicial.block.lag"), { page: "stations/wiring", heading: "lag" });
  assert.deepEqual(helpPlace(HELP_JSON, "simplicial.panel.canvas"), { page: "stations/placing" });
  assert.equal(helpPlace(HELP_JSON, "simplicial.block.scope"), null);
  assert.equal(helpPlace(null, "simplicial.block.lag"), null);
  const odd = { schema: "malachite-reader-help/1", help: { a: "#x", b: "p#", c: 3 as unknown as string } } as const;
  assert.equal(helpPlace(odd, "a"), null);
  assert.deepEqual(helpPlace(odd, "b"), { page: "p" });
  assert.equal(helpPlace(odd, "c"), null);
});

test("a page's address in the export: in the panel ?embed&bare, the heading as its hash", () => {
  assert.equal(
    pageUrl("/docs/", { page: "stations/wiring", heading: "lag" }, true),
    "/docs/stations/wiring.html?embed&bare#lag",
  );
  assert.equal(pageUrl("/docs/", { page: "index" }, false), "/docs/index.html");
  assert.equal(pageUrl("/docs/", { page: "a b/c" }, false), "/docs/a%20b/c.html");
  assert.equal(docsPanel("/docs").url({ page: "index" }, true), "/docs/index.html?embed&bare", "a base without its /");
});

test("the reader's message: the page it shows, nothing for any other message", () => {
  assert.equal(pageFromMessage({ type: READER_PAGE, page: "stations/wiring" }), "stations/wiring");
  assert.equal(pageFromMessage({ type: READER_PAGE, page: "" }), null);
  assert.equal(pageFromMessage({ type: "other", page: "x" }), null);
  assert.equal(pageFromMessage("x"), null);
  assert.equal(pageFromMessage(null), null);
});

const fixture = (fail = new Set<string>()) => {
  const reads: string[] = [];
  const reader: DocsReader = {
    base: "/docs/",
    load: async (file) => {
      reads.push(file);
      if (fail.has(file) || !(file in EXPORT_FILES)) throw new Error(`no ${file}`);
      return EXPORT_FILES[file];
    },
  };
  return { reader, reads, fail };
};

test("the panel's state: shown at a place, hidden, toggled, a link followed inside; the export read once", async () => {
  const { reader, reads, fail } = fixture(new Set(["reader/help.json"]));
  const p = docsPanel(reader);
  let told = 0;
  const stop = p.subscribe(() => told++);
  assert.deepEqual(p.get(), { open: false, at: { page: "index" }, go: 0 });
  p.toggle();
  assert.deepEqual(p.get(), { open: true, at: { page: "index" }, go: 0 });
  p.show({ page: "stations/wiring", heading: "lag" });
  assert.deepEqual(p.get(), { open: true, at: { page: "stations/wiring", heading: "lag" }, go: 1 });
  p.show({ page: "stations/wiring", heading: "lag" });
  assert.equal(p.get().go, 2, "the same place again sends the frame back to it");
  p.moved("stations/running");
  assert.deepEqual(p.get().at, { page: "stations/running" });
  assert.equal(p.get().go, 2, "a link followed inside doesn't send the frame");
  p.hide();
  p.show();
  assert.deepEqual(p.get(), { open: true, at: { page: "stations/running" }, go: 2 }, "shown again where it was");
  assert.equal(told, 6);
  stop();
  // help.json missing: no place, and tried again next time
  assert.equal(await p.place("simplicial.block.lag"), null);
  fail.clear();
  assert.deepEqual(await p.place("simplicial.block.lag"), { page: "stations/wiring", heading: "lag" });
  assert.equal(await p.place("simplicial.block.scope"), null);
  assert.deepEqual((await p.contents())?.contents.root.title, "Simplicial user guide");
  await p.contents();
  assert.deepEqual(reads, ["reader/help.json", "reader/help.json", "reader/contents.json"]);
});

test("the foot: the note's path and its place, the path alone until the contents are read", () => {
  assert.deepEqual(docsFoot(CONTENTS_JSON, "stations/wiring"), { path: "stations/wiring.md", place: "page 9 of 17" });
  assert.deepEqual(docsFoot(CONTENTS_JSON, "glossary"), { path: "glossary.md", place: "not in the contents" });
  assert.deepEqual(docsFoot(CONTENTS_JSON, "stations"), { path: "stations/index.md", place: "page 6 of 17" });
  assert.deepEqual(docsFoot(null, "stations/wiring"), { path: "stations/wiring.md", place: "" });
  assert.deepEqual(docsFoot(CONTENTS_JSON, "nowhere"), { path: "nowhere.md", place: "" });
});

test("block is a help id's kind (a canvas's block, documented in the docs hub)", () => {
  assert.ok(HELP_ID.test("simplicial.block.lag"));
  assert.ok(HELP_ID.test("simplicial.block.first-order-lag"));
  assert.deepEqual(helpIdProblems("simplicial", [{ id: "simplicial.block.lag" }]), []);
  assert.ok(!HELP_ID.test("simplicial.blocks.lag"));
});

// ── F1, with the focus somewhere in a page ──
const dom = new JSDOM(
  `<!doctype html><section data-help="simplicial.panel.canvas"><button id="lag" data-help="simplicial.block.lag">lag</button>
   <button id="scope" data-help="simplicial.block.scope">scope</button></section><button id="none">none</button>`,
  { url: "http://localhost/" },
);
const opened: string[] = [];
dom.window.open = ((u: string) => {
  opened.push(u);
  return null;
}) as typeof window.open;
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const focus = (id: string) => (dom.window.document.getElementById(id) as HTMLElement).focus();
const DOCS = { app: "simplicial", version: "next" };
const BROWSER = "https://paperboatlab.org/docs/simplicial/next/help/";

test("F1 with a docs export: the id's page in the panel, the browser for one no note documents, no id shows or hides", async () => {
  opened.length = 0;
  const p = docsPanel(fixture().reader);
  let helped = 0;
  focus("lag");
  await helpAtFocus(DOCS, () => helped++, undefined, p);
  assert.deepEqual(p.get(), { open: true, at: { page: "stations/wiring", heading: "lag" }, go: 1 });
  focus("scope");
  await helpAtFocus(DOCS, () => helped++, undefined, p);
  assert.deepEqual(opened, [`${BROWSER}simplicial.block.scope.html`]);
  assert.equal(p.get().at.page, "stations/wiring", "the panel stays where it was");
  focus("none");
  await helpAtFocus(DOCS, () => helped++, undefined, p);
  assert.equal(p.get().open, false, "no id: hidden");
  await helpAtFocus(DOCS, () => helped++, undefined, p);
  assert.equal(p.get().open, true, "and shown again");
  assert.equal(helped, 0, "the app's Help isn't F1's with a docs export");
  // a place that keeps F1 for itself: as no id
  focus("lag");
  await helpAtFocus(
    DOCS,
    () => helped++,
    () => true,
    p,
  );
  assert.equal(p.get().open, false);
  // an export without help.json: the browser, as today
  const broken = docsPanel(fixture(new Set(["reader/help.json"])).reader);
  await helpAtFocus(DOCS, () => helped++, undefined, broken);
  assert.equal(opened.at(-1), `${BROWSER}simplicial.block.lag.html`);
  assert.equal(broken.get().open, false);
});

test("F1 without a docs export: today's way, the browser's page, else the app's Help", () => {
  opened.length = 0;
  let helped = 0;
  focus("lag");
  helpAtFocus(DOCS, () => helped++);
  focus("none");
  helpAtFocus(DOCS, () => helped++);
  assert.deepEqual([opened, helped], [[`${BROWSER}simplicial.block.lag.html`], 1]);
});

test("appDocs: `reader` gives the panel and F1 goes through it; without it, no panel", async () => {
  const ids = [{ id: "simplicial.panel.canvas", kind: "panel", title: "Canvas" }] as const;
  const d = appDocs({ app: "simplicial", ids, messages: [], reader: fixture().reader });
  assert.ok(d.panel);
  focus("lag");
  await d.f1();
  assert.deepEqual(d.panel.get().at, { page: "stations/wiring", heading: "lag" });
  assert.equal(appDocs({ app: "simplicial", ids, messages: [] }).panel, undefined);
  const s = appDocs({ app: "simplicial", ids, messages: [], reader: "/docs/" });
  assert.equal(s.panel?.url({ page: "stations/wiring" }, true), "/docs/stations/wiring.html?embed&bare");
});
