// The docs window's pure half and F1 through it (paperboat-ui#380): a help id's place in the export's help.json, a
// page's address, the reader's message, the window's state (shown, hidden, sent somewhere, a link followed inside), the
// start page, the export's files read once and tried again after a failure, where the window stands (kept, moved, sized,
// narrow); F1 (the id's page, the start page for one no note documents, shown and hidden with no id, the app's own place)
// and appDocs' window; `block` as a help id's kind.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { appDocs } from "../src/help/appDocs.ts";
import { besideRect, FLOAT_SIZES, moveRect, placeWindow, resizeRect, type View } from "../src/dialogs/floatingModel.ts";
import {
  READER_PAGE,
  docsWindowStore,
  drawDocs,
  drawnDocs,
  helpPlace,
  pageFromMessage,
  pageUrl,
  type DocsReader,
} from "../src/help/docsWindowModel.ts";
import { HELP_ID, helpAtFocus, helpIdOf, helpUrl } from "../src/help/helpModel.ts";
import { helpIdProblems } from "../src/export/docs.ts";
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

test("a page's address in the export: the reader with its bar (?embed), the heading as its hash", () => {
  assert.equal(pageUrl("/docs/", { page: "stations/wiring", heading: "lag" }), "/docs/stations/wiring.html?embed#lag");
  assert.equal(pageUrl("/docs/", { page: "a b/c" }), "/docs/a%20b/c.html?embed");
  assert.equal(docsWindowStore("/docs").url({ page: "index" }), "/docs/index.html?embed", "a base without its /");
  assert.equal(docsWindowStore().base, "docs/", "beside the app's page unless it says: under a shared hub too");
});

test("the reader's message: the page it shows, nothing for any other message", () => {
  assert.equal(pageFromMessage({ type: READER_PAGE, page: "stations/wiring" }), "stations/wiring");
  assert.equal(pageFromMessage({ type: READER_PAGE, page: "" }), null);
  assert.equal(pageFromMessage({ type: "other", page: "x" }), null);
  assert.equal(pageFromMessage("x"), null);
  assert.equal(pageFromMessage(null), null);
});

const fixture = (fail = new Set<string>(), files: Record<string, unknown> = EXPORT_FILES) => {
  const reads: string[] = [];
  const reader: DocsReader = {
    base: "/docs/",
    load: async (file) => {
      reads.push(file);
      if (fail.has(file) || !(file in files)) throw new Error(`no ${file}`);
      return files[file];
    },
  };
  return { reader, reads, fail };
};
/** Lets the store's reads answer. */
const answered = () => new Promise((r) => setTimeout(r, 0));

test("the window's state: the start page first, a place, hidden and back where it was, a link followed inside", async () => {
  const { reader, reads, fail } = fixture(new Set(["reader/help.json"]));
  const w = docsWindowStore(reader);
  let told = 0;
  const stop = w.subscribe(() => told++);
  assert.deepEqual(w.get(), { open: false, at: null, go: 0 }, "nothing read, nothing shown");
  assert.deepEqual(reads, []);
  w.toggle();
  await answered();
  assert.deepEqual(w.get(), { open: true, at: { page: CONTENTS_JSON.contents.root.id }, go: 1 });
  w.show({ page: "stations/wiring", heading: "lag" });
  assert.deepEqual(w.get(), { open: true, at: { page: "stations/wiring", heading: "lag" }, go: 2 });
  w.show({ page: "stations/wiring", heading: "lag" });
  assert.equal(w.get().go, 3, "the same place again sends the frame back to it");
  w.moved("stations/running");
  assert.deepEqual(w.get().at, { page: "stations/running" });
  assert.equal(w.get().go, 3, "a link followed inside doesn't send the frame");
  w.toggle();
  w.show();
  assert.deepEqual(w.get(), { open: true, at: { page: "stations/running" }, go: 3 }, "shown again where it was");
  stop();
  const before = told;
  w.hide();
  assert.equal(told, before);
  // help.json missing: no place, and tried again next time; each file read once
  assert.equal(await w.place("simplicial.block.lag"), null);
  fail.clear();
  assert.deepEqual(await w.place("simplicial.block.lag"), { page: "stations/wiring", heading: "lag" });
  assert.equal(await w.place("simplicial.block.scope"), null);
  const read = await w.contents();
  assert.equal(typeof read === "object" && read.contents.root.title, "Simplicial user guide");
  assert.deepEqual(reads, ["reader/contents.json", "reader/help.json", "reader/help.json"]);
});

test("the start page: contents.json's start, else the root's page, else index", async () => {
  assert.deepEqual(await docsWindowStore(fixture().reader).start(), { page: CONTENTS_JSON.contents.root.id });
  const named = fixture(new Set(), { "reader/contents.json": { ...CONTENTS_JSON, start: "stations/wiring" } });
  assert.deepEqual(await docsWindowStore(named.reader).start(), { page: "stations/wiring" });
  assert.deepEqual(await docsWindowStore(fixture(new Set(["reader/contents.json"])).reader).start(), { page: "index" });
});

const desk: View = { width: 1280, height: 800, top: 56, gutter: 14 };

test("where it stands: at the right under the bar at first; what was kept, made to fit the app's window", () => {
  assert.deepEqual(placeWindow(undefined, desk), { x: 646, y: 56, w: 620, h: 730 });
  const kept = { x: 100, y: 120, w: 500, h: 400 };
  assert.deepEqual(placeWindow(kept, desk), kept);
  // a smaller window: whole in it
  assert.deepEqual(placeWindow({ x: 900, y: 500, w: 500, h: 400 }, { ...desk, width: 900, height: 600 }), {
    x: 386,
    y: 186,
    w: 500,
    h: 400,
  });
  assert.deepEqual(placeWindow({ x: 0, y: 0, w: 10, h: 10 }, desk), { x: 14, y: 56, ...FLOAT_SIZES.min });
  assert.deepEqual(placeWindow(kept, { ...desk, width: 700, height: 300 }), { x: 100, y: 56, w: 500, h: 230 });
  // narrow (a phone): all of it under the bar, whatever was kept
  assert.deepEqual(placeWindow(kept, { ...desk, width: 390, height: 844 }), { x: 14, y: 56, w: 362, h: 774 });
});

test("moving stays whole in the window; sizing keeps the other side, between the smallest and the room", () => {
  const r = { x: 400, y: 100, w: 500, h: 400 };
  assert.deepEqual(moveRect(r, 30, -10, desk), { x: 430, y: 90, w: 500, h: 400 });
  assert.deepEqual(moveRect(r, 4000, 4000, desk), { x: 766, y: 386, w: 500, h: 400 });
  assert.deepEqual(moveRect(r, -4000, -4000, desk), { x: 14, y: 56, w: 500, h: 400 });
  assert.deepEqual(resizeRect(r, "se", 100, 50, desk), { x: 400, y: 100, w: 600, h: 450 });
  assert.deepEqual(resizeRect(r, "se", 4000, 4000, desk), { x: 400, y: 100, w: 866, h: 686 });
  assert.deepEqual(resizeRect(r, "nw", -50, -20, desk), { x: 350, y: 80, w: 550, h: 420 });
  assert.deepEqual(resizeRect(r, "nw", 4000, 4000, desk), { x: 540, y: 220, ...FLOAT_SIZES.min });
  assert.deepEqual(resizeRect(r, "e", -4000, 999, desk), { x: 400, y: 100, w: FLOAT_SIZES.min.w, h: 400 });
});

test("over a dialog: beside it where a side has room, narrower for that; else it stays over", () => {
  const view = { ...desk, width: 1360 };
  const own = placeWindow(undefined, view);
  const dialog = { x: 470, y: 300, w: 420, h: 240 };
  // at the right of a dialog in the middle, as wide as that side
  assert.deepEqual(besideRect(own, dialog, view), { ...own, x: 904, w: 442 });
  assert.deepEqual(besideRect({ ...own, w: 380 }, dialog, view), { ...own, x: 904, w: 380 });
  // at the side with more room, at its own width there
  assert.deepEqual(besideRect(own, { ...dialog, x: 900 }, view), { ...own, x: 266 });
  // no room at either side, and a window that covers nothing of it
  assert.equal(besideRect(own, { ...dialog, x: 290, w: 800 }, view), undefined);
  assert.equal(besideRect({ ...own, x: 900, w: 440 }, dialog, view), undefined);
});

test("block is a help id's kind (a canvas's block, documented in the docs hub)", () => {
  assert.ok(HELP_ID.test("simplicial.block.lag"));
  assert.ok(HELP_ID.test("simplicial.block.first-order-lag"));
  assert.deepEqual(helpIdProblems("simplicial", [{ id: "simplicial.block.lag" }]), []);
  assert.ok(!HELP_ID.test("simplicial.blocks.lag"));
});

test("no export, or one that can't be read: a copy built without its docs is told from a server that is gone", async () => {
  const real = globalThis.fetch;
  const answers = (fetched: () => Promise<Response>) => {
    globalThis.fetch = fetched;
    return docsWindowStore().contents();
  };
  try {
    assert.equal(await answers(async () => new Response("not found", { status: 404 })), "none");
    // a server that answers a missing file with its app's own page
    assert.equal(await answers(async () => new Response("<!doctype html>")), "none");
    assert.equal(await answers(async () => new Response("bad gateway", { status: 502 })), "unread");
    assert.equal(
      await answers(async () => {
        throw new TypeError("fetch failed");
      }),
      "unread",
    );
  } finally {
    globalThis.fetch = real;
  }
});

test("Learn more's way in: a message's page, the start page for one the export lacks, and only while a window is drawn", async () => {
  const w = docsWindowStore(fixture().reader);
  await w.open("simplicial.msg.not-saved");
  assert.deepEqual(w.get().at, { page: "stations/placing" });
  await w.open("simplicial.msg.unknown");
  assert.deepEqual(w.get(), { open: true, at: { page: CONTENTS_JSON.contents.root.id }, go: 2 });
  assert.equal(drawnDocs(), undefined);
  const gone = drawDocs(w);
  assert.equal(drawnDocs(), w);
  gone();
  assert.equal(drawnDocs(), undefined);
  const id = "simplicial.msg.not-saved";
  assert.equal(helpIdOf(helpUrl("simplicial", "1.2.0", id)), id);
  assert.equal(helpIdOf(`https://example.org/help/${id}.html`), undefined);
  assert.equal(helpIdOf("https://paperboatlab.org/docs/simplicial/next/"), undefined);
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

test("F1: the id's page, the start page for one no note documents, shown and hidden with no id, never a website", async () => {
  const w = docsWindowStore(fixture().reader);
  const root = CONTENTS_JSON.contents.root.id;
  let helped = 0;
  const f1 = (keep?: (el: Element) => boolean) => helpAtFocus(w, () => helped++, keep);
  focus("lag");
  await f1();
  assert.deepEqual(w.get(), { open: true, at: { page: "stations/wiring", heading: "lag" }, go: 1 });
  focus("scope");
  await f1();
  assert.deepEqual(w.get().at, { page: root });
  focus("none");
  await f1();
  assert.equal(w.get().open, false, "no id: hidden");
  await f1();
  assert.equal(w.get().open, true, "and shown again");
  assert.equal(helped, 0);
  // a place that keeps F1 for itself: the app's Help, and the window stays as it is
  focus("lag");
  await f1(() => true);
  assert.deepEqual([helped, w.get().open, w.get().go], [1, true, 2]);
  // an export without help.json: the start page
  const broken = docsWindowStore(fixture(new Set(["reader/help.json"])).reader);
  await helpAtFocus(broken, () => helped++);
  assert.deepEqual(broken.get(), { open: true, at: { page: root }, go: 1 });
  assert.deepEqual(opened, [], "nothing opened in a browser");
});

test("appDocs: the window, F1 and Help › Docs on the app's own export", async () => {
  const ids = [{ id: "simplicial.panel.canvas", kind: "panel", title: "Canvas" }] as const;
  const d = appDocs({ app: "simplicial", ids, messages: [], reader: fixture().reader });
  focus("lag");
  await d.f1();
  assert.deepEqual(d.docsWindow.get().at, { page: "stations/wiring", heading: "lag" });
  d.docsWindow.hide();
  d.openDocs();
  assert.equal(d.docsWindow.get().open, true);
  // Ctrl K's row for a page of the guide
  d.docsWindow.hide();
  d.openPage("stations/placing");
  assert.equal(d.docsWindow.get().open, true);
  assert.deepEqual(d.docsWindow.get().at, { page: "stations/placing" });
  const usual = appDocs({ app: "simplicial", ids, messages: [] });
  const page = usual.docsWindow.url({ page: "stations/wiring" });
  assert.equal(page, "docs/stations/wiring.html?embed");
  // a guest of a shared hub has the app under /h/<hub>/<app>/: its docs are asked of the same app, not of the hub
  assert.equal(
    new URL(page, "https://hub.example/h/lab/simplicial/").pathname,
    "/h/lab/simplicial/docs/stations/wiring.html",
  );
});
