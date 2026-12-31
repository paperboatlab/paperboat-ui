// eventUpgrade and socketOnly (events-server.js): what is refused before a socket is one, the handler's answer as the
// socket has it, and a page that leaves. In a browser: eventSocketBrowser.test.ts.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { after, test } from "node:test";
import { closeUpgraded, eventUpgrade, socketOnly } from "../src/app-server.js";

const left: string[] = [];
function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url!, "http://x");
  if (url.pathname === "/refused") return void res.writeHead(403, { "content-type": "application/json" }).end("{}");
  if (url.pathname === "/page") return void res.end("<html>");
  if (socketOnly(res)) return;
  res.setHeader("Content-Type", "text/event-stream");
  res.write(`data: ${url.search} ${req.headers["last-event-id"] ?? "none"}\n\n`);
  // as a server that watches the request, or the response, for a page that went
  req.on("close", () => left.push("request"));
  res.on("close", () => left.push("response"));
}
const server = http.createServer(handle).on("upgrade", (req, socket, head) => eventUpgrade(req, socket, head, handle));
server.listen(0, "127.0.0.1");
await once(server, "listening");
const port = (server.address() as AddressInfo).port;
after(() => {
  server.closeAllConnections();
  server.close();
});

/** What a socket asked with these headers hears first: the status line, and what follows the head. */
async function upgrade(path: string, headers: Record<string, string> = {}) {
  const socket = net.connect(port, "127.0.0.1");
  const all = {
    Host: `127.0.0.1:${port}`,
    Upgrade: "websocket",
    Connection: "Upgrade",
    "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
    "Sec-WebSocket-Version": "13",
    ...headers,
  };
  socket.write(
    `GET ${path} HTTP/1.1\r\n${Object.entries(all)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}\r\n`)
      .join("")}\r\n`,
  );
  const [first] = await once(socket, "data");
  return { socket, head: String(first).split("\r\n\r\n")[0], first: first as Buffer };
}

test("a page of another origin, and a request that is no handshake, get no socket", async () => {
  for (const [headers, status] of [
    [{ Origin: "http://elsewhere.example" }, "403 Forbidden"],
    [{ Origin: "null" }, "403 Forbidden"],
    [{ "Sec-WebSocket-Key": "" }, "400 Bad Request"],
    [{ Upgrade: "h2c" }, "400 Bad Request"],
  ] as const) {
    const { socket, head } = await upgrade("/events", headers);
    assert.equal(head.split("\r\n")[0], `HTTP/1.1 ${status}`);
    socket.destroy();
  }
});

test("the handshake is the protocol's own, from a page of the request's host over http or https", async () => {
  for (const Origin of [`http://127.0.0.1:${port}`, `https://127.0.0.1:${port}`, ""]) {
    const { socket, head } = await upgrade("/events", { Origin });
    assert.match(head, /^HTTP\/1\.1 101 /);
    // RFC 6455's own example
    assert.match(head, /Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/);
    socket.destroy();
  }
});

test("what the handler refuses, or answers as no stream, is the close code", async () => {
  for (const [path, code] of [
    ["/refused", 4403],
    ["/page", 4404],
  ] as const) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    ws.onmessage = () => assert.fail("nothing is said");
    assert.equal(await new Promise((r) => (ws.onclose = (e) => r(e.code))), code);
  }
});

test("a plain request to a stream is answered 426, and the handler's checks come first", async () => {
  const status = async (path: string) => (await fetch(`http://127.0.0.1:${port}${path}`)).status;
  assert.equal(await status("/events"), 426);
  assert.equal(await status("/refused"), 403);
});

test("the handler reads the last event's id where it always has, and hears a page that leaves", async () => {
  left.length = 0;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/events?a=1&last-event-id=42`);
  const heard: string[] = [];
  await new Promise<void>((done) => {
    ws.onmessage = (m) => {
      heard.push(String(m.data));
      if (heard.length === 2) done();
    };
  });
  assert.deepEqual(heard, [":\n\n", "data: ?a=1 42\n\n"]);
  ws.close();
  for (let i = 0; i < 100 && left.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(left.sort(), ["request", "response"]);
});

test("a ping is answered, and a frame no page sends ends the connection", async () => {
  const { socket } = await upgrade("/events");
  // a masked ping of "hi", the mask all zeros
  socket.write(Buffer.from([0x89, 0x82, 0, 0, 0, 0, 0x68, 0x69]));
  const [pong] = await once(socket, "data");
  assert.ok((pong as Buffer).includes(Buffer.from([0x8a, 0x02, 0x68, 0x69])), "pong");
  const closed = once(socket, "close");
  socket.resume();
  socket.write(Buffer.from([0x81, 0x02, 0x68, 0x69])); // unmasked
  await closed;
});

test("closeAllConnections() closes the sockets too, so a server with a stream open still stops", async () => {
  const own = http.createServer(handle).on("upgrade", (req, socket, head) => eventUpgrade(req, socket, head, handle));
  closeUpgraded(own);
  own.listen(0, "127.0.0.1");
  await once(own, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${(own.address() as AddressInfo).port}/events`);
  await new Promise((r) => (ws.onmessage = r));
  const gone = new Promise((r) => (ws.onclose = r));
  own.close();
  own.closeAllConnections();
  await Promise.all([once(own, "close"), gone]);
});
