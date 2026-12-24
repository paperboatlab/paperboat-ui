// Morph mode's two halves meeting (paperboat-ui#658), in Chromium (morph.page.tsx): a switch to another app that begins
// while the card of the way here still lands goes there. The window stayed, and said "Cannot read properties of null",
// as the landing's end took the switch's card away. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a switch that begins while the window's card lands goes to the other app", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("morph", { width: 1000, height: 700 });
  // over http: before the window leaves, it asks whether the other app's page answers. The page the window then goes to
  // says where it comes from (?morph=)
  let came: (where: string) => void = () => {};
  const server = createServer((req, res) => {
    const { pathname, search, searchParams } = new URL(req.url!, "http://x");
    if (pathname === "/failed") came(decodeURIComponent(search.slice(1)));
    if (searchParams.has("morph") && searchParams.get("app") === "simplicial") came("Simplicial");
    if (!existsSync(join(c.dir, pathname))) return res.writeHead(404).end();
    const type = { css: "text/css", js: "text/javascript", html: "text/html" }[pathname.split(".").pop()!];
    res.writeHead(200, { "Content-Type": type ?? "application/octet-stream" });
    res.end(readFileSync(join(c.dir, pathname)));
  });
  try {
    await c.bundle("test/morph.page.tsx", { body: "margin:0;height:100vh" });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/page.html`;
    // the card lands for 0.46 s: near its start, in its middle, near its end, and once it is gone
    for (const at of [50, 200, 350, 700]) {
      const where = new Promise<string>((r) => {
        came = r;
      });
      await c.send("Page.navigate", { url: `${url}?app=julix&morph=simplicial&at=${at}` });
      assert.equal(await where, "Simplicial", `begun ${at} ms after the card is seen`);
    }
  } finally {
    server.closeAllConnections();
    server.close();
    await c.close();
  }
});
