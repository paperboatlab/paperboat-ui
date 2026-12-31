// A window and the server it was opened from (QA of paperboat 0.5.0, U2 and Julix N1): the server says who it is first
// on each connection to its event stream ({type: "server", id}, a new id each time it starts). A window whose stream
// reconnects to another id (its session stopped, then another server, or another Paperboat's, took the port) takes
// nothing more from it and says so, with Reload and Close window, instead of carrying on with the old folder. Driven
// in jsdom.
import "./ownFolders.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  location: { href: "http://page.test/events-page" }, // the page's address: the stubbed fetch answers it as the streams'
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });

/** The socket under the kit's eventSocket, driven as the stream it carries: an event, a break it comes back from by
 *  itself, or one for good (the server refused it). */
class FakeSource {
  static made: FakeSource[] = [];
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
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
  fail(forGood: boolean) {
    this.onclose?.({ code: forGood ? 4404 : 1006 });
  }
}
Object.assign(globalThis, { WebSocket: FakeSource });
/** What answers an event stream's URL when the kit asks (eventStream's answerAt); a throw is a refused connection. */
let answer: () => Response = () => {
  throw new TypeError("Failed to fetch");
};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string, init?: RequestInit) =>
  /^(\/events|http:\/\/page\.test\/)/.test(String(input)) ? answer() : realFetch(input, init)) as typeof fetch;
/** An event stream's server answers a plain request that it takes a socket. */
const takesSocket = () => new Response("", { status: 426 });
const settle = () => new Promise((r) => setTimeout(r, 0));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Past the second a broken stream's address is asked what answers there before the page decides (N3b). */
const decided = () => sleep(1300);

const out = path.join(import.meta.dirname, "../node_modules/.cache/server-gone-test.mjs");
await build({
  stdin: {
    contents:
      'export { eventStream, heardServer, onServerReplaced, serverFetch, serverReplaced, serverStopped, SERVER_HEADER, ServerGone, watchServer } from "./src/workspace/index.ts"; export { useShortcuts, useFocusMode, commandsHeld } from "./src/index.ts";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const {
  eventStream,
  heardServer,
  onServerReplaced,
  serverFetch,
  serverReplaced,
  serverStopped,
  SERVER_HEADER,
  ServerGone,
  watchServer,
  useShortcuts,
  useFocusMode,
  commandsHeld,
} = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("the stream of another server is taken no further, and those watching are told, once", () => {
  FakeSource.made = [];
  const got: unknown[] = [];
  const stop = eventStream("/events-a")((e: unknown) => got.push(e));
  let told = 0;
  const unwatch = onServerReplaced(() => told++, "/events-a");
  const src = FakeSource.made[0];
  src.send('{"type":"server","id":"one"}');
  src.send('{"type":"files"}');
  src.send('{"type":"server","id":"one"}'); // the same server after a blip: it carries on
  assert.equal(told, 0);
  assert.equal(src.closed, false);
  src.send('{"type":"server","id":"two"}'); // another server on the port
  assert.equal(told, 1);
  assert.equal(src.closed, true, "it doesn't reconnect to that one");
  src.send('{"type":"files"}');
  assert.deepEqual(got, [{ type: "files" }], "the server's hello is the kit's; nothing after the other server's");
  let late = 0;
  onServerReplaced(() => late++, "/events-a")();
  assert.equal(late, 1, "told at once when it is already so");
  unwatch();
  stop();
});

test("a shared hub's page goes on with its share started again: another id there is the same hub's", async () => {
  const at = globalThis.location as { pathname?: string };
  at.pathname = "/h/h_1/articula/";
  const stubbed = globalThis.fetch;
  try {
    let told = 0;
    const unwatch = onServerReplaced(() => told++, "/events-shared");
    assert.equal(heardServer("/events-shared", "one"), true);
    // the share is restarting: a request gets no answer, which is a lost connection and no stopped server
    globalThis.fetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await assert.rejects(serverFetch("settings", {}, "/events-shared"));
    await decided();
    assert.equal(serverStopped("/events-shared"), false);
    assert.equal(heardServer("/events-shared", "two"), true, "it started again");
    // and a request names no server, which one started since would refuse
    const sent: (string | null)[] = [];
    globalThis.fetch = (async (_: string, init?: RequestInit) => {
      sent.push(new Headers(init?.headers).get(SERVER_HEADER));
      return new Response("", { headers: { [SERVER_HEADER]: "three" } });
    }) as typeof fetch;
    assert.equal((await serverFetch("settings", {}, "/events-shared")).status, 200);
    assert.deepEqual(sent, [null]);
    assert.equal(serverReplaced("/events-shared"), false);
    assert.equal(told, 0);
    unwatch();
  } finally {
    globalThis.fetch = stubbed;
    delete at.pathname;
  }
});

test("a server that doesn't say who it is (one from before) is never taken for another", () => {
  FakeSource.made = [];
  let told = 0;
  const stop = eventStream("/events-b")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-b");
  FakeSource.made[0].send('{"type":"files"}');
  FakeSource.made[0].send('{"type":"server","id":"one"}');
  assert.equal(told, 0);
  unwatch();
  stop();
});

test("a stream that ends for good after its server said who it was: another serves the port", async () => {
  FakeSource.made = [];
  let told = 0;
  const stop = eventStream("/events-d")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-d");
  const src = FakeSource.made[0];
  src.fail(false); // before any hello: nothing known of the server, nothing said
  assert.equal(told, 0);
  src.send('{"type":"server","id":"one"}');
  answer = () => takesSocket();
  src.fail(false); // the connection broke: the browser tries again, and the server answers
  await settle();
  assert.equal(told, 0);
  await settle(); // the server answered on reconnecting
  answer = () => new Response("<html>", { headers: { "content-type": "text/html" } });
  src.fail(true); // what answers now has no event stream there (another app's server)
  await settle();
  assert.equal(told, 0, "not yet: asked again for a second");
  await decided();
  assert.equal(told, 1);
  assert.equal(serverStopped("/events-d"), false, "another answers: replaced, not stopped");
  assert.equal(src.closed, true);
  unwatch();
  stop();
});

test("a server that stopped with nothing in its place: said within the second, not when another comes (QA N2)", async () => {
  FakeSource.made = [];
  let told = 0;
  const stop = eventStream("/events-g")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-g");
  const src = FakeSource.made[0];
  src.send('{"type":"server","id":"one"}');
  answer = () => {
    throw new TypeError("Failed to fetch");
  }; // connection refused
  src.fail(false); // the browser would try again, and again
  await decided();
  assert.equal(told, 1, "the window is told within the second");
  assert.equal(serverStopped("/events-g"), true);
  assert.equal(serverReplaced("/events-g"), true, "gone: what answers next is another");
  assert.equal(src.closed, true, "no more tries");
  unwatch();
  stop();
});

test("a stream that broke while its server still answers is no other server (QA N3)", async () => {
  FakeSource.made = [];
  let told = 0;
  const stop = eventStream("/events-h")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-h");
  FakeSource.made[0].send('{"type":"server","id":"one"}');
  answer = () => takesSocket();
  FakeSource.made[0].fail(false); // a blip: the browser reconnects by itself
  await settle();
  assert.equal(told, 0);
  assert.equal(FakeSource.made.length, 1);
  FakeSource.made[0].fail(true); // one reconnect failed (a busy machine), but an event stream answers there
  await settle();
  assert.equal(told, 0, "not taken for another");
  assert.equal(FakeSource.made.length, 2, "opened again");
  assert.equal(FakeSource.made[0].closed, true);
  FakeSource.made[1].send('{"type":"server","id":"one"}'); // the same server
  assert.equal(told, 0);
  FakeSource.made[1].send('{"type":"server","id":"two"}'); // its hello says whose it is
  assert.equal(told, 1);
  unwatch();
  stop();
});

test("a refusal of half a second is the same server coming back, not one that stopped (QA N3b)", async () => {
  FakeSource.made = [];
  let told = 0;
  const stop = eventStream("/events-n")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-n");
  const src = FakeSource.made[0];
  src.send('{"type":"server","id":"one"}');
  answer = () => {
    throw new TypeError("Failed to fetch");
  }; // refused for half a second
  src.fail(false);
  await sleep(500);
  answer = () => takesSocket();
  await decided();
  assert.equal(told, 0, "no card");
  assert.equal(serverStopped("/events-n"), false);
  assert.equal(src.closed, false, "it reconnects by itself");
  src.send('{"type":"server","id":"one"}'); // the same server
  assert.equal(serverReplaced("/events-n"), false);
  unwatch();
  stop();
});

test("two answers in a row that aren't an event stream (a 502 on the reconnect and on the probe) are no other server (QA N3b)", async () => {
  FakeSource.made = [];
  let told = 0,
    asked = 0;
  const stop = eventStream("/events-o")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-o");
  FakeSource.made[0].send('{"type":"server","id":"one"}');
  answer = () => (++asked === 1 ? new Response("Bad Gateway", { status: 502 }) : takesSocket());
  FakeSource.made[0].fail(true); // dropped, and a 502 on the browser's reconnect: closed for good
  await decided();
  assert.equal(told, 0, "no card");
  assert.ok(asked >= 2, "asked again");
  assert.equal(FakeSource.made.length, 2, "opened again");
  FakeSource.made[1].send('{"type":"server","id":"one"}');
  assert.equal(serverReplaced("/events-o"), false);
  unwatch();
  stop();
});

test("a stream that never stays open where an event stream answers is, in the end, another's", async () => {
  FakeSource.made = [];
  let told = 0;
  const stop = eventStream("/events-i")(() => {});
  const unwatch = onServerReplaced(() => told++, "/events-i");
  FakeSource.made[0].send('{"type":"server","id":"one"}');
  answer = () => takesSocket();
  for (let i = 0; i < 4; i++) {
    FakeSource.made.at(-1)!.fail(true);
    await settle();
  }
  assert.equal(told, 1);
  assert.equal(FakeSource.made.length, 4, "opened again three times, no more");
  unwatch();
  stop();
});

test("ServerGone: nothing until the server is another, then Close window and Reload", async () => {
  FakeSource.made = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const did: string[] = [];
  (dom.window as unknown as { paperboatWindow: unknown }).paperboatWindow = {
    platform: "linux",
    close: () => did.push("close"),
    minimize() {},
    toggleMaximize() {},
    onMaximized: () => () => {},
  };
  Object.assign(globalThis, {
    paperboatWindow: (dom.window as unknown as { paperboatWindow: unknown }).paperboatWindow,
  });
  const stop = eventStream("/events-c")(() => {});
  await act(async () =>
    root.render(h(ServerGone, { app: "Julix", url: "/events-c", reload: () => did.push("reload") })),
  );
  assert.equal(host.querySelector(".dialog"), null);
  await act(async () => {
    FakeSource.made[0].send('{"type":"server","id":"one"}');
  });
  assert.equal(host.querySelector(".dialog"), null);
  await act(async () => {
    FakeSource.made[0].send('{"type":"server","id":"two"}');
  });
  const dialog = host.querySelector(".dialog");
  assert.ok(dialog, "it says so");
  assert.match(dialog.querySelector("h2")!.textContent!, /Julix/);
  assert.equal(dialog.querySelector(".dialog-head button"), null, "no ×: it can't be waved away");
  const keys = [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  assert.deepEqual(
    keys.map((k) => k.textContent),
    ["Close window", "Reload"],
  );
  answer = () => new Response("<html>"); // something answers at the page's address again
  await act(async () => {
    keys[1].dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    await settle();
  });
  await act(async () => {
    keys[0].dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
  });
  assert.deepEqual(did, ["reload", "close"]);
  await act(async () => root.unmount());
  stop();
});

test("ServerGone holds the window: no shortcut, press or typing of the page, only its own keys (QA K1)", async () => {
  FakeSource.made = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const did: string[] = [],
    page: string[] = [];
  const editor = document.createElement("textarea"),
    toast = document.createElement("button");
  document.body.append(editor, toast);
  editor.addEventListener("keydown", (e) => page.push(`editor ${e.key}`));
  toast.addEventListener("click", () => page.push("undo"));
  const own = (e: KeyboardEvent) => page.push(`app ${e.key}`); // a shortcut the app wrote itself
  window.addEventListener("keydown", own);
  const commands = [
    {
      id: "view.search",
      label: "Search…",
      menu: "view",
      group: "g",
      chord: { key: "k", ctrl: true },
      run: () => page.push("search"),
    },
  ];
  const Shortcuts = () => {
    useShortcuts(commands);
    return null;
  };
  const key = (at: EventTarget, k: string, init: Record<string, unknown> = {}) =>
    at.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
  const stop = eventStream("/events-j")(() => {});
  await act(async () =>
    root.render(
      h("div", null, h(Shortcuts), h(ServerGone, { app: "Julix", url: "/events-j", reload: () => did.push("reload") })),
    ),
  );
  key(editor, "k", { ctrlKey: true });
  assert.deepEqual(page, ["editor k", "app k", "search"], "before: the page's keys as ever");
  page.length = 0;
  await act(async () => {
    FakeSource.made[0].send('{"type":"server","id":"one"}');
    FakeSource.made[0].send('{"type":"server","id":"two"}');
  });
  assert.ok(host.querySelector(".dialog"));
  assert.equal(commandsHeld(), true, "the menus and the search run nothing");
  assert.equal(key(editor, "k", { ctrlKey: true }), false, "Ctrl K: stopped");
  key(editor, "n", { ctrlKey: true });
  key(editor, "x");
  key(document.body, "Alt");
  toast.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); // a toast's Undo over the scrim
  assert.deepEqual(page, [], "nothing of the page heard them");
  const reload = host.querySelector<HTMLButtonElement>(".dialog-actions button")!;
  assert.equal(key(reload, "Tab"), true, "the dialog's own keys work");
  assert.equal(key(reload, "k", { ctrlKey: true }), false, "but no chord in it");
  answer = () => new Response("<html>");
  key(editor, "F5");
  await settle();
  assert.deepEqual(did, ["reload"], "F5 is Reload");
  await act(async () => root.unmount());
  assert.equal(commandsHeld(), false);
  key(editor, "x");
  assert.deepEqual(page, ["editor x", "app x"], "let go once it's gone");
  window.removeEventListener("keydown", own);
  editor.remove();
  toast.remove();
  stop();
});

test("ServerGone holds keys heard on the window ahead of it too: focus mode's Ctrl Shift F, an app's own (paperboat-ui#261)", async () => {
  FakeSource.made = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const page: string[] = [];
  // listeners in the capture phase on the window, added before the card shows, as an app's are
  const own = (e: KeyboardEvent) => page.push(`app ${e.key}`);
  window.addEventListener("keydown", own, true);
  let hidden = { files: false, console: false };
  const Panels = () => {
    useFocusMode({
      hidden,
      onHidden: (next: typeof hidden) => {
        hidden = next;
        page.push("focus");
      },
      remember: "test.focus",
    });
    return null;
  };
  const key = (k: string, init: Record<string, unknown> = {}) =>
    document.body.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }),
    );
  const stop = eventStream("/events-m")(() => {});
  await act(async () => root.render(h("div", null, h(Panels), h(ServerGone, { app: "Julix", url: "/events-m" }))));
  key("F", { ctrlKey: true, shiftKey: true });
  assert.deepEqual(page, ["app F", "focus"], "before: the page hears its keys, Ctrl Shift F is focus mode");
  await act(async () => root.render(h("div", null, h(Panels), h(ServerGone, { app: "Julix", url: "/events-m" }))));
  page.length = 0;
  await act(async () => {
    FakeSource.made[0].send('{"type":"server","id":"one"}');
    FakeSource.made[0].send('{"type":"server","id":"two"}');
  });
  assert.ok(host.querySelector(".dialog"));
  assert.equal(key("F", { ctrlKey: true, shiftKey: true }), false, "Ctrl Shift F: stopped");
  key("x");
  assert.deepEqual(page, [], "neither focus mode nor the app's own heard them");
  assert.deepEqual(hidden, { files: true, console: true }, "the panels as they were");
  await act(async () => root.unmount());
  window.removeEventListener("keydown", own, true);
  stop();
});

test("ServerGone for a server that stopped with nothing in its place says so (QA N2)", async () => {
  FakeSource.made = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const stop = eventStream("/events-k")(() => {});
  await act(async () => root.render(h(ServerGone, { app: "Malachite", url: "/events-k" })));
  await act(async () => {
    FakeSource.made[0].send('{"type":"server","id":"one"}');
  });
  answer = () => {
    throw new TypeError("Failed to fetch");
  };
  await act(async () => {
    FakeSource.made[0].fail(false);
    await decided();
  });
  const dialog = host.querySelector(".dialog");
  assert.ok(dialog, "within the second");
  assert.match(dialog.textContent!, /Malachite stopped.*nothing answers at its address/);
  await act(async () => root.unmount());
  stop();
});

test("ServerGone's Reload and F5 do nothing while nothing answers at the page's address (paperboat#539)", async () => {
  FakeSource.made = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const did: string[] = [];
  const stop = eventStream("/events-p")(() => {});
  await act(async () =>
    root.render(h(ServerGone, { app: "Julix", url: "/events-p", reload: () => did.push("reload") })),
  );
  await act(async () => {
    FakeSource.made[0].send('{"type":"server","id":"one"}');
    FakeSource.made[0].send('{"type":"server","id":"two"}');
  });
  const reload = host.querySelector<HTMLButtonElement>(".dialog-actions .primary")!;
  const press = () =>
    act(async () => {
      reload.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
      document.body.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { key: "F5", bubbles: true, cancelable: true }),
      );
      await settle();
    });
  answer = () => {
    throw new TypeError("Failed to fetch"); // still down: a reload would be the browser's error page
  };
  await press();
  assert.deepEqual(did, []);
  assert.ok(host.querySelector(".dialog"), "the card stays");
  answer = () => new Response("<html>", { status: 503 }); // anything that answers has a page of its own to show
  await press();
  assert.deepEqual(did, ["reload", "reload"]);
  await act(async () => root.unmount());
  stop();
});

test("heardServer: the first id is the page's server, another its place taken, for good (a socket's hello)", () => {
  let told = 0;
  const unwatch = onServerReplaced(() => told++, "ws://localhost:51301");
  assert.equal(heardServer("ws://localhost:51301", "one"), true);
  assert.equal(heardServer("ws://localhost:51301", "one"), true, "the same server, reconnected");
  assert.equal(serverReplaced("ws://localhost:51301"), false);
  assert.equal(heardServer("ws://localhost:51301", "two"), false);
  assert.equal(heardServer("ws://localhost:51301", "one"), false, "and from then on");
  assert.equal(serverReplaced("ws://localhost:51301"), true);
  assert.equal(told, 1);
  assert.equal(heardServer("ws://localhost:51302", "two"), true, "each server by its own URL");
  unwatch();
});

test("serverFetch: sends the id it heard, hears the answer's, and asks another server nothing", async () => {
  const sent: (string | null)[] = [];
  let answers = "one";
  const real = globalThis.fetch;
  globalThis.fetch = (async (_: string, init?: RequestInit) => {
    sent.push(new Headers(init?.headers).get(SERVER_HEADER));
    return new Response("{}", { headers: { [SERVER_HEADER]: answers } });
  }) as typeof fetch;
  try {
    await serverFetch("/api/a", {}, "page-e");
    await serverFetch("/api/b", { method: "POST", headers: { "content-type": "application/json" } }, "page-e");
    assert.deepEqual(sent, [null, "one"], "the first asks as it is; then it names its server");
    answers = "two";
    await assert.rejects(serverFetch("/api/c", {}, "page-e"), /another server/);
    assert.equal(serverReplaced("page-e"), true);
    await assert.rejects(serverFetch("/api/d", {}, "page-e"), /another server/);
    assert.equal(sent.length, 3, "nothing more is sent");
  } finally {
    globalThis.fetch = real;
  }
});

test("serverFetch: a server with no event stream that stopped (nothing answers, for a second) is said so (Simplicial QA B4)", async () => {
  let up = true;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => {
    if (!up) throw new TypeError("Failed to fetch"); // its session stopped: nothing listens on the port
    return new Response("{}", { headers: { [SERVER_HEADER]: "one" } });
  }) as typeof fetch;
  let told = 0;
  const unwatch = onServerReplaced(() => told++, "/page-b4");
  try {
    await serverFetch("/api/poll", {}, "/page-b4");
    up = false;
    await assert.rejects(serverFetch("/api/poll", {}, "/page-b4"));
    await sleep(500);
    assert.equal(told, 0, "not at the first refusal: it asks again for a second first");
    await decided();
    assert.equal(told, 1, "the window is told");
    assert.equal(serverStopped("/page-b4"), true, "it stopped, nobody took its place");
  } finally {
    globalThis.fetch = real;
    unwatch();
  }
});

test("serverFetch: a refusal of half a second is the same server coming back, not one that stopped", async () => {
  let up = true;
  const real = globalThis.fetch;
  globalThis.fetch = (async () => {
    if (!up) throw new TypeError("Failed to fetch");
    return new Response("{}", { headers: { [SERVER_HEADER]: "one" } });
  }) as typeof fetch;
  let told = 0;
  const unwatch = onServerReplaced(() => told++, "/page-b4b");
  try {
    await serverFetch("/api/poll", {}, "/page-b4b");
    up = false;
    await assert.rejects(serverFetch("/api/poll", {}, "/page-b4b"));
    await sleep(400);
    up = true;
    await decided();
    assert.equal(told, 0);
    assert.equal(serverReplaced("/page-b4b"), false);
    await serverFetch("/api/poll", {}, "/page-b4b");
  } finally {
    globalThis.fetch = real;
    unwatch();
  }
});

test("watchServer: after its own socket ended, who answers the port, until it is another", async () => {
  class FakeSocket {
    static made: FakeSocket[] = [];
    onmessage: ((m: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    readyState = 0;
    sent: string[] = [];
    url: string;
    constructor(url: string) {
      this.url = url;
      FakeSocket.made.push(this);
    }
    send(d: string) {
      this.sent.push(d);
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
  }
  const real = (globalThis as { WebSocket?: unknown }).WebSocket;
  Object.assign(globalThis, { WebSocket: FakeSocket });
  try {
    const url = "ws://localhost:30472/f";
    assert.equal(heardServer(url, "one"), true); // the page's own socket heard its server
    const stop = watchServer(url, 5);
    FakeSocket.made[0].close(); // nothing answers: it looks again
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(FakeSocket.made.length >= 2);
    FakeSocket.made.at(-1)!.onmessage?.({ data: '{"type":"server","id":"one"}' });
    assert.equal(serverReplaced(url), false);
    await new Promise((r) => setTimeout(r, 20));
    const n = FakeSocket.made.length;
    FakeSocket.made.at(-1)!.onmessage?.({ data: '{"type":"server","id":"two"}' });
    assert.equal(serverReplaced(url), true);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(FakeSocket.made.length, n, "it stops once another answers");
    assert.deepEqual(
      FakeSocket.made.flatMap((s) => s.sent),
      [],
      "it sends nothing",
    );
    stop();
  } finally {
    Object.assign(globalThis, { WebSocket: real });
  }
});

test("ServerGone over two servers: another in the place of either is enough", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(h(ServerGone, { app: "Simplicial", url: ["page-f", "ws://localhost:51399"] })));
  heardServer("page-f", "p");
  heardServer("ws://localhost:51399", "s");
  await act(async () => {});
  assert.equal(host.querySelector(".dialog"), null);
  await act(async () => {
    heardServer("ws://localhost:51399", "s2");
  });
  assert.ok(host.querySelector(".dialog"), "the station's place was taken");
  await act(async () => root.unmount());
});

test("app-server: a hello per start, and reveal without the session's tag", async () => {
  const { serverHello, revealCommand } = await import("../src/app-server.js");
  const a = serverHello(),
    b = serverHello();
  assert.match(a, /^data: .*\n\n$/);
  const hello = JSON.parse(a.slice("data: ".length));
  assert.equal(hello.type, "server");
  assert.equal(typeof hello.id, "string");
  assert.notEqual(a, b, "a new id each start");
  const env = { PATH: "/usr/bin", PAPERBOAT_SESSION: "julix-30473-ab12", PAPERBOAT_FROM: "julix" };
  const linux = revealCommand("/x/y", "linux", env);
  assert.deepEqual([linux.command, linux.args], ["xdg-open", ["/x/y"]]);
  assert.deepEqual(linux.env, { PATH: "/usr/bin", PAPERBOAT_FROM: "julix" }, "a file manager it starts is the user's");
  assert.equal(revealCommand("/x", "darwin", env).command, "open");
  assert.equal(revealCommand("C:\\x", "win32", env).command, "explorer");
});
