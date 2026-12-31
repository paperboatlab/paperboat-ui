// pbrRelay (app-server.js): a page's /__paperboat/pbr/ requests reach the pbr service on the folder the server has
// open and no other, its kept runs only, from this server's own host, with trailers and event streams passed on.
import "../ownFolders.ts";
import assert from "node:assert/strict";
import { once } from "node:events";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import os from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { eventUpgrade, pbrRelay, withPbrFolder } from "../../src/app-server.js";

const dir = mkdtempSync(join(os.tmpdir(), "pbr-relay-"));
after(() => rmSync(dir, { recursive: true, force: true }));

type Asked = { method: string; url: string; headers: http.IncomingHttpHeaders; body: string };

const json = { "content-type": "application/json" };

/** The roots a socket's stand-ins have numbered: one started again gives none of the ids its forerunner gave, as the
 *  service's ids carry its instance. */
const numbered = new Map<string, number>();

/** A stand-in for the service on the socket `sock`: it registers, lists and drops roots r1, r2, …, answers a root it
 *  does not hold as the service does, and echoes what else it is asked. */
async function service(
  sock: string,
  asked: Asked[],
  special?: (req: http.IncomingMessage, res: http.ServerResponse) => boolean,
) {
  const held = new Set<string>();
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => {
      body += d;
    });
    req.on("end", () => {
      asked.push({ method: req.method!, url: req.url!, headers: req.headers, body });
      const root = new URL(req.url!, "http://pbr").searchParams.get("root");
      const missing = (message: string) => {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: "missing", message } }));
      };
      if (req.url === "/pbr/0/roots" && req.method === "GET") {
        res.end(JSON.stringify({ roots: [...held].map((id) => ({ root: id })) }));
      } else if (req.url === "/pbr/0/roots" && body.includes('/gone"')) {
        missing("no folder");
      } else if (req.url === "/pbr/0/roots") {
        const id = (numbered.get(sock) ?? 0) + 1;
        numbered.set(sock, id);
        held.add(`r${id}`);
        res.end(JSON.stringify({ root: `r${id}` }));
      } else if (req.method === "DELETE" && req.url!.startsWith("/pbr/0/roots/")) {
        held.delete(req.url!.slice("/pbr/0/roots/".length));
        res.end("{}");
      } else if (root && !root.startsWith("spool:") && !held.has(root)) {
        missing(`no root ${root}`);
      } else if (!special?.(req, res)) {
        res.writeHead(200, { "content-type": "application/json", etag: '"sha256:1"', "x-hidden": "no" });
        res.end(JSON.stringify({ url: req.url }));
      }
    });
  });
  server.listen(sock);
  await once(server, "listening");
  return Object.assign(server, { held });
}

/** An app server with the relay in front, and a way to ask it. */
async function app(sock: string, options: Partial<Parameters<typeof pbrRelay>[1]> = {}) {
  let folder: string | null = join(dir, "hub");
  const relay = pbrRelay(null, { folder: () => folder, socket: sock, ...options });
  const handle = (req: http.IncomingMessage, res: http.ServerResponse) => {
    if (!relay(req, res)) res.end("the app's own");
  };
  const server = http
    .createServer(handle)
    .on("upgrade", (req, socket, head) => eventUpgrade(req, socket, head, handle));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = (server.address() as AddressInfo).port;
  const ask = (
    path: string,
    init: { method?: string; headers?: Record<string, string>; body?: string; host?: string } = {},
  ) =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string; trailers: NodeJS.Dict<string> }>(
      (resolve, reject) => {
        const req = http.request(
          {
            port,
            path,
            method: init.method ?? "GET",
            headers: { ...init.headers, host: init.host ?? `127.0.0.1:${port}` },
          },
          (res) => {
            let body = "";
            res.on("data", (d) => {
              body += d;
            });
            res.on("end", () =>
              resolve({ status: res.statusCode!, headers: res.headers, body, trailers: res.trailers }),
            );
            res.on("error", reject);
          },
        );
        req.on("error", reject);
        req.end(init.body);
      },
    );
  return { ask, port, close: () => server.close(), open: (f: string | null) => (folder = f) };
}

test("the page's root is replaced by the server's folder, registered once; roots and other routes are refused", async () => {
  const sock = join(dir, "a.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked);
  const web = await app(sock);
  assert.equal((await web.ask("/api/x")).body, "the app's own");
  const head = await web.ask("/__paperboat/pbr/head?path=runs%2Fa.pbr&root=r99&root=other", {
    headers: { cookie: "secret=1", "if-match": '"x"' },
  });
  assert.equal(head.status, 200);
  assert.equal(JSON.parse(head.body).url, "/pbr/0/head?path=runs%2Fa.pbr&root=r1");
  assert.equal(head.headers.etag, '"sha256:1"');
  assert.equal(head.headers["x-content-type-options"], "nosniff");
  assert.equal(head.headers["x-hidden"], undefined);
  assert.deepEqual(JSON.parse(asked[0]!.body), { dir: join(dir, "hub"), write: true, readonly_paths: [".paperboat"] });
  assert.equal(asked[0]!.headers["paperboat-pbr"], "0");
  assert.equal(asked[1]!.headers.cookie, undefined);
  assert.equal(asked[1]!.headers["if-match"], '"x"');
  await web.ask("/__paperboat/pbr/find?dir=runs");
  assert.equal(asked.filter((a) => a.url === "/pbr/0/roots").length, 1, "one registration");
  for (const path of ["/__paperboat/pbr/roots", "/__paperboat/pbr/roots/r1"])
    assert.equal((await web.ask(path, { method: "GET" })).status, 403);
  assert.equal((await web.ask("/__paperboat/pbr/a%2e%2e/b")).status, 404);
  assert.equal((await web.ask("/__paperboat/pbr/head", { host: "evil.example" })).status, 421);
  web.open(join(dir, "gone")); // the service's own refusal of a folder reaches the page
  const refused = await web.ask("/__paperboat/pbr/head?path=a.pbr");
  assert.deepEqual([refused.status, JSON.parse(refused.body).error.code], [404, "missing"]);
  web.open(null);
  assert.equal((await web.ask("/__paperboat/pbr/head?path=a.pbr")).status, 404);
  web.close();
  svc.close();
});

test("a page on another computer is answered where the server says it has let it in, and nowhere else", async () => {
  const sock = join(dir, "guest.sock");
  const asked: Asked[] = [];
  const pbr = await service(sock, asked);
  let answer: unknown = true;
  const web = await app(sock, {
    write: false,
    letIn: (req) => (req.headers["x-test-session"] === "signed in" ? (answer as boolean) : false),
  });
  const host = "192.0.2.7:7707";
  const signedIn = { "x-test-session": "signed in" };
  const head = "/__paperboat/pbr/head?path=a.pbr";
  assert.equal((await web.ask(head, { host })).status, 421);
  assert.equal(asked.length, 0, "nothing was asked of the service");
  assert.equal((await web.ask(head, { host, headers: signedIn })).status, 200);
  assert.deepEqual(JSON.parse(asked[0].body), { dir: join(dir, "hub"), write: false, readonly_paths: [".paperboat"] });
  answer = "yes"; // only true says so
  assert.equal((await web.ask(head, { host, headers: signedIn })).status, 421);
  assert.equal((await web.ask(head)).status, 200, "the server's own host needs no word");
  web.close();
  pbr.close();
});

test("write, subset and export take a body only as application/json", async () => {
  const sock = join(dir, "types.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked);
  const web = await app(sock);
  const post = (route: string, type?: string) =>
    web.ask(`/__paperboat/pbr/${route}`, {
      method: "POST",
      headers: type === undefined ? {} : { "content-type": type },
      body: '{"path":"a.pbr"}',
    });
  const others = [undefined, "", "text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"];
  for (const route of ["write", "subset", "export"])
    for (const type of [...others, "application/jsonl", "text/plain; type=application/json"]) {
      const got = await post(route, type);
      assert.deepEqual([got.status, JSON.parse(got.body).error.code], [415, "invalid"], `${route} as ${type}`);
    }
  assert.equal(asked.length, 0, "nothing of them reached the service");
  for (const route of ["write", "subset", "export"])
    for (const type of ["application/json", "Application/JSON; charset=utf-8"])
      assert.equal((await post(route, type)).status, 200, `${route} as ${type}`);
  // the other routes take what the service takes there, and a download has no body
  assert.equal((await post("write/w1/results/rows", "text/csv")).status, 200);
  assert.equal((await post("write/w1/finish")).status, 200);
  assert.equal((await web.ask("/__paperboat/pbr/export?path=a.pbr")).status, 200);
  web.close();
  svc.close();
});

test("a request that names another origin than the server's is refused", async () => {
  const sock = join(dir, "origins.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked);
  const web = await app(sock, { letIn: (req) => req.headers["x-test-session"] === "signed in" });
  const { port } = web;
  const head = "/__paperboat/pbr/head?path=a.pbr";
  const from = async (origin: string, host?: string) =>
    web.ask(head, { host, headers: { origin, ...(host && { "x-test-session": "signed in" }) } });
  const refused = async (origin: string, host?: string) => {
    const got = await from(origin, host);
    assert.deepEqual([got.status, JSON.parse(got.body).error.code], [403, "refused"], `${origin} at ${host}`);
  };
  for (const origin of [
    "null",
    "",
    "http://example.com",
    `https://127.0.0.1:${port}`,
    "http://127.0.0.1",
    `http://127.0.0.1:${port + 1}`,
    `http://127.0.0.1:${port}.example.com`,
    "http://192.0.2.7:7707",
  ])
    await refused(origin);
  const write = await web.ask("/__paperboat/pbr/write", {
    method: "POST",
    headers: { ...json, origin: "http://example.com" },
    body: '{"path":"a.pbr"}',
  });
  assert.equal(write.status, 403);
  assert.equal(asked.length, 0, "nothing of them reached the service");
  for (const origin of [`http://127.0.0.1:${port}`, `http://localhost:${port}`, `http://[::1]:${port}`])
    assert.equal((await from(origin)).status, 200, origin);
  assert.equal((await web.ask(head)).status, 200, "a request that names none");
  // a page on another computer, let in by the server: its own origin is the host it names
  const host = "192.0.2.7:7707";
  assert.equal((await from(`http://${host}`, host)).status, 200);
  for (const origin of ["http://example.com", "http://192.0.2.7:7708", `http://127.0.0.1:${port}`])
    await refused(origin, host);
  web.close();
  svc.close();
});

test("only the server's own word names a guest: the page's header never passes", async () => {
  const sock = join(dir, "g.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked);
  const forged = { "x-paperboat-person-name": "the%20host" };
  const plain = await app(sock);
  await plain.ask("/__paperboat/pbr/head?path=a.pbr", { headers: forged });
  assert.equal(asked.at(-1)!.headers["x-paperboat-person-name"], undefined);
  // a server in a shared hub: it knows whom a request is from by its own sign-in check
  const shared = await app(sock, {
    person: (req) => (req.headers["x-test-gateway"] === "token" ? "Zoë 李" : undefined),
  });
  await shared.ask("/__paperboat/pbr/head?path=a.pbr", { headers: forged });
  assert.equal(asked.at(-1)!.headers["x-paperboat-person-name"], undefined, "not through the gateway");
  await shared.ask("/__paperboat/pbr/head?path=a.pbr", { headers: { ...forged, "x-test-gateway": "token" } });
  assert.equal(decodeURIComponent(String(asked.at(-1)!.headers["x-paperboat-person-name"])), "Zoë 李");
  plain.close();
  shared.close();
  svc.close();
});

test("another folder is another root, and an example's is not written", async () => {
  const sock = join(dir, "b.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked);
  let writable = true;
  const web = await app(sock, { write: () => writable });
  await web.ask("/__paperboat/pbr/head?path=a.pbr");
  web.open(join(dir, "example"));
  writable = false;
  const got = await web.ask("/__paperboat/pbr/head?path=a.pbr");
  assert.equal(JSON.parse(got.body).url, "/pbr/0/head?path=a.pbr&root=r2");
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(
    asked.some((a) => a.method === "DELETE" && a.url === "/pbr/0/roots/r1"),
    "the old root is let go",
  );
  assert.deepEqual(JSON.parse(asked.filter((a) => a.url === "/pbr/0/roots").at(-1)!.body), {
    dir: join(dir, "example"),
    write: false,
    readonly_paths: [".paperboat"],
  });
  web.close();
  svc.close();
});

test("of the kept runs only this app's are reached, by query or by body", async () => {
  const sock = join(dir, "c.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked);
  const web = await app(sock, { spool: "simplicial" });
  const last = () => asked.at(-1)!;
  await web.ask("/__paperboat/pbr/find?root=spool%3Asimplicial");
  assert.equal(last().url, "/pbr/0/find?root=spool%3Asimplicial");
  await web.ask("/__paperboat/pbr/find?root=spool%3Aarticula");
  assert.equal(last().url, "/pbr/0/find?root=r1", "another app's are not named");
  const post = (route: string, body: object) =>
    web.ask(`/__paperboat/pbr/${route}`, {
      method: "POST",
      headers: { "paperboat-pbr": "0", ...json },
      body: JSON.stringify(body),
    });
  await post("write", { spool: "simplicial", keep: 3 });
  assert.equal(last().url, "/pbr/0/write", "a kept run's write takes no root");
  assert.equal(last().body, '{"spool":"simplicial","keep":3}');
  await post("write", { path: "a.pbr" });
  assert.equal(last().url, "/pbr/0/write?root=r1");
  await post("subset", { source: { spool: "simplicial", run: "a" }, to: { name: "a" } });
  assert.equal(last().url, "/pbr/0/subset?root=r1");
  const n = asked.length;
  assert.equal((await post("write", { spool: "articula" })).status, 403);
  assert.equal((await post("subset", { source: { spool: "articula", run: "a" } })).status, 403);
  assert.equal((await post("export", { source: { spool: "articula", run: "a" } })).status, 403);
  for (const text of ["{", "\uFEFF{}", "x"]) {
    const bad = await web.ask("/__paperboat/pbr/subset", { method: "POST", headers: json, body: text });
    assert.deepEqual([bad.status, JSON.parse(bad.body).error.code], [422, "invalid"], "a body that is not JSON");
  }
  assert.equal(asked.length, n, "nothing of them reached the service");
  const big = await web.ask("/__paperboat/pbr/write", { method: "POST", headers: json, body: "x".repeat(9 << 20) });
  assert.equal(big.status, 413);
  assert.equal(JSON.parse(big.body).error.code, "limit");
  const none = await app(sock);
  assert.equal((await none.ask("/__paperboat/pbr/find?root=spool%3Asimplicial")).status, 200);
  assert.equal(last().url, "/pbr/0/find?root=r2", "no app's without spool");
  web.close();
  none.close();
  svc.close();
});

test("a part's hash trailer and an event stream pass through, and a page that leaves ends the stream", async () => {
  const sock = join(dir, "d.sock");
  let left = false;
  const asked: Asked[] = [];
  const svc = await service(sock, asked, (req, res) => {
    if (req.url!.includes("dir=none")) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end('{"error":{"code":"missing","message":"no folder"}}');
      return true;
    }
    if (req.url!.startsWith("/pbr/0/part")) {
      res.writeHead(200, { "content-type": "text/csv", trailer: "Paperboat-Hash" });
      res.write("t,x\n");
      res.addTrailers({ "Paperboat-Hash": "sha256:abc" });
      res.end();
      return true;
    }
    if (req.url!.startsWith("/pbr/0/events")) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(": hello\n\n");
      res.on("close", () => {
        left = true;
      });
      return true;
    }
    if (req.url!.startsWith("/pbr/0/limits")) {
      req.socket.destroy();
      return true;
    }
    return false;
  });
  const web = await app(sock);
  assert.equal((await web.ask("/__paperboat/pbr/limits")).status, 502);
  const part = await web.ask("/__paperboat/pbr/part?path=a.pbr&part=tables%2Fmain.csv");
  assert.equal(part.body, "t,x\n");
  assert.equal(part.trailers["paperboat-hash"], "sha256:abc");
  // read over a socket only: a plain request is refused before the service hears of it
  const before = asked.length;
  assert.equal((await web.ask("/__paperboat/pbr/events?dir=runs")).status, 426);
  assert.equal(asked.length, before);
  const page = new WebSocket(`ws://127.0.0.1:${web.port}/__paperboat/pbr/events?dir=runs`);
  const heard: string[] = [];
  await new Promise<void>((resolve) => {
    page.onmessage = (m) => {
      heard.push(String(m.data));
      if (heard.length === 2) resolve();
    };
  });
  assert.deepEqual(heard, [":\n\n", ": hello\n\n"]);
  page.close();
  for (let i = 0; i < 50 && !left; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(left, true);
  // the service's refusal is the socket's close code, and no stream was there
  const refused = new WebSocket(`ws://127.0.0.1:${web.port}/__paperboat/pbr/events?dir=none`);
  refused.onmessage = () => assert.fail("nothing is said");
  assert.equal(await new Promise((r) => (refused.onclose = (e) => r(e.code))), 4404);
  web.close();
  svc.close();
});

test("a HEAD and an HTTP/1.0 request of a part are answered without its trailer, and the server goes on", async () => {
  const sock = join(dir, "h.sock");
  const pbr = await service(sock, [], (req, res) => {
    // as the service answers a HEAD: it says the trailer and chunks, and none come
    if (req.method === "HEAD") {
      req.socket.end("HTTP/1.1 200 OK\r\nTrailer: Paperboat-Hash\r\nTransfer-Encoding: chunked\r\n\r\n");
      return true;
    }
    res.writeHead(200, { "content-type": "text/csv", trailer: "Paperboat-Hash" });
    res.write("t,x\n");
    res.addTrailers({ "Paperboat-Hash": "sha256:abc" });
    res.end();
    return true;
  });
  const a = await app(sock);
  for (const [method, version] of [
    ["HEAD", "1.1"],
    ["GET", "1.0"],
  ]) {
    const socket = net.connect(a.port, "127.0.0.1");
    let answer = "";
    socket.on("data", (d) => {
      answer += d;
    });
    socket.write(
      `${method} /__paperboat/pbr/part HTTP/${version}\r\nHost: 127.0.0.1:${a.port}\r\nConnection: close\r\n\r\n`,
    );
    await once(socket, "close");
    assert.match(answer, /^HTTP\/1\.1 200 OK\r\n/);
    assert.doesNotMatch(answer, /trailer:/i);
  }
  assert.equal((await a.ask("/__paperboat/pbr/part")).trailers["paperboat-hash"], "sha256:abc");
  a.close();
  pbr.close();
});

test("a service started again is asked for a root again", async () => {
  const sock = join(dir, "e.sock");
  const asked: Asked[] = [];
  let svc = await service(sock, asked);
  const web = await app(sock, { env: { PAPERBOATD: join(dir, "none"), PATH: "" } });
  await web.ask("/__paperboat/pbr/head?path=a.pbr");
  svc.closeAllConnections();
  svc.close();
  await once(svc, "close");
  if (existsSync(sock)) unlinkSync(sock);
  await new Promise((r) => setTimeout(r, 20));
  svc = await service(sock, asked);
  const again = await web.ask("/__paperboat/pbr/head?path=a.pbr");
  assert.equal(again.status, 200);
  assert.equal(asked.filter((a) => a.url === "/pbr/0/roots").length, 2);
  web.close();
  svc.close();
});

test("paperboatd is started when the socket is not there", async () => {
  const run = mkdtempSync(join(dir, "run-"));
  const fake = join(dir, "paperboatd");
  // listens on the control socket and pbr.sock beside it, as paperboatd does, and leaves after a while
  writeFileSync(
    fake,
    `#!/usr/bin/env node
const http = require("node:http"), net = require("node:net"), path = require("node:path"), fs = require("node:fs");
const control = process.argv[process.argv.indexOf("--socket") + 1];
net.createServer((s) => s.destroy()).listen(control);
http.createServer((req, res) => res.end(req.url === "/pbr/0/roots" ? '{"root":"r1"}' : '{"started":true}'))
  .listen(path.join(path.dirname(control), "pbr.sock"));
fs.writeFileSync(path.join(path.dirname(control), "pid"), String(process.pid));
setTimeout(() => process.exit(0), 10000);
`,
  );
  chmodSync(fake, 0o755);
  const web = await app(join(run, "pbr.sock"), { env: { ...process.env, PAPERBOATD: fake } });
  const got = await web.ask("/__paperboat/pbr/head?path=a.pbr");
  assert.equal(got.body, '{"started":true}');
  process.kill(Number(readFileSync(join(run, "pid"), "utf8")));
  web.close();
});

test("a missing file keeps the root; only a root the service no longer lists is registered again", async () => {
  const sock = join(dir, "f.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked, (req, res) => {
    if (!req.url!.includes("path=no.pbr")) return false;
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "missing", message: "no file" } }));
    return true;
  });
  const web = await app(sock);
  const registrations = () => asked.filter((a) => a.method === "POST" && a.url === "/pbr/0/roots").length;
  const head = (path: string) => web.ask(`/__paperboat/pbr/head?path=${path}`);
  for (let i = 0; i < 3; i++) {
    const answer = await head("no.pbr");
    assert.deepEqual([answer.status, JSON.parse(answer.body).error.message], [404, "no file"]);
  }
  assert.equal((await head("a.pbr")).status, 200);
  assert.deepEqual([registrations(), [...svc.held]], [1, ["r1"]]);
  svc.held.clear(); // the service no longer knows it
  assert.equal((await head("a.pbr")).status, 404);
  assert.equal((await head("a.pbr")).status, 200);
  assert.deepEqual([registrations(), [...svc.held]], [2, ["r2"]]);
  web.close();
  svc.close();
});

test("withPbrFolder: another folder is open to the service while the server writes there, and closed after it", async () => {
  const sock = join(dir, "folder.sock");
  const asked: Asked[] = [];
  const svc = await service(sock, asked, (req, res) => {
    if (!req.url!.startsWith("/pbr/0/write/w2/")) return false;
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "io", message: "a.pbr: the disk is full" } }));
    return true;
  });
  const web = await app(sock);
  await web.ask("/__paperboat/pbr/head?path=a.pbr");
  const to = { dir: join(dir, "documents"), socket: sock };
  const got = await withPbrFolder(to, async (ask) => {
    assert.deepEqual([...svc.held], ["r1", "r2"], "beside the folder the pages are on");
    await ask("POST", "write", { body: { path: "a.pbr" } });
    await ask("POST", "write/w1/results/rows", { query: { table: "main" }, body: "0,1\n" });
    await ask("PUT", "write/w1/part", { query: { part: "a b.json" }, body: "{}", type: "application/json" });
    return ask<{ url: string }>("POST", "write/w1/finish");
  });
  assert.equal(got.url, "/pbr/0/write/w1/finish?root=r2");
  assert.deepEqual([...svc.held], ["r1"]);
  const made = asked.filter((a) => a.url.startsWith("/pbr/0/write"));
  assert.deepEqual(
    made.map((a) => [a.method, a.url, a.headers["content-type"], a.headers["paperboat-pbr"], a.body]),
    [
      ["POST", "/pbr/0/write?root=r2", "application/json", "0", '{"path":"a.pbr"}'],
      ["POST", "/pbr/0/write/w1/results/rows?table=main&root=r2", "text/csv", "0", "0,1\n"],
      ["PUT", "/pbr/0/write/w1/part?part=a+b.json&root=r2", "application/json", "0", "{}"],
      ["POST", "/pbr/0/write/w1/finish?root=r2", undefined, "0", ""],
    ],
  );
  // refused: in the service's words, and the folder is closed all the same
  await assert.rejects(
    withPbrFolder(to, (ask) => ask("POST", "write/w2/finish")),
    { message: "a.pbr: the disk is full", status: 500, reason: "io" },
  );
  await assert.rejects(
    withPbrFolder({ ...to, dir: join(dir, "gone") }, () => assert.fail("no folder is open")),
    { message: "no folder", status: 404, reason: "missing" },
  );
  assert.deepEqual([...svc.held], ["r1"]);
  web.close();
  svc.close();
});
