// A page of the open folder in a real browser (app-server.js servePage), sandboxed in an origin of its own: where the
// app says its scripts read the folder, it loads its module script, what that imports and the files it fetches
// (paperboat-ui#331, #347); where it doesn't, its scripts run and read no other file.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { servePage } from "../src/app-server.js";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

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

test("without the app's word a page draws what it brings itself, and reads no other file of the folder", {
  skip: NO_CHROMIUM,
}, async () => {
  // a host that gives libraries away, as a CDN
  const cdn = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/javascript", "access-control-allow-origin": "*" });
    res.end(req.url === "/module.js" ? 'export const word = "module";' : 'globalThis.Lib = { word: "library" };');
  });
  const there = `http://127.0.0.1:${await listen(cdn)}`;
  const { root, write } = folder();
  const fonts = path.join(import.meta.dirname, "../src/fonts");
  write("face.woff2", fs.readFileSync(path.join(fonts, "ibm-plex-mono-400.woff2")));
  write("dot.svg", '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8"/></svg>');
  write("style.css", "@font-face { font-family: Face; src: url(face.woff2); } h1 { color: rgb(1, 2, 3); }");
  write("data.json", '{ "word": "data" }');
  write("notes.txt", "a note");
  write("table.csv", "a,b");
  write("more.js", 'export const word = "more";');
  write("other.html", "<p>other</p>");
  write(
    "index.html",
    `<!doctype html><title>Plot</title><link rel="stylesheet" href="style.css"><h1>Plot</h1>
<img id="dot" src="dot.svg"><canvas id="plot" width="9" height="9"></canvas><p id="out"></p>
<script src="${there}/library.js"></script>
<script type="module">
  import { word } from "${there}/module.js";
  const pen = document.querySelector("#plot").getContext("2d");
  pen.fillStyle = "rgb(9, 8, 7)";
  pen.fillRect(0, 0, 9, 9);
  const no = () => "refused";
  // an element that asks for a file: what it says of it
  const tag = (name, set, read) => new Promise((r) => {
    const el = Object.assign(document.createElement(name), set);
    el.onload = () => { try { r(read(el)); } catch { r("refused"); } };
    el.onerror = () => r("refused");
    document.body.append(el);
  });
  const worker = (code) => new Promise((r) => {
    const w = new Worker(URL.createObjectURL(new Blob([code])));
    w.onmessage = (e) => r(e.data);
    w.onerror = () => r("refused");
  });
  const at = (f) => new URL(f, location.href).href;
  const out = {
    fetch: await fetch("notes.txt").then((r) => r.text(), no),
    xhr: await new Promise((r) => {
      const x = new XMLHttpRequest();
      x.open("GET", "data.json");
      x.onload = () => r(x.responseText);
      x.onerror = () => r("refused");
      x.send();
    }),
    module: await import("./more.js").then((m) => m.word, no),
    json: await import("./data.json", { with: { type: "json" } }).then((m) => m.default.word, no),
    text: await import("./notes.txt", { with: { type: "text" } }).then((m) => m.default, no),
    css: await import("./style.css", { with: { type: "css" } }).then(() => "read", no),
    script: await tag("script", { src: "data.json" }, () => "ran"),
    text_script: await tag("script", { src: "notes.txt" }, () => "ran"),
    sheet: await tag("link", { rel: "stylesheet", href: "table.csv" }, (el) => String(el.sheet.cssRules.length)),
    rules: await tag("link", { rel: "stylesheet", href: "style.css" }, (el) => String(el.sheet.cssRules.length)),
    picture: await tag("img", { src: "dot.svg" }, (el) => {
      const c = document.createElement("canvas").getContext("2d");
      c.drawImage(el, 0, 0);
      return String(c.getImageData(0, 0, 1, 1).data);
    }),
    frame: await tag("iframe", { src: "other.html" }, (el) => el.contentWindow.document.body.textContent),
    font: await new FontFace("Mine", "url(face.woff2)").load().then(() => "read", no),
    worker_fetch: await worker(\`fetch("\${at("notes.txt")}").then((r) => r.text()).then(postMessage, () => postMessage("refused"))\`),
    worker_script: await worker(\`try { importScripts("\${at("notes.txt")}"); postMessage("ran") } catch { postMessage("refused") }\`),
    stored: (() => { try { return String(localStorage.length); } catch { return "refused"; } })(),
  };
  document.querySelector("#out").textContent = JSON.stringify({ plot: [...pen.getImageData(1, 1, 1, 1).data].join(), library: Lib.word, word, ...out });
</script>`,
  );
  const server = http.createServer((req, res) => servePage(req, res, root, new URL(req.url!, "http://x").pathname));
  const at = `http://localhost:${await listen(server)}`;
  const browser = await openChromium("webPageAlone");
  try {
    await browser.navigate(`${at}/page/index.html`);
    assert.ok(
      await browser.until("document.querySelector('#out').textContent !== ''", 100),
      "its script ran to its end",
    );
    const { plot, library, word, ...out } = JSON.parse(
      await browser.ev<string>("document.querySelector('#out').textContent"),
    );
    assert.deepEqual([plot, library, word], ["9,8,7,255", "library", "module"], "what it brings itself");
    assert.deepEqual(
      Object.entries(out).filter(([, said]) => said !== "refused"),
      [],
      "every other file of the folder, each way a script has",
    );
    // it shows as it is: the folder's style and picture
    assert.equal(await browser.ev("getComputedStyle(document.querySelector('h1')).color"), "rgb(1, 2, 3)");
    assert.equal(await browser.ev("document.querySelector('#dot').naturalWidth"), 8);
    assert.equal(await browser.ev("location.pathname + self.origin"), "/page/index.htmlnull");
  } finally {
    await browser.close();
    server.close();
    cdn.close();
  }
});
