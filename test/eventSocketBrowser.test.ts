// Event streams over a WebSocket in a browser (eventSocket.ts and eventUpgrade): eight stay open and a save is still
// answered, a server that ends one or goes is come back to, and a refused sign-in ends the tries.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { after, before, beforeEach, test } from "node:test";
import { eventUpgrade, socketOnly } from "../src/app-server.js";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium;
let server: http.Server;
let port = 0;
let script = "";

/** The server's side of the test: who may hear, which server it says it is, and what it was asked. */
const at = {
  id: "one",
  signedIn: true,
  /** The open streams' responses. */
  open: new Set<http.ServerResponse>(),
  /** The upgraded sockets, which no `closeAllConnections` closes. */
  sockets: new Set<Duplex>(),
  /** The `Last-Event-ID` of each stream asked for. */
  last: [] as (string | undefined)[],
  upgrades: 0,
};
const say = (text: string) => {
  for (const res of at.open) res.write(text);
};

function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url!, "http://x");
  if (url.pathname === "/" || url.pathname === "/h/h_1/app/")
    return void res.end('<!doctype html><script src="/page.js"></script>');
  if (url.pathname === "/page.js") return void res.writeHead(200, { "content-type": "text/javascript" }).end(script);
  if (url.pathname === "/save") return void res.end("saved");
  if (url.pathname === "/door" || !at.signedIn) return void res.writeHead(401).end();
  if (!["/events", "/h/h_1/app/events", "/__paperboat/pbr/events"].includes(url.pathname))
    return void res.writeHead(404).end();
  if (socketOnly(res)) return;
  at.last.push(req.headers["last-event-id"] as string | undefined);
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(`retry: 100\n\ndata: ${JSON.stringify({ type: "server", id: at.id })}\n\n`);
  at.open.add(res);
  res.on("close", () => at.open.delete(res));
}

async function listen() {
  server = http.createServer(handle).on("upgrade", (req, socket, head) => {
    at.upgrades++;
    at.sockets.add(socket);
    socket.on("close", () => at.sockets.delete(socket));
    // a door before the app, as a gateway is: it refuses the upgrade itself
    if (req.url!.startsWith("/door")) return void socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n");
    eventUpgrade(req, socket, head, handle);
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  port = (server.address() as AddressInfo).port;
}

/** The server gone, as a process that ended: nothing answers. */
async function stop() {
  for (const socket of at.sockets) socket.destroy();
  server.closeAllConnections();
  server.close();
  await once(server, "close");
}

before(
  async () => {
    if (NO_CHROMIUM) return;
    page = await openChromium("event-socket");
    await page.bundle("test/eventSocket.page.ts");
    script = readFileSync(join(page.dir, "eventSocket.page.js"), "utf8");
    await listen();
  },
  { timeout: 30_000 },
);
after(async () => {
  await page?.close();
  if (server?.listening) await stop();
});
beforeEach(async () => {
  if (NO_CHROMIUM) return;
  await page.navigate("about:blank");
  // the browser keeps a page it left, sockets and all, to come back to
  for (const socket of at.sockets) socket.destroy();
  for (let i = 0; i < 100 && at.open.size; i++) await sleep(20);
  assert.equal(at.open.size, 0);
  Object.assign(at, { id: "one", signedIn: true, last: [], upgrades: 0 });
  await page.navigate(`http://127.0.0.1:${port}/`);
  assert.ok(await page.until("!!window.kit"));
});

/** Opens a stream at `url` in the page and keeps what it says in `window.heard`. */
const watch = (url: string) =>
  page.ev(`(() => {
    const s = (window.stream = kit.eventSocket(${JSON.stringify(url)}));
    window.heard = { opened: 0, errors: 0, said: [], named: [] };
    s.onopen = () => heard.opened++;
    s.onerror = () => heard.errors++;
    s.onmessage = (m) => heard.said.push(m.data);
    s.addEventListener("pbr.grew", (m) => heard.named.push(m.data));
  })()`);

test("eight streams stay open and a save is still answered", { skip: NO_CHROMIUM, timeout: 30_000 }, async () => {
  await page.ev(`(() => {
    window.heard = new Set();
    for (let n = 0; n < 8; n++) kit.eventSocket("/events?n=" + n).onmessage = () => heard.add(n);
  })()`);
  assert.ok(await page.until("heard.size === 8"), "every stream hears its server");
  const save = () =>
    page.ev(`fetch("/save", { method: "POST", signal: AbortSignal.timeout(3000) }).then((r) => r.status)`);
  assert.equal(await save(), 200);
});

test("messages arrive as the server writes them: named, of many lines, long", { skip: NO_CHROMIUM }, async () => {
  await watch("/events");
  assert.ok(await page.until("heard.said.length === 1"));
  say(": a comment\n\ndata: a\ndata: é\n\n");
  say("event: pbr.grew\ndata: {}\n\n");
  say("data: split ");
  say(`at any place\n\ndata: ${"x".repeat(200_000)}\n\ndata:  kept\r\n\r\n`);
  assert.ok(await page.until("heard.said.length === 5"));
  assert.deepEqual(await page.ev("heard.said.slice(1, 3)"), ["a\né", "split at any place"]);
  assert.equal(await page.ev("heard.said[3].length"), 200_000);
  assert.equal(await page.ev("heard.said[4]"), " kept");
  assert.deepEqual(await page.ev("heard.named"), ["{}"]);
  await page.ev("stream.close()");
  for (let i = 0; i < 50 && at.open.size; i++) await sleep(20);
  assert.equal(at.open.size, 0, "the server hears that the page closed it");
});

test("a server that ends a stream is asked again, with the last event's id", { skip: NO_CHROMIUM }, async () => {
  await watch("/events");
  assert.ok(await page.until("heard.said.length === 1"));
  say("id: 7\ndata: numbered\n\n");
  assert.ok(await page.until("heard.said.length === 2"));
  for (const res of at.open) res.end();
  assert.ok(await page.until("heard.opened === 2 && heard.said.length === 3"), "opened again");
  assert.equal(await page.ev("heard.errors"), 1);
  assert.deepEqual(at.last, [undefined, "7"]);
  await page.ev("stream.close()");
});

test("a server that goes and comes back is heard again", { skip: NO_CHROMIUM }, async () => {
  await watch("/events");
  await page.ev(`(() => {
    window.replaced = 0;
    kit.onServerReplaced(() => replaced++);
    window.events = [];
    kit.eventStream("/events")((e) => events.push(e));
  })()`);
  assert.ok(await page.until("heard.said.length === 1"));
  await stop();
  assert.ok(await page.until("heard.errors >= 1"));
  await sleep(400);
  assert.equal(await page.ev("stream.readyState"), 0, "it goes on trying");
  await listen();
  assert.ok(await page.until("heard.opened === 2 && heard.said.length === 2", 80));
  assert.equal(await page.ev("stream.readyState"), 1);
  // within the second it is the same server coming back, not one that stopped
  assert.equal(await page.ev("replaced"), 0);
});

test("another server on the port is another one", { skip: NO_CHROMIUM }, async () => {
  await page.ev(`(() => {
    window.replaced = 0;
    window.events = [];
    kit.onServerReplaced(() => replaced++);
    kit.eventStream("/events")((e) => events.push(e));
  })()`);
  for (let i = 0; i < 100 && !at.open.size; i++) await sleep(20);
  say('data: {"type":"files"}\n\n');
  assert.ok(await page.until("events.length === 1"));
  at.id = "two";
  for (const res of at.open) res.end();
  assert.ok(await page.until("replaced === 1", 80));
});

test("a shared hub's page takes its share, started again, on a new socket", { skip: NO_CHROMIUM }, async () => {
  await page.navigate(`http://127.0.0.1:${port}/h/h_1/app/`);
  assert.ok(await page.until("!!window.kit"));
  await page.ev(`(() => {
    window.replaced = 0;
    window.events = [];
    kit.onServerReplaced(() => replaced++, "events");
    kit.eventStream("events")((e) => events.push(e));
  })()`);
  for (let i = 0; i < 100 && !at.open.size; i++) await sleep(20);
  const [first] = at.open;
  await stop();
  at.id = "two";
  await listen();
  for (let i = 0; i < 200 && (at.open.has(first!) || !at.open.size); i++) await sleep(20);
  say('data: {"type":"files"}\n\n');
  assert.ok(await page.until("events.length === 1"), "the stream is back");
  assert.equal(await page.ev("replaced"), 0);
});

test("a refused sign-in ends the tries: the server's refusal, and one before it", { skip: NO_CHROMIUM }, async () => {
  await watch("/events");
  assert.ok(await page.until("heard.said.length === 1"));
  at.signedIn = false;
  for (const res of at.open) res.end();
  assert.ok(await page.until("stream.readyState === 2"), "closed for good");
  const tries = at.upgrades;
  await sleep(500);
  assert.equal(at.upgrades, tries);

  at.signedIn = true;
  await watch("/door");
  assert.ok(await page.until("stream.readyState === 2"), "closed for good by the door too");
  assert.equal(await page.ev("heard.opened"), 0);
  const asked = at.upgrades;
  await sleep(3500);
  assert.equal(at.upgrades, asked);
});

test("results events come over a socket, one stream for a folder", { skip: NO_CHROMIUM }, async () => {
  await page.ev(`(() => {
    window.got = [];
    const client = kit.pbrClient();
    for (const path of ["runs/a.pbr", "runs/b.pbr"]) client.events({ path }, (e) => got.push(e.event + " " + e.path));
  })()`);
  for (let i = 0; i < 100 && !at.open.size; i++) await sleep(20);
  await sleep(100);
  assert.equal(at.open.size, 1);
  say('event: pbr.finished\ndata: {"path":"runs/b.pbr"}\n\n');
  assert.ok(await page.until("got.length === 1"));
  assert.deepEqual(await page.ev("got"), ["finished runs/b.pbr"]);
});
