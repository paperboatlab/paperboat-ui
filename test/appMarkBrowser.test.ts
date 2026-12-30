// An app's mark in a browser, once its frames can't be fetched any more (paperboat-ui#972): a guest's sign-in ends,
// and the gateway, which hands the frames out with `no-store`, answers them with 401.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium;
let server: http.Server;
let url = "";
let script = "";
let signedIn = true;
/** The frames the server was asked for, as `julix/01`. */
const asked: string[] = [];

function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const { pathname } = new URL(req.url!, "http://x");
  if (pathname === "/")
    return void res
      .writeHead(200, { "content-type": "text/html" })
      .end('<!doctype html><div id="root"></div><script src="/page.js"></script>');
  if (pathname === "/page.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(script);
  const frame = /^\/marks\/(\w+\/\w+)\.webp$/.exec(pathname)?.[1];
  if (!frame) return void res.writeHead(404).end();
  asked.push(frame);
  if (!signedIn) return void res.writeHead(401).end();
  res
    .writeHead(200, { "content-type": "image/webp", "cache-control": "no-store" })
    .end(readFileSync(`src/marks/${frame}.webp`));
}

before(
  async () => {
    if (NO_CHROMIUM) return;
    page = await openChromium("app-mark");
    await page.bundle("test/appMark.page.tsx");
    script = readFileSync(join(page.dir, "appMark.page.js"), "utf8");
    server = http.createServer(handle).listen(0, "127.0.0.1");
    await once(server, "listening");
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  },
  { timeout: 30_000 },
);
after(async () => {
  await page?.close();
  server?.closeAllConnections();
  server?.close();
});

/** Opens the page, waits until it has been handed the frames of `app`, then ends the sign-in. */
async function thenSignedOut(path: string, app: string) {
  signedIn = true;
  asked.length = 0;
  await page.navigate(url + path);
  for (let i = 0; i < 100 && new Set(asked.filter((f) => f.startsWith(app))).size < 10; i++) await sleep(50);
  await sleep(500);
  signedIn = false;
  await page.send("Network.clearBrowserCache");
}

/** From now on: the pictures `img` shows, and at how many of the window's frames it is broken. */
const watch = (img: string) =>
  page.ev(`void (window.shown = new Set(), window.broken = 0, requestAnimationFrame(function look() {
    const img = document.querySelector(${JSON.stringify(img)});
    shown.add(img.src);
    if (img.complete && !img.naturalWidth) broken++;
    requestAnimationFrame(look);
  }))`);
const saw = () => page.ev<{ shown: number; broken: number }>("({ shown: shown.size, broken })");
const whole = (img: string) =>
  page.ev<boolean>(`(({ complete, naturalWidth }) => complete && naturalWidth > 0)(document.querySelector("${img}"))`);
const click = async (img: string) => page.click(...(await page.middle(`document.querySelector("${img}")`)));

test("a mark folds on from the frames the page holds, and one without them stays as it was", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  await thenSignedOut("", "julix/");
  const before = asked.length;
  await watch("#corner img");
  await click("#corner img");
  await sleep(2600); // there and back
  const corner = await saw();
  assert.equal(corner.broken, 0, "never a broken picture");
  assert.ok(corner.shown > 5, `it folded: ${corner.shown} pictures`);
  assert.equal(asked.length, before, "the server was asked nothing");
  // the other one never had more than its rest pose
  await click("#clicked img");
  await sleep(2600);
  assert.ok(await whole("#clicked img"), "the last good frame, not a broken picture");
});

test("the splash folds on from the frames the page holds", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  await thenSignedOut("?splash", "simplicial/");
  const before = asked.length;
  await watch("img.splash-mark");
  await sleep(2600);
  const splash = await saw();
  assert.equal(splash.broken, 0, "never a broken picture");
  assert.ok(splash.shown > 5, `it folded: ${splash.shown} pictures`);
  assert.equal(asked.length, before, "the server was asked nothing");
});
