// The F1 docs panel in Chromium (demo/docs.tsx on the fixture export, demo/docsFrame.tsx its pages; paperboat-ui#301):
// the Docs key shows and hides it; F1 on the lag block opens it at "Wiring a station" and its heading, the foot saying
// page 9 of 17; F1 on the Scope, which no note documents, opens the docs' page in the browser and leaves the panel be; a
// link followed in the frame moves the foot; Open in reader opens the whole reader at the page; F1 with nothing that has
// an id hides and shows the panel, back where it was. Light and dark. DOCS_SHOTS=<dir> saves the screenshots. Skipped
// where no Chromium is installed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

type Box = { x: number; y: number; w: number; h: number };
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const ROOT = path.join(import.meta.dirname, "..");
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("docs-panel", { width: 1280, height: 760 });
  // the two demo pages beside each other, as `npm run demo` builds them
  await build({
    entryPoints: ["demo/docs.tsx", "demo/docsFrame.tsx"].map((f) => path.join(ROOT, f)),
    bundle: true,
    format: "iife",
    outdir: path.join(page.dir, "out"),
    jsx: "automatic",
    logLevel: "silent",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
  });
  // the demo's pages, their scripts classic (a module script doesn't load from file://)
  for (const f of ["docs.html", "docs-frame.html"])
    fs.writeFileSync(
      path.join(page.dir, f),
      fs.readFileSync(path.join(ROOT, "demo", f), "utf8").replace('<script type="module"', "<script"),
    );
  url = pathToFileURL(path.join(page.dir, "docs.html")).href;
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const box = (sel: string) =>
  ev<Box>(
    `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const clickOn = async (sel: string) => {
  const b = await box(sel);
  await page.click(b.x + b.w / 2, b.y + b.h / 2);
  await page.settle();
};
const frameSrc = () => ev<string | null>('document.querySelector(".pb-docs-frame")?.getAttribute("src") ?? null');
const foot = () => ev<string>('document.querySelector(".pb-docs-foot")?.textContent ?? ""');
const opened = () => ev<string[]>("window.docs.opened");
const pressed = () => ev<string | null>('document.querySelector(".pb-docs-key").getAttribute("aria-pressed")');
const shoot = async (name: string) => page.save("DOCS_SHOTS", name, await page.shot());
// the frame's page loaded and said where it is
const footSays = (words: string) =>
  page.until(
    `(document.querySelector(".pb-docs-foot")?.textContent ?? "").includes(${JSON.stringify(words)})`,
    100,
    50,
  );

for (const theme of ["light", "dark"] as const)
  test(
    `the docs panel: the Docs key, F1 at a help id's page, the browser's page, a link in it (${theme})`,
    options,
    async () => {
      await page.navigate(`${url}?test${theme === "dark" ? "&theme=dark" : ""}`);
      await page.until('!!document.querySelector(".pb-docs-key")');
      assert.equal(await frameSrc(), null, "no panel at first");
      assert.equal(await pressed(), "false");

      // the Docs key: the panel at the start page, the guide's name in its head
      await clickOn(".pb-docs-key");
      assert.equal(await pressed(), "true");
      assert.match((await frameSrc())!, /^docs-frame\.html\?embed&bare&page=index/);
      assert.ok(await footSays("page 1 of 17"), await foot());
      assert.equal(
        await ev('document.querySelector(".pb-docs-panel .panel-head small").textContent'),
        "Simplicial user guide",
      );
      assert.equal(await ev('document.querySelector(".pb-docs-panel .panel-head b").textContent'), "Docs");
      const panel = await box(".pb-docs-panel");
      assert.equal(Math.round(panel.w), 420);
      assert.ok(panel.x + panel.w <= 1280, "inside the window");

      // F1 on the lag: its page and heading
      await clickOn('[data-help="simplicial.block.lag"]');
      await page.key("F1");
      await page.until('document.querySelector(".pb-docs-frame").getAttribute("src").includes("wiring")');
      assert.match((await frameSrc())!, /page=stations%2Fwiring.*#lag$/);
      assert.ok(await footSays("stations/wiring.md"), await foot());
      assert.ok(await footSays("page 9 of 17"));
      await page.settle();
      await shoot(`docs-panel-${theme}`);

      // F1 on the Scope: no note documents it, so its page in the browser; the panel stays where it is
      await clickOn('[data-help="simplicial.block.scope"]');
      await page.key("F1");
      await page.until("window.docs.opened.length > 0");
      assert.deepEqual(await opened(), [
        "https://paperboatlab.org/docs/simplicial/next/help/simplicial.block.scope.html",
      ]);
      assert.match((await frameSrc())!, /wiring/);

      // a link in the frame (the guide's crumb): the page loads, says where it is, and the foot follows
      const frame = await box(".pb-docs-frame");
      await page.click(frame.x + 30, frame.y + 18);
      assert.ok(await footSays("page 1 of 17"), await foot());
      assert.ok(await footSays("index.md"));

      // Open in reader: the whole reader at the page shown
      await clickOn(".pb-docs-panel .tools .key");
      assert.equal((await opened())[1], `reader.html?page=index${theme === "dark" ? "&theme=dark" : ""}`);

      // the hide key, then F1 with nothing that has an id: shown again where it was
      await clickOn(".pb-docs-panel .hide-key");
      assert.equal(await frameSrc(), null);
      assert.equal(await pressed(), "false");
      await ev("(document.activeElement?.blur(), true)");
      await page.key("F1");
      await page.settle();
      assert.match((await frameSrc())!, /page=index/);
      await page.key("F1");
      await page.settle();
      assert.equal(await frameSrc(), null, "F1 hides it again");
    },
  );
