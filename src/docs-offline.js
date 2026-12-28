// The check that an app's docs export (docs-site.js) reads with no connection, the same for every app, which names its
// own pages and words (docs-offline.d.ts, `@paperboatlab/ui/docs-offline`). Node only, for an app's CI, with the app's
// playwright-core. No file of the export may load from another host (a link to the web is allowed: the reader opens it in
// the browser), and its reader, in Chrome (CHROME, or one where Linux keeps it) with every other host refused, goes where
// the app says. A request off the export's own server fails it, as does a page error or a 404.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright-core";

const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i; // http://, https://, //host

// addresses reader.js holds and never loads: SVG and XML namespaces, React's error text, the base of a pb: link into
// another guide, the base an address is made with where there is no page, and a licence line of DOMPurify's build (the
// help window's cleaner)
const SCRIPT_TEXT = [
  /^http:\/\/www\.w3\.org\//,
  /^https:\/\/react\.dev\/errors\//,
  /^https:\/\/paperboatlab\.org\/docs\//,
  /^http:\/\/127\.0\.0\.1\/$/,
  /^https:\/\/github\.com\/babel\/babel\/blob\/main\/packages\/babel-helpers\/LICENSE$/,
];

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

const textOf = (root, f) => fs.readFileSync(path.join(root, f), "utf8");

/** What an element's attribute loads: nothing for a link, the address a redirect or a style names. */
function loads(tag, name, value, attrs) {
  if (name === "href" && tag === "a") return [];
  if (name === "content")
    return /http-equiv\s*=\s*["']?refresh/i.test(attrs) ? [value.replace(/^[^;]*;\s*url=/i, "")] : [];
  if (name === "style") return [...value.matchAll(/url\(\s*['"]?([^'")]+)/g)].map((u) => u[1]);
  if (name === "srcset") return value.split(",").map((s) => s.trim().split(/\s+/)[0]);
  return [value];
}

/** Reads every file of the export for what it would load from another host; how many links go to the web. */
function readFiles(root, files, allow, fail) {
  let webLinks = 0;
  for (const f of files) {
    const text = () => textOf(root, f);
    if (f.endsWith(".html")) {
      for (const [, tag, attrs] of text().matchAll(/<([a-z]+)\b([^>]*)>/gi))
        for (const a of attrs.matchAll(/\b(src|srcset|href|poster|data|content|style)\s*=\s*("[^"]*"|'[^']*')/gi)) {
          const [name, value] = [a[1].toLowerCase(), a[2].slice(1, -1).replace(/&amp;/g, "&")];
          if (name === "href" && tag.toLowerCase() === "a" && ABSOLUTE.test(value)) webLinks++;
          for (const u of loads(tag.toLowerCase(), name, value, attrs))
            if (ABSOLUTE.test(u)) fail(`${f}: <${tag} ${name}> loads ${u}`);
        }
    } else if (f.endsWith(".css")) {
      for (const [, u] of text().matchAll(/(?:url\(\s*['"]?|@import\s+['"])([^'")\s]+)/g))
        if (ABSOLUTE.test(u)) fail(`${f}: loads ${u}`);
    } else if (f.endsWith(".js")) {
      for (const u of new Set(text().match(/https?:\/\/[^\s"'`)\\]+/g) ?? []))
        if (![...SCRIPT_TEXT, ...allow].some((ok) => ok.test(u))) fail(`${f}: holds ${u}, which it may load`);
    }
  }
  return webLinks;
}

/** Every help id of the docs folder `hub` (export/<app>/help-ids.json) has a page that goes on to one of the export. */
function readHelpIds(root, hub, fail) {
  const dir = path.join(hub, "export");
  const lists = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .map((app) => path.join(dir, app, "help-ids.json"))
    .filter((f) => fs.existsSync(f));
  if (!lists.length) fail(`${dir}/*/help-ids.json: none`);
  for (const { id } of lists.flatMap((f) => JSON.parse(fs.readFileSync(f, "utf8")).ids)) {
    const f = path.join(root, "help", `${id}.html`);
    const html = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
    const to = /http-equiv\s*=\s*["']?refresh["']?\s+content\s*=\s*["'][^;]*;\s*url=([^"'#]+)/i.exec(html)?.[1];
    if (!to || (!ABSOLUTE.test(to) && !fs.existsSync(path.join(root, "help", decodeURIComponent(to)))))
      fail(`help/${id}.html: ${html ? "goes on to no page of the export" : "missing, a help id no page documents"}`);
  }
}

/** The export's own server, on this computer only. */
async function serve(root) {
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!f.startsWith(root) || !fs.existsSync(f)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return server;
}

/** The fragment of "page.html#heading" as a selector (an id may hold dots). */
const headingOf = (to) => `[id="${to.slice(to.indexOf("#") + 1)}"]`;

/** In the page: the heading is at the top of the view in the article the reader draws (the page as written has it too,
 *  and the browser jumps to it there before the reader draws over it), with the article's pictures loaded. */
function inPlace(selector) {
  const heading = document.querySelector(`article.pb-reader-doc ${selector}`);
  const top = Math.round(heading?.getBoundingClientRect().top ?? -1); // a fraction of a pixel above is at the top
  return top >= 0 && top < 300 && [...heading.closest("article").querySelectorAll("img")].every((i) => i.complete);
}

/** Checks that the export in `folder` reads with no connection, for the app `app`: `docs-offline.d.ts`. */
export async function docsOffline(folder, app) {
  const root = path.resolve(folder ?? "");
  const contents = path.join(root, "reader/contents.json");
  if (!folder || !fs.existsSync(contents)) throw new Error("give the docs export, a folder `malachite hub site` wrote");
  const problems = [];
  const fail = (what) => problems.push(what);

  // --- 1. the files
  const files = fs.readdirSync(root, { recursive: true }).filter((f) => fs.statSync(path.join(root, f)).isFile());
  const webLinks = readFiles(root, files, app.allow ?? [], fail);
  const read = JSON.parse(fs.readFileSync(contents, "utf8"));
  for (const key of ["site", "search"])
    if (read[key]) fail(`reader/contents.json: ${key} is ${read[key]}: the shipped export is built without --${key}`);
  if (app.hub) readHelpIds(root, app.hub, fail);

  // --- 2. the reader, offline
  const chrome = [
    process.env.CHROME,
    "/usr/bin/google-chrome",
    "/usr/lib64/chromium-browser/chromium-browser",
    "/usr/lib/chromium/chromium",
    "/usr/bin/chromium",
  ].find((p) => p && fs.existsSync(p));
  if (!chrome) throw new Error("no Chrome: set CHROME");
  const server = await serve(root);
  const base = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  const step = async (what, run) => {
    try {
      await run();
      console.error(`ok: ${what}`);
    } catch (e) {
      fail(`${what}: ${e.message.split("\n")[0]}`);
    }
  };
  try {
    browser = await chromium.launch({ executablePath: chrome });
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      fail(`requested ${url}`);
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on("pageerror", (e) => fail(`page error on ${page.url()}: ${e.message}`));
    page.on("response", (r) => r.status() >= 400 && fail(`${r.status()} for ${r.url()}`));
    const doc = page.locator("article.pb-reader-doc"); // the page as the reader draws it
    // the address as the browser tells it, not as a function in the page finds it: a help page is replaced while that
    // runs in it. A hundred looks, not five seconds: a machine that stands still for a while doesn't use them up
    const at = async (to, part = "href") => {
      const there = () => new URL(page.url())[part].endsWith(to);
      for (let look = 0; look < 100 && !there(); look++) await sleep(50);
      assert.ok(there(), `the address is ${page.url()}, not …${to}`);
    };
    // the reader changes the address before it scrolls, and a late picture moves what it scrolled to: wait until the
    // heading has been in place for half a second, then read where it is (after 100 looks, wherever it is)
    const landed = async (heading) => {
      for (let look = 0, held = 0; look < 100 && held < 5; look++) {
        held = (await page.evaluate(inPlace, heading).catch(() => false)) ? held + 1 : 0;
        await sleep(100);
      }
      const top = await doc.locator(heading).evaluate((h) => Math.round(h.getBoundingClientRect().top));
      assert.ok(top >= 0 && top < 300, `the heading at the top of the view (${top} px)`);
    };

    await step("the start page draws the reader and its contents", async () => {
      await page.goto(base);
      await page.locator(".pb-reader-toc").waitFor();
      const rows = 1 + (read.contents.root.kids?.length ?? 0);
      assert.ok((await page.locator(".pb-reader-toc .nm").count()) >= rows, `${rows} rows or more`);
    });
    await step("a contents row moves to its page", async () => {
      const rows = [app.contents.rows].flat();
      for (const row of rows) await page.locator(".pb-reader-toc .nm", { hasText: row }).first().click();
      await at(app.contents.page);
      await doc.getByRole("heading", { name: rows.at(-1), level: 1 }).waitFor();
    });
    const lit = (f) => f.endsWith(".html") && /class="[^"]*\bpair-light\b/.test(textOf(root, f));
    const pair = files.find((f) => !f.startsWith("help/") && lit(f));
    if (!pair) console.error("skipped: no page shows a light and dark pair");
    else
      for (const scheme of ["light", "dark"])
        await step(`a light and dark pair shows its ${scheme} picture in the ${scheme} theme`, async () => {
          // the theme first: the page reads it as it starts, and may miss a change made while it does
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(base + pair);
          const shown = doc.locator(`img.pair-${scheme}`).first(),
            other = doc.locator(`img.pair-${scheme === "light" ? "dark" : "light"}`).first();
          await shown.scrollIntoViewIfNeeded();
          await page.waitForFunction((img) => img.complete, await shown.elementHandle());
          assert.ok(await shown.isVisible(), "shown");
          assert.ok((await shown.evaluate((img) => img.naturalWidth)) > 0, "loaded");
          assert.ok(!(await other.isVisible()), "its twin hidden");
        });
    await page.emulateMedia({ colorScheme: "light" });
    await step("search finds a page and goes to it", async () => {
      await page.keyboard.press("Control+k");
      await page.getByRole("combobox").fill(app.search.words);
      await page.getByRole("option").first().waitFor();
      await page.keyboard.press("Enter");
      await at(app.search.page, "pathname");
    });
    if (app.link)
      await step("a link to a heading lands on it", async () => {
        await page.goto(base + app.link.on);
        await doc.getByRole("link", { name: app.link.name }).first().click();
        await at(app.link.to);
        await landed(headingOf(app.link.to));
      });
    for (const [id, to] of Object.entries(app.help ?? {}))
      await step(`the help id ${id} lands on its heading`, async () => {
        await page.goto(`${base}help/${id}.html`);
        await at(to);
        if (to.includes("#")) await landed(headingOf(to));
        else await doc.getByRole("heading", { level: 1 }).waitFor();
      });
    for (const prefix of [app.messages ?? []].flat())
      await step(`a ${prefix} message's help id lands on its section`, async () => {
        const { help } = JSON.parse(textOf(root, "reader/help.json"));
        const id = Object.keys(help).find((i) => i.startsWith(`${prefix}.msg.`));
        assert.ok(id, `a ${prefix}.msg.* id in reader/help.json`);
        await page.goto(`${base}help/${id}.html`);
        await at(help[id].replace(/(?=#|$)/, ".html"));
        await page.locator(`[id="${id}"]`).waitFor();
      });
    await app.steps?.({ page, doc, base, at, landed, step });
  } finally {
    await browser?.close();
    server.close();
  }

  const size = files.reduce((sum, f) => sum + fs.statSync(path.join(root, f)).size, 0);
  console.log(`${files.length} files, ${(size / 1e6).toFixed(1)} MB; ${webLinks} links to the web`);
  if (problems.length)
    throw new Error(
      `the docs export doesn't read offline: ${problems.length} problem${problems.length > 1 ? "s" : ""}\n` +
        problems.map((p) => `error: ${p}`).join("\n"),
    );
  console.log("the docs export reads offline");
}
