// The docs window in Chromium (demo/docs.tsx on the fixture export, demo/docsFrame.tsx its pages; paperboat-ui#380),
// served over HTTP as an app serves it: F1 with nothing focused, F1 at a help id's page and heading and the start page for one no
// note documents; the page in the app's light or dark and accent; Esc from the page, and the keys back where they were;
// the page kept while it is closed; the reader's one bar, its contents and On this page folded away until their keys;
// moved by that bar and sized by an edge, the place kept over a reload; over a dialog or beside it; the whole width of a
// phone. DOCS_SHOTS=<dir> saves the screenshots. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, server: http.Server, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const ROOT = path.join(import.meta.dirname, "..");
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("docs-window");
  await page.resize(1280, 900);
  // a headless window has no focus of its own, and the keys go back where the focus was
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  // the two demo pages beside each other, as `npm run demo` builds them
  await build({
    entryPoints: ["demo/docs.tsx", "demo/docsFrame.tsx"].map((f) => path.join(ROOT, f)),
    bundle: true,
    format: "esm",
    outdir: path.join(page.dir, "out"),
    jsx: "automatic",
    logLevel: "silent",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
  });
  for (const f of ["docs.html", "docs-frame.html"]) fs.copyFileSync(path.join(ROOT, "demo", f), path.join(page.dir, f));
  server = http.createServer((req, res) => {
    const file = path.join(page.dir, path.normalize(new URL(req.url!, "http://x").pathname));
    if (!file.startsWith(page.dir) || !fs.existsSync(file) || !fs.statSync(file).isFile())
      return res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/docs.html`;
});
after(async () => {
  server?.close();
  await page?.close();
});

const ev = <T>(expression: string) => page.ev<T>(expression);
type Box = { x: number; y: number; w: number; h: number };
const box = (sel: string) =>
  ev<Box>(
    `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const clickOn = async (sel: string) => {
  const b = await box(sel);
  await page.click(b.x + b.w / 2, b.y + b.h / 2);
  await page.settle();
};
const press = async (key: string) => {
  await page.key(key);
  await sleep(60);
};
const drag = async (x: number, y: number, dx: number, dy: number) => {
  const at = (type: string, to: { x: number; y: number }) =>
    page.send("Input.dispatchMouseEvent", { type, ...to, button: "left", buttons: 1, clickCount: 1 });
  await at("mousePressed", { x, y });
  await at("mouseMoved", { x: x + dx / 2, y: y + dy / 2 });
  await at("mouseMoved", { x: x + dx, y: y + dy });
  await at("mouseReleased", { x: x + dx, y: y + dy });
  await sleep(80);
};
const WINDOW = 'document.querySelector(".pb-docs-window")';
const FRAME = 'document.querySelector(".pb-docs-frame")';
/** An element of the frame's page, where it is in the app's window. */
const framed = (sel: string) =>
  ev<Box>(
    `(() => { const f = ${FRAME}, o = f.getBoundingClientRect(), r = f.contentDocument.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: o.x + r.x, y: o.y + r.y, w: r.width, h: r.height }; })()`,
  );
const clickIn = async (sel: string) => {
  const b = await framed(sel);
  await page.click(b.x + b.w / 2, b.y + b.h / 2);
  await page.settle();
};
/** Whether `sel` is in the frame's page and drawn. */
const drawn = (sel: string) =>
  ev<boolean>(`(${FRAME}.contentDocument.querySelector(${JSON.stringify(sel)})?.checkVisibility() ?? false)`);
const CONTENTS = ".pb-reader-contents-key";
const has = (name: string) => ev<boolean>(`${WINDOW}.classList.contains("${name}")`);
/** F1 with the focus on nothing that has a help id: the window shown, or hidden. */
const toggle = async () => {
  await ev("document.activeElement?.blur()");
  await press("F1");
};
/** The frame's page, once it is loaded: `?…page=<id>#<heading>`. */
const at = (want: string) =>
  page.until(
    `(() => { const w = ${FRAME}?.contentWindow; return !!w && w.document.readyState === "complete" &&
      !!w.document.querySelector("h1") && w.location.search + w.location.hash === ${JSON.stringify(`?embed&page=${want}`)}; })()`,
    100,
    50,
  );
const where = () => ev<string>(`${FRAME}.contentWindow.location.search + ${FRAME}.contentWindow.location.hash`);
/** The app open, nothing kept from before. */
const fresh = async (query = "", keep = false) => {
  await page.navigate(`${url}${query}`);
  await page.until('!!document.querySelector(".demo-settings")');
  if (keep) return;
  await ev("localStorage.clear()");
  await page.navigate(`${url}${query}`);
  await page.until('!!document.querySelector(".demo-settings")');
};

for (const theme of ["light", "dark"] as const)
  test(`F1 with nothing focused and at a help id's page, Esc, and the page kept (${theme})`, options, async () => {
    await fresh(theme === "dark" ? "?theme=dark" : "");
    assert.equal(await ev(`!!${WINDOW}`), false, "nothing before it is opened");
    assert.equal(
      await ev('[...document.querySelectorAll(".bar button")].some((b) => /docs/i.test(b.textContent))'),
      false,
    );

    await toggle();
    assert.ok(await at("index"), await where());
    assert.ok(await page.until(`document.activeElement === ${FRAME}`), "the keys go to the page");
    // the page wears the app's light or dark and its accent, not the export's own
    const look = (doc: string) =>
      ev<string[]>(
        `[${doc}.documentElement.dataset.theme, getComputedStyle(${doc}.documentElement).getPropertyValue("--accent")]`,
      );
    assert.ok(await page.until(`${FRAME}.contentDocument.documentElement.dataset.theme === "${theme}"`));
    assert.deepEqual(await look(`${FRAME}.contentDocument`), await look("document"));
    // one bar, the reader's: no head of the window's own, no version key, no "read only", no page count
    assert.ok(await page.until('!document.querySelector(".pb-docs-head")'));
    assert.equal(await drawn(".pb-reader-version"), false);
    assert.equal(await ev(`${FRAME}.contentDocument.querySelector(".pb-reader-crumbs .tag")`), null);
    assert.equal(await ev(`${FRAME}.contentDocument.querySelector(".pb-reader-foot").textContent`), "index.md0.4.0");
    // its scroll bars are thin, on the page and on what lies over it
    assert.deepEqual(
      await ev(`(() => { const d = ${FRAME}.contentDocument;
        return [d.body, d.querySelector(".pb-reader-body")].map((e) => d.defaultView.getComputedStyle(e))
          .map((s) => [s.scrollbarWidth, s.scrollbarColor !== "auto"].join()); })()`),
      ["thin,true", "thin,true"],
    );
    // the contents: folded away, the page at the whole width; their key lays them over it, Esc folds them again and
    // leaves the window
    assert.equal(await drawn(".pb-reader-contents"), false);
    const wide = await framed(".pb-reader-page");
    await clickIn(CONTENTS);
    assert.ok(await drawn(".pb-reader-toc"));
    assert.deepEqual(await framed(".pb-reader-page"), wide);
    await press("Escape");
    assert.equal(await has("closed"), false);
    assert.ok(await page.until(`!${FRAME}.contentDocument.querySelector(".pb-reader-contents.overlay")`));
    await ev(`${FRAME}.contentWindow.focus()`);

    // F1 on the lag: its page and heading, the heading at the top of what shows
    await clickOn('[data-help="simplicial.block.lag"]');
    await press("F1");
    assert.ok(await at("stations%2Fwiring#lag"), await where());
    // at the top of what shows, or as near as the page's end lets it come
    assert.ok(
      await page.until(`(() => { const d = ${FRAME}.contentDocument, h = d.getElementById("lag");
        const body = d.querySelector(".pb-reader-body");
        const below = h.getBoundingClientRect().top - body.getBoundingClientRect().top;
        return body.scrollTop > 0 && (below < 40 || body.scrollTop >= body.scrollHeight - body.clientHeight - 1); })()`),
    );
    assert.equal(await has("closed"), false);
    await page.save("DOCS_SHOTS", `docs-window-${theme}`, await page.shot());

    // F1 on the Scope, which no note documents: the start page, and no website
    await clickOn('[data-help="simplicial.block.scope"]');
    await press("F1");
    assert.ok(await at("index"), await where());
    assert.deepEqual(await ev("window.docs.opened"), []);
    // nothing comes from elsewhere: every file of the app's page and of the docs' is from the app's own server
    assert.deepEqual(
      await ev(`[window, ${FRAME}.contentWindow].flatMap((w) => w.performance.getEntriesByType("resource"))
        .map((e) => e.name).filter((name) => !name.startsWith(location.origin))`),
      [],
    );

    // Esc in the page closes it, and the keys go back to the block they were on
    assert.ok(await page.until(`document.activeElement === ${FRAME}`));
    await press("Escape");
    assert.ok(await has("closed"));
    assert.equal(await ev("document.activeElement?.dataset.help"), "simplicial.block.scope");

    // closed, it keeps its page: not loaded again
    await ev(`(${FRAME}.contentWindow.kept = 1)`);
    await toggle();
    assert.equal(await has("closed"), false);
    assert.equal(await ev(`${FRAME}.contentWindow.kept`), 1);
    // a link followed in it, then closed and opened again: still there
    await ev(`${FRAME}.contentDocument.querySelector('a[href$="wiring.html"]').click()`);
    assert.ok(await at("stations%2Fwiring"), await where());
    await ev(`(${FRAME}.contentWindow.kept = 2)`);
    await toggle();
    assert.ok(await has("closed"));
    await toggle();
    assert.deepEqual([await where(), await ev(`${FRAME}.contentWindow.kept`)], ["?embed&page=stations%2Fwiring", 2]);

    // F1 in the page closes it as Esc does, and so does the bar's ×
    assert.ok(await page.until(`document.activeElement === ${FRAME}`));
    await press("F1");
    assert.ok(await has("closed"));
    await toggle();
    await clickIn(".pb-reader-bar .remove");
    assert.ok(await page.until(`${WINDOW}.classList.contains("closed")`));
  });

test("moved by the reader's bar and sized by an edge or the keys, the place kept over a reload", options, async () => {
  await fresh();
  await toggle();
  assert.ok(await at("index"), await where());
  assert.ok(await page.until('!document.querySelector(".pb-docs-head")'));
  // the handle over the free part of the reader's bar: the app's own, so the drag is read where the window stands
  assert.ok(
    await page.until(`(() => { const grip = document.querySelector(".pb-docs-grip"), f = ${FRAME};
      if (!grip) return false;
      const keys = f.contentDocument.querySelector(".pb-reader-bar .bend").getBoundingClientRect();
      const r = grip.getBoundingClientRect();
      return r.width > 100 && Math.abs(r.right - f.getBoundingClientRect().x - keys.x) < 1; })()`),
    "the handle ends where the keys start",
  );
  const first = await box(".pb-docs-window");
  assert.deepEqual(first, { x: 646, y: 56, w: 620, h: 760 }, "at the right, under the bar");
  const mark = await framed(".pb-reader-move");
  await drag(mark.x + 8, mark.y + 8, -200, 50);
  assert.deepEqual(await box(".pb-docs-window"), { x: 446, y: 106, w: 620, h: 760 });
  // the press left the keys on the bar's name, in the page: its arrows move the window too
  assert.ok(await ev(`${FRAME}.contentDocument.activeElement?.matches("[data-window-move]")`));
  // the west edge, 100 to the right: the east side stays
  await drag(448, 500, 100, 0);
  assert.deepEqual(await box(".pb-docs-window"), { x: 546, y: 106, w: 520, h: 760 });
  await ev(`(${FRAME}.contentWindow.focus(), ${FRAME}.contentDocument.querySelector(".pb-reader-move").focus())`);
  await press("ArrowLeft");
  await ev('document.querySelector(".pb-docs-edge.se").focus()');
  await press("ArrowUp");
  const placed = { x: 522, y: 106, w: 520, h: 736 };
  assert.deepEqual(await box(".pb-docs-window"), placed);
  await press("Escape");
  assert.ok(await has("closed"), "Esc from the window itself");

  await fresh("", true);
  await toggle();
  assert.deepEqual(await box(".pb-docs-window"), placed, "where it was left");
});

test("made wide, On this page has a key and is folded away until it", options, async () => {
  await fresh();
  await toggle();
  await clickOn('[data-help="simplicial.block.lag"]');
  await press("F1");
  assert.ok(await at("stations%2Fwiring#lag"), await where());
  const onPage = '.pb-reader-bar [title="On this page"]';
  assert.equal(await drawn(onPage), false, "none at its first width");
  // the west edge to the app's left gutter: as wide as the window goes
  await drag(648, 500, -700, 0);
  assert.ok(await page.until(`!!${FRAME}.contentDocument.querySelector('${onPage}')`));
  assert.equal(await drawn(".pb-reader-onpage"), false);
  await clickIn(onPage);
  assert.ok(await drawn(".pb-reader-outline"));
  // nothing past the window's edge to scroll to
  assert.ok(await ev(`((d) => d.scrollWidth <= d.clientWidth)(${FRAME}.contentDocument.documentElement)`));
  await clickIn(".pb-reader-outline button:last-child");
  assert.ok(await page.until(`!${FRAME}.contentDocument.querySelector(".pb-reader-onpage.overlay")`));
  await press("Escape");
});

test("F1 in a dialog brings it over the dialog, beside it where there is room", options, async () => {
  await fresh();
  const onTop = () =>
    ev<boolean>(`(() => { const r = ${WINDOW}.getBoundingClientRect();
      return ${WINDOW}.contains(document.elementFromPoint(r.right - 200, r.top + 14)); })()`);
  // opened before the dialog: the dialog covers it
  await toggle();
  assert.ok(await at("index"), await where());
  await clickOn(".demo-settings");
  assert.equal(await onTop(), false);
  await press("F1");
  assert.ok(await page.until(`${WINDOW}.classList.contains("raised")`));
  assert.equal(await onTop(), true);
  // no room beside it here: over it, where it was; a press on its bar leaves the dialog open
  assert.equal((await box(".pb-docs-window")).w, 620);
  assert.ok(await at("index"), await where());
  await clickIn(".pb-reader-move");
  assert.ok(await ev('!!document.querySelector(".dialog")'), "still open");
  // Esc: the docs first, the keys back in the dialog, then the dialog
  await press("Escape");
  assert.ok(await has("closed"));
  assert.ok(await ev('!!document.querySelector(".dialog")'));
  assert.ok(await ev('!!document.activeElement?.closest(".dialog")'), "back in the dialog");
  await press("Escape");
  assert.ok(await page.until('!document.querySelector(".dialog")'));

  // a wider window of the app: beside the dialog, clear of it; its own place again once the dialog is gone
  await page.resize(1600, 900);
  try {
    await clickOn(".demo-settings");
    // F1 loads the page again: its keys are heard once it has
    await ev(`(${FRAME}.contentWindow.old = 1)`);
    await press("F1");
    assert.ok(await page.until(`!${FRAME}.contentWindow.old`));
    assert.ok(await at("index"), await where());
    const dialog = await box(".dialog"),
      docs = await box(".pb-docs-window");
    assert.ok(docs.x >= dialog.x + dialog.w, `${JSON.stringify({ dialog, docs })}`);
    assert.ok(docs.w >= 420 && docs.x + docs.w <= 1600 - 14);
    await press("Escape");
    await press("Escape");
    assert.ok(await page.until('!document.querySelector(".dialog")'));
    await toggle();
    assert.deepEqual(await box(".pb-docs-window"), { x: 966, y: 56, w: 620, h: 760 });
    await press("Escape");
  } finally {
    await page.resize(1280, 900);
  }
});
test("a toast's Learn more opens the message's page in the window, and never a website", options, async () => {
  await fresh();
  // the server's message is the one to open, not the app's own around it
  await ev('window.docs.said("simplicial.msg.not-saved", "simplicial.msg.workspace-not-changed")');
  assert.ok(await page.until('!!document.querySelector("button.toast-more")'));
  assert.equal(await ev('!!document.querySelector("a.toast-more")'), false);
  await clickOn("button.toast-more");
  assert.ok(await at("stations%2Fplacing"), await where());
  assert.equal(await has("closed"), false);
  assert.deepEqual(await ev("window.docs.opened"), []);
});

test("a copy built without its docs says so, how to make them, and shows the keyboard shortcuts", options, async () => {
  await fresh("?docs=/nothing/");
  await toggle();
  assert.ok(await page.until('!!document.querySelector(".pb-docs-wait [role=alert]")'));
  assert.equal(
    await ev('document.querySelector(".pb-docs-wait [role=alert]").innerText'),
    "This copy has no docs.\nMake them with npm run build.",
  );
  assert.equal(await ev(`!!${FRAME}`), false);
  await clickOn(".pb-docs-wait button");
  assert.ok(await has("closed"));
  assert.ok(await page.until('document.querySelector(".dialog")?.textContent.includes("Keyboard shortcuts")'));
});

test("a phone's width: the window under the bar, the whole width, with nothing to drag", options, async () => {
  await page.resize(390, 800);
  try {
    await fresh();
    await toggle();
    assert.deepEqual(await box(".pb-docs-window"), { x: 14, y: 56, w: 362, h: 730 });
    assert.equal(await ev('document.querySelectorAll(".pb-docs-edge").length'), 0);
    assert.ok(await at("index"), await where());
    assert.ok(await page.until(`document.activeElement === ${FRAME}`));
    assert.ok(await page.until('!document.querySelector(".pb-docs-head")'));
    assert.ok((await drawn(CONTENTS)) && (await drawn(".pb-reader-bar .remove")));
    await page.save("DOCS_SHOTS", "docs-window-narrow", await page.shot());
    await press("Escape");
    assert.ok(await has("closed"));
  } finally {
    await page.resize(1280, 900);
  }
});
