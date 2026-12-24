// A page of the open folder in a real browser (app-server.js servePage), sandboxed in an origin of its own: where the
// app says its scripts run, it loads its module script, what that imports and the files it fetches (paperboat-ui#331,
// #347); where it doesn't, the page shows and no more.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { servePage } from "../src/app-server.js";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

/** A folder of its own, and a writer into it. */
function folder() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));
  const write = (rel: string, data: string | Buffer) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), data);
  };
  return { root, write };
}
const listen = async (server: http.Server) => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return (server.address() as { port: number }).port;
};

test("a page whose scripts run loads its module scripts and files, and stays out of the app", {
  skip: NO_CHROMIUM,
}, async () => {
  const { root, write } = folder();
  write("index.html", '<p id="out"></p><script type="module" src="app.js"></script>');
  write(
    "app.js",
    `import { name } from "./lib/name.js";
const data = await (await fetch("data.json")).json();
const later = await import("./lib/later.js");
const refused = async (url) => { try { await (await fetch(url)).text(); return "read"; } catch { return "refused"; } };
const stored = (() => { try { localStorage.length; return "kept"; } catch { return "none"; } })();
document.querySelector("#out").textContent = [name, data.n, later.word, self.origin, stored,
  await refused("/api/state"), await refused("/page/data.json")].join(" ");`,
  );
  write("lib/name.js", 'export const name = "Lab";');
  write("lib/later.js", 'export const word = "later";');
  write("data.json", '{"n":7}');
  // the app: its API answers its own page only, with no CORS header
  const server = http.createServer((req, res) => {
    const { pathname } = new URL(req.url!, "http://x");
    if (pathname.startsWith("/page/")) return servePage(req, res, root, pathname, { scripts: true });
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
  });
  const at = `http://localhost:${await listen(server)}`;
  const browser = await openChromium("webPage");
  try {
    await browser.navigate(`${at}/page/index.html`);
    assert.ok(await browser.until("document.querySelector('#out').textContent !== ''"), "the module ran");
    assert.equal(
      await browser.ev("document.querySelector('#out').textContent"),
      "Lab 7 later null none refused refused",
    );
    assert.match(await browser.ev<string>("location.pathname"), /^\/page\/~[\w-]{32}\/index\.html$/);
  } finally {
    await browser.close();
    server.close();
  }
});

test("a page opened without the app's word shows, and runs, sends and reads nothing", {
  skip: NO_CHROMIUM,
}, async () => {
  // another host, which counts what it is asked for
  const asked: string[] = [];
  const outside = http.createServer((req, res) => {
    asked.push(req.url!);
    res.end("<p>elsewhere</p>");
  });
  const there = `http://127.0.0.1:${await listen(outside)}`;
  const { root, write } = folder();
  const fonts = path.join(import.meta.dirname, "../src/fonts");
  write("face.woff2", fs.readFileSync(path.join(fonts, "ibm-plex-mono-400.woff2")));
  write("dot.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>');
  write(
    "style.css",
    `@import url(${there}/import.css);
@font-face { font-family: Face; src: url(face.woff2); }
h1 { font-family: Face; color: rgb(1, 2, 3); }
body { background: url(${there}/background.png); }`,
  );
  write("data.json", '{"n":7}');
  write("app.js", "document.title = 'ran';");
  write(
    "index.html",
    `<!doctype html><title>shown</title><link rel="stylesheet" href="style.css">
<meta http-equiv="refresh" content="0; url=${there}/refresh">
<h1>Lab</h1><img id="dot" src="dot.svg">
<script>document.title = "ran"; fetch("${there}/inline");</script>
<script src="app.js"></script><script type="module" src="app.js"></script><script src="${there}/script.js"></script>
<img src="${there}/img.png" onerror="document.title = 'ran'">
<link rel="stylesheet" href="${there}/sheet.css"><link rel="prefetch" href="${there}/prefetch">
<iframe src="${there}/frame"></iframe><object data="${there}/object"></object><video src="${there}/video"></video>
<form action="${there}/form"><button id="send">Send</button></form>
<a id="ping" href="#here" ping="${there}/ping">ping</a> <a id="away" href="${there}/link">a link</a>`,
  );
  const server = http.createServer((req, res) => servePage(req, res, root, new URL(req.url!, "http://x").pathname));
  const at = `http://localhost:${await listen(server)}`;
  const browser = await openChromium("webPageStill");
  const press = async (id: string) => {
    const [x, y, hit] = await browser.ev<[number, number, boolean]>(`(() => {
      const el = document.getElementById("${id}");
      el.scrollIntoView({ block: "center" });
      const { x, y, width, height } = el.getBoundingClientRect(), at = [x + width / 2, y + height / 2];
      return [...at, document.elementFromPoint(...at) === el];
    })()`);
    assert.ok(hit, `${id} is under the pointer`);
    await browser.click(x, y);
    await sleep(300);
  };
  try {
    await browser.navigate(`${at}/page/index.html`);
    assert.ok(await browser.until("location.pathname.includes('~') && !!document.querySelector('#away')"));
    // it shows: the folder's picture, style and font
    assert.ok(await browser.until("document.querySelector('#dot').naturalWidth === 8"), "the picture");
    assert.equal(await browser.ev("getComputedStyle(document.querySelector('h1')).color"), "rgb(1, 2, 3)");
    assert.equal(await browser.ev("document.fonts.load('16px Face').then((f) => f.length)"), 1, "the font");
    await press("send");
    await press("ping");
    await sleep(500);
    assert.equal(await browser.ev("document.title"), "shown", "no script ran");
    // the answer's policy holds it, not only that no script of the page runs
    const refused = (url: string) => browser.ev(`fetch("${url}").then(() => "read", () => "refused")`);
    assert.equal(await refused("data.json"), "refused");
    assert.equal(await refused(`${there}/fetch`), "refused");
    assert.deepEqual(asked, []);
    // a link the reader presses still goes where it says
    await press("away");
    assert.ok(await browser.until(`location.href === "${there}/link"`), "the link");
    assert.deepEqual(
      asked.filter((u) => u !== "/favicon.ico"),
      ["/link"],
    );
  } finally {
    await browser.close();
    server.close();
    outside.close();
  }
});
