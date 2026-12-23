// A page of the open folder in a real browser (app-server.js servePage): sandboxed, in an origin of its own, and still
// loading its module script, what that imports and the files it fetches (paperboat-ui#331, #347).
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { servePage } from "../src/app-server.js";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a page opened from the server loads its module scripts and files, and stays out of the app", {
  skip: NO_CHROMIUM,
}, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  };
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
    if (pathname.startsWith("/page/")) return servePage(req, res, root, pathname);
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const at = `http://localhost:${(server.address() as { port: number }).port}`;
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
