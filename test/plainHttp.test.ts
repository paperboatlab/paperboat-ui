// A page over plain http at an address that isn't this computer's has no `crypto.randomUUID`, no `crypto.subtle`, no
// clipboard and no capture of its tab: it starts, hashes, copies the older way and says what it can't do.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { basename, join } from "node:path";
import { after, before, test } from "node:test";
import { newId } from "../src/plainHttp.ts";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

test("an id is made without crypto.randomUUID, in its form, and no two alike", () => {
  const given = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
  Object.defineProperty(crypto, "randomUUID", { configurable: true, value: undefined });
  try {
    const ids = Array.from({ length: 100 }, newId);
    for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(new Set(ids).size, 100);
  } finally {
    if (given) Object.defineProperty(crypto, "randomUUID", given);
    else delete (crypto as { randomUUID?: unknown }).randomUUID;
  }
});

const NAMED = "furuta-lab.example.ts.net";
let page: Chromium, server: http.Server;
const asked: string[] = [];
const options = { skip: NO_CHROMIUM, timeout: 90_000 };
before(
  async () => {
    if (NO_CHROMIUM) return;
    page = await openChromium("plain-http", {
      width: 800,
      height: 600,
      args: [`--host-resolver-rules=MAP ${NAMED} 127.0.0.1`],
    });
    await page.bundle("test/plainHttp.page.tsx");
    server = http.createServer((req, res) => {
      const path = new URL(req.url!, "http://x").pathname;
      if (req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          asked.push(body);
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(`{"id":"alpha","name":"Furuta Lab","apps":[],"scripts":[],"people":[]}`);
        });
        return;
      }
      const file = path.endsWith("/") ? "page.html" : basename(path);
      const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
      try {
        const data = readFileSync(join(page.dir, file));
        res.writeHead(200, { "content-type": type }).end(data);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  },
  { timeout: 60_000 },
);
after(async () => {
  await page?.close();
  server?.close();
});

test("over plain http a shared hub's page starts, copies, and says why there's no screenshot", options, async () => {
  await page.navigate(`http://${NAMED}:${(server.address() as AddressInfo).port}/h/alpha/julix/`);
  assert.deepEqual(await page.ev("[isSecureContext, typeof crypto.randomUUID, typeof navigator.clipboard]"), [
    false,
    "undefined",
    "undefined",
  ]);
  // it says where it is with an id of its own
  assert.ok(await page.until(`!!document.querySelector("pre")`), "the page is there");
  for (let i = 0; i < 50 && !asked.length; i++) await new Promise((r) => setTimeout(r, 100));
  assert.match(new URLSearchParams(asked[0]).get("window")!, /^[0-9a-f-]{36}$/);
  // the platform's SHA-256, without the platform: `crypto.subtle` isn't there
  assert.equal(await page.ev("typeof crypto.subtle"), "undefined");
  assert.equal(
    await page.ev(`document.querySelector("output").textContent`),
    createHash("sha256").update("models/pendulum.jl").digest("hex"),
  );

  const commands = await page.ev<[boolean, string][]>(`JSON.parse(document.querySelector("pre").textContent)`);
  assert.equal(commands.length, 3);
  for (const [enabled, why] of commands) {
    assert.equal(enabled, false);
    assert.equal(why, "A screenshot doesn't work at this address: a browser allows it only over https or on localhost");
  }

  // pressed, as a person would: the older way counts only for a press
  await page.click(...(await page.middle(`document.querySelector("button")`)));
  assert.ok(await page.until(`document.body.textContent.includes("Path copied")`), "said");
  // read at this computer's own address, where the browser gives its clipboard
  const own = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await page.send("Browser.grantPermissions", { origin: own, permissions: ["clipboardReadWrite"] });
  await page.navigate(`${own}/h/alpha/julix/`);
  assert.equal(await page.ev("navigator.clipboard.readText()"), "models/pendulum.jl");
});
