// holdWindows (window-server.js): an app server's session in paperboatd's list, and the count of its windows as their
// pages say it. paperboatd is stood in for by a socket that keeps what is said to it.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import path from "node:path";
import { after, test } from "node:test";
import { runtimeDir } from "../src/app-server.js";
import { holdWindows } from "../src/window-server.js";

type Said = { op: string; args: Record<string, unknown> };
const said: Said[] = [];
const connections: net.Socket[] = [];
const control = path.join(runtimeDir(), "control.sock");
fs.mkdirSync(runtimeDir(), { recursive: true });
fs.rmSync(control, { force: true });
const daemon = net.createServer((socket) => {
  connections.push(socket);
  let input = "";
  socket.on("data", (some) => {
    const lines = (input + some).split("\n");
    input = lines.pop()!;
    for (const line of lines) said.push(JSON.parse(line) as Said);
  });
});
daemon.listen(control);
await once(daemon, "listening");

const until = async (what: string, is: () => boolean) => {
  const end = Date.now() + 10_000;
  while (!is()) {
    assert.ok(Date.now() < end, `${what}: ${JSON.stringify(said.slice(-4))}`);
    await new Promise((r) => setTimeout(r, 20));
  }
};
const windows = () => said.filter((s) => s.op.startsWith("session.")).at(-1)?.args.windows;

// Settings' keepMinutes, as `paperboat settings --json` says it
const settings = path.join(runtimeDir(), "paperboat");
const keep = (minutes: number) =>
  fs.writeFileSync(settings, `#!/bin/sh\necho '{"keepMinutes": ${minutes}}'\n`, { mode: 0o755 });
keep(10);

let running = false;
const env: NodeJS.ProcessEnv = {
  ...process.env,
  PAPERBOAT_BIN: settings,
  PAPERBOAT_SESSION: "demo-tag",
  PAPERBOAT_SESSION_WINDOW: "1",
};
let held: ReturnType<typeof holdWindows>;
const server = http.createServer((req, res) => {
  if (!held.request(req, res)) res.writeHead(404).end();
});
server.on("upgrade", (req, socket, head) => {
  if (!held.upgrade(req, socket, head)) socket.destroy();
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const port = (server.address() as AddressInfo).port;
let folder = "/work/demo";
held = holdWindows({ app: "demo", port, project: () => folder, running: () => running, env });
after(() => {
  held.close();
  server.closeAllConnections();
  server.close();
  for (const c of connections) c.destroy();
  daemon.close();
  fs.rmSync(settings, { force: true });
});

const at = (page: string, more = "") => `127.0.0.1:${port}/__paperboat/window?page=${page}&tab=t-${page}${more}`;
const post = async (page: string, more = "", headers: Record<string, string> = { "X-Paperboat-Page": "1" }) => {
  const r = await fetch(`http://${at(page, more)}`, { method: "POST", headers });
  return { status: r.status, said: (await r.json()) as { windows?: number } };
};
const open = async (page: string) => {
  const socket = new WebSocket(`ws://${at(page)}`);
  const heard: number[] = [];
  socket.onmessage = (e) => heard.push((JSON.parse(String(e.data)) as { windows: number }).windows);
  await once(socket, "open");
  return { socket, heard };
};

test("the session is held with its app, folder and tag, and what the server starts carries the tag", async () => {
  await until("held", () => said.some((s) => s.op === "session.hold"));
  const hold = said.find((s) => s.op === "session.hold")!.args;
  assert.equal(hold.id, `demo-${port}`);
  assert.equal(hold.project, "/work/demo");
  assert.equal(hold.url, `http://127.0.0.1:${port}/`);
  assert.equal(hold.tag, "demo-tag");
  assert.equal(hold.for_window, true);
  assert.equal(env.PAPERBOAT_OWNED, runtimeDir(env));
  assert.equal(env.PAPERBOAT_SESSION_WINDOW, String(process.pid), "nothing to what it starts");
});

test("windows are counted by their sockets and plain requests, and every socket is told how many", async () => {
  const one = await open("one");
  await until("one window", () => windows() === 1);
  const two = await open("two");
  await until("both told two", () => one.heard.at(-1) === 2 && two.heard.at(-1) === 2);
  assert.equal(windows(), 2);
  two.socket.close();
  await until("one again", () => windows() === 1 && one.heard.at(-1) === 1);
  assert.deepEqual((await post("plain")).said, { windows: 2 });
  assert.deepEqual((await post("plain", "&gone=1")).said, { windows: 1 });
  one.socket.close();
  await until("none", () => windows() === 0);
});

test("a window gone to another app stays counted for keepMinutes, until it is back, and past it while something runs", async () => {
  keep(10);
  await post("away");
  assert.deepEqual((await post("away", "&gone=1&away=1")).said, { windows: 0 }, "it is no window of the page's");
  await until("still counted", () => windows() === 1);
  await post("away"); // back
  await until("one, not two", () => windows() === 1);
  keep(0.01); // 0.6 s
  running = true;
  await post("away", "&gone=1&away=1");
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(windows(), 1, "something runs");
  running = false;
  await until("the time over and nothing running", () => windows() === 0);
});

test("another page than the app's own is refused", async () => {
  assert.equal((await post("evil", "", {})).status, 405);
  assert.equal((await post("evil", "", { "X-Paperboat-Page": "1", Origin: "http://elsewhere.example" })).status, 405);
  const status = await new Promise<number>((done) => {
    http
      .request({
        host: "127.0.0.1",
        port,
        path: "/__paperboat/window?page=evil",
        headers: {
          upgrade: "websocket",
          connection: "upgrade",
          "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
          origin: "http://elsewhere.example",
        },
      })
      .on("response", (r) => done(r.statusCode!))
      .on("upgrade", () => done(101))
      .end();
  });
  assert.equal(status, 403);
  assert.equal(windows(), 0, "none of them is a window");
});

test("a paperboatd that is dialled again is told the session and its windows again", async () => {
  const one = await open("again");
  await until("one window", () => windows() === 1);
  said.length = 0;
  connections.at(-1)!.destroy();
  await until("held again", () => said.some((s) => s.op === "session.hold" && s.args.windows === 1));
  assert.equal(said.find((s) => s.op === "session.hold")!.args.seen, true);
  one.socket.close();
});

test("a server that goes to another folder says its entry again, with the windows it has", async () => {
  const one = await open("switching");
  await until("one window", () => windows() === 1);
  said.length = 0;
  folder = "/work/other";
  await until("the new folder", () => said.some((s) => s.op === "session.hold"));
  const again = said.find((s) => s.op === "session.hold")!.args;
  assert.deepEqual([again.project, again.windows, again.seen, again.tag], ["/work/other", 1, true, "demo-tag"]);
  one.socket.close();
});
