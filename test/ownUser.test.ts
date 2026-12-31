// Whose program has the other end of a connection (app-server.js): the server asks the system, before it reads a byte.
// With real connections of this user's and, where sudo or podman lets the test be somebody else, of a second one's.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import http from "node:http";
import net from "node:net";
import { mock, test } from "node:test";
import { promisify } from "node:util";
import { isOwnConnection, ownUserOnly } from "../src/app-server.js";

const run = promisify(execFile);
const skip = process.platform !== "linux" && process.platform !== "darwin" && "only Linux and macOS are asked";
/** The words before a command that run it as another user of this computer. */
const somebody = [
  ["sudo", "-n", "-u", "nobody"],
  ["podman", "unshare", "setpriv", "--reuid=33", "--clear-groups"],
].find(([c, ...rest]) => spawnSync(c, [...rest, "true"]).status === 0);

type Up = { port: number; asked: string[]; server: http.Server };
async function up(run: (s: Up) => Promise<void>, host = "127.0.0.1") {
  const asked: string[] = [];
  const server = http.createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    if (req.url === "/stream") {
      res.write("one\n");
      setTimeout(() => res.end("two\n"), 50);
    } else req.pipe(res);
  });
  server.on("upgrade", (req, socket) => {
    asked.push(`upgrade ${req.url}`);
    socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: echo\r\n\r\n");
    socket.pipe(socket);
  });
  ownUserOnly(server, "Example");
  await new Promise<void>((ok) => server.listen(0, host, ok));
  try {
    await run({ port: (server.address() as net.AddressInfo).port, asked, server });
  } finally {
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
  }
}
/** What a connection answers to `words`, sent as they are. */
const say = (to: net.NetConnectOpts, words: string) =>
  new Promise<string>((ok, no) => {
    let got = "";
    const c = net.connect(to, () => c.write(words));
    c.on("data", (b) => (got += b)).on("end", () => ok(got));
    c.on("error", no);
  });
const GET = "GET /page HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n";

test("its own user's page, body, stream and WebSocket are answered as before", { skip }, async () => {
  await up(async ({ port, asked }) => {
    const url = `http://127.0.0.1:${port}`;
    const big = "x".repeat(300_000);
    assert.equal(await (await fetch(`${url}/save`, { method: "POST", body: big })).text(), big);
    assert.equal(await (await fetch(`${url}/stream`)).text(), "one\ntwo\n");
    const c = net.connect(port, "127.0.0.1");
    c.write("GET /socket HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: echo\r\n\r\n");
    let got = "";
    for await (const b of c) {
      got += b;
      if (got.endsWith("\r\n\r\n")) c.write("hello");
      if (got.endsWith("hello")) break;
    }
    assert.match(got, /^HTTP\/1\.1 101 /);
    assert.deepEqual(asked, ["POST /save", "GET /stream", "upgrade /socket"]);
  });
});

test("a program that speaks IPv6 to 127.0.0.1, and one on ::1, are this user's too", { skip }, async (t) => {
  await up(async ({ port }) => {
    assert.match(await say({ host: "::ffff:127.0.0.1", port }, GET), /^HTTP\/1\.1 200 /);
  });
  const six = net.createServer().listen(0, "::1");
  const has = await new Promise((ok) => six.once("listening", () => ok(true)).once("error", () => ok(false)));
  six.close();
  if (!has) return t.diagnostic("no IPv6 on this computer");
  await up(async ({ port }) => {
    assert.match(await say({ host: "::1", port }, GET), /^HTTP\/1\.1 200 /);
  }, "::1");
});

test("another user gets one sentence, and nothing of the request is read", {
  skip: skip || (!somebody && "neither sudo nor podman lets this be another user"),
}, async () => {
  const log = mock.method(console, "error", () => {});
  try {
    await up(async ({ port, asked }) => {
      const [c, ...rest] = [...somebody!, "curl", "-si", "--max-time", "10", `http://127.0.0.1:${port}/page`];
      for (let i = 0; i < 2; i++) {
        const { stdout } = await run(c, rest);
        assert.match(stdout, /^HTTP\/1\.1 403 /);
        assert.match(stdout, /\r\n\r\nThis Example belongs to another user of this computer\.\n$/);
      }
      const socket = ["-H", "Connection: Upgrade", "-H", "Upgrade: websocket"];
      assert.match((await run(c, [...rest, ...socket])).stdout, /^HTTP\/1\.1 403 /);
      assert.deepEqual(asked, []);
    });
    // said once, not for each connection
    assert.equal(log.mock.callCount(), 1);
    assert.match(
      String(log.mock.calls[0].arguments[0]),
      /^Example refused a connection: (user \d+|no program of this user) has its other end$/,
    );
  } finally {
    log.mock.restore();
  }
});

test("a connection its program has closed is nobody's, never root's", { skip }, async () => {
  const log = mock.method(console, "error", () => {});
  try {
    await up(async ({ port, asked, server }) => {
      const met = new Promise<net.Socket>((ok) => server.once("connection", ok));
      // this program stands still until bash has written and gone: the server meets the connection without its client
      const script = `exec 3<>/dev/tcp/127.0.0.1/${port}; printf 'GET / HTTP/1.1\\r\\nHost: x\\r\\n\\r\\n' >&3; exec 3>&-`;
      assert.equal(spawnSync("bash", ["-c", script]).status, 0);
      const socket = await met;
      assert.equal(await isOwnConnection(socket), false);
      if (!socket.destroyed) await new Promise((ok) => socket.once("close", ok));
      assert.deepEqual(asked, []);
    });
  } finally {
    log.mock.restore();
  }
});

test("when the system gives no answer nobody is let in, and the log says why", { skip }, async () => {
  const log = mock.method(console, "error", () => {});
  try {
    await up(async ({ port, asked, server }) => {
      server.prependListener("connection", (s: net.Socket) =>
        Object.defineProperty(s, "remoteAddress", { value: "192.0.2.1" }),
      );
      const got = await say({ host: "127.0.0.1", port }, GET);
      assert.match(got, /^HTTP\/1\.1 403 [^]*\r\n\r\nExample can't tell whose connection this is, /);
      assert.deepEqual(asked, []);
    });
    assert.match(
      String(log.mock.calls[0].arguments[0]),
      /doesn't say whose it is \(192\.0\.2\.1 is no loopback address\)$/,
    );
  } finally {
    log.mock.restore();
  }
});
