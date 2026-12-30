// settings.json over HTTP and the page's one event stream (paperboat-ui#161), as Julix's and Malachite's servers
// serve them: GET and PUT /api/settings, a keepalive PUT as the page goes, `{type: "settings"}` pushed on /events.
import assert from "node:assert/strict";
import { test } from "node:test";
import { eventStream, SERVER_HEADER } from "../src/workspace/server.ts";
import { httpSettingsIO } from "../src/workspace/settings.ts";

type Call = { url: string; method?: string; body?: unknown; keepalive?: boolean; server?: string | null };
function fakeFetch(answer: (c: Call) => { status?: number; json: unknown }) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const c = {
      url,
      method: init.method,
      body: init.body ? JSON.parse(init.body as string) : undefined,
      keepalive: init.keepalive,
      server: new Headers(init.headers).get(SERVER_HEADER),
    };
    calls.push(c);
    const { status = 200, json } = answer(c);
    return { ok: status < 400, status, statusText: "Bad", headers: new Headers(), json: async () => json } as Response;
  }) as typeof fetch;
  return calls;
}

class FakeSource {
  static made: FakeSource[] = [];
  onmessage: ((m: { data: string }) => void) | null = null;
  closed = false;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSource.made.push(this);
  }
  close() {
    this.closed = true;
  }
  send(data: string) {
    this.onmessage?.({ data: `data: ${data}\n\n` });
  }
}
// the socket under the kit's eventSocket, and the address it is opened beside
Object.assign(globalThis, { WebSocket: FakeSource, location: { href: "http://page.test/" } });

test("one stream per URL for the page, however many listen; closed when the last one stops", () => {
  FakeSource.made = [];
  const listen = eventStream("/events");
  const a: unknown[] = [],
    b: unknown[] = [];
  const stopA = listen((e) => a.push(e)),
    stopB = listen((e) => b.push(e));
  assert.equal(FakeSource.made.length, 1);
  const src = FakeSource.made[0];
  src.send('{"type":"files"}');
  src.send("not ours");
  assert.deepEqual(a, [{ type: "files" }]);
  assert.deepEqual(b, [{ type: "files" }]);
  stopA();
  assert.equal(src.closed, false);
  stopB();
  assert.equal(src.closed, true);
  const stopC = listen(() => {});
  assert.equal(FakeSource.made.length, 2, "a new one once all had stopped");
  stopC();
});

test("the settings file over HTTP: get, put, the keepalive flush, and the pushed file", async () => {
  FakeSource.made = [];
  const calls = fakeFetch((c) =>
    c.method === "PUT" && (c.body as Record<string, unknown>).bad
      ? { status: 400, json: { error: "theme must be light or dark" } }
      : { json: { rev: 3, theme: "dark" } },
  );
  const io = httpSettingsIO({
    listen: eventStream("/events"),
    legacyName: "julix.toml",
    legacy: async () => ({ "editor.vim": true }),
  });
  assert.deepEqual(await io.get(), { rev: 3, theme: "dark" });
  assert.deepEqual(await io.put({ theme: "dark" }), { rev: 3, theme: "dark" });
  await assert.rejects(io.put({ bad: true }), /theme must be light or dark/);
  io.flush!({ theme: "light" });
  assert.deepEqual(
    calls.map((c) => [c.method ?? "GET", c.url, c.keepalive ?? false]),
    [
      ["GET", "/api/settings", false],
      ["PUT", "/api/settings", false],
      ["PUT", "/api/settings", false],
      ["PUT", "/api/settings", true],
    ],
  );
  assert.deepEqual(calls[3].body, { theme: "light" });
  assert.equal(io.legacyName, "julix.toml");
  assert.deepEqual(await io.legacy!(), { "editor.vim": true });
  const seen: unknown[] = [];
  const stop = io.watch!((s) => seen.push(s));
  FakeSource.made[0].send('{"type":"settings","settings":{"rev":4}}');
  FakeSource.made[0].send('{"type":"files"}');
  assert.deepEqual(seen, [{ rev: 4 }]);
  stop();
  // another server's address
  fakeFetch(() => ({ json: {} }));
  const other = httpSettingsIO({ url: "/settings" });
  const c2 = fakeFetch(() => ({ json: {} }));
  await other.get();
  assert.equal(c2[0].url, "/settings");
  assert.equal(other.watch, undefined, "no stream, no watch");
});

test("the settings go to the page's own server only: named, and nothing once another took its place (U2)", async () => {
  FakeSource.made = [];
  const calls = fakeFetch(() => ({ json: { rev: 1 } }));
  const listen = eventStream("/events-u2");
  const io = httpSettingsIO({ listen, server: "/events-u2" });
  const stop = listen(() => {});
  FakeSource.made[0].send('{"type":"server","id":"one"}');
  await io.get();
  assert.equal(calls[0].server, "one", "the request names the server the page heard");
  FakeSource.made[0].send('{"type":"server","id":"two"}'); // another server on the port
  io.flush!({ theme: "dark" });
  await assert.rejects(io.put({ theme: "dark" }), /another server/);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.length, 1, "neither the flush nor the put is sent");
  stop();
});
