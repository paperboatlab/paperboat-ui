// A window and the server it was opened from (QA of paperboat 0.5.0, U2 and Julix N1): the server says who it is first
// on each connection to its event stream ({type: "server", id}, a new id each time it starts). A window whose stream
// reconnects to another id (its session stopped, then another server, or another Paperboat's, took the port) takes
// nothing more from it and says so, with Reload and Close window, instead of carrying on with the old folder. Driven
// in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
for (const k of ["innerWidth", "innerHeight"] as const) Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const) Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });

class FakeSource {
  static made: FakeSource[] = [];
  onmessage: ((m: { data: string }) => void) | null = null;
  closed = false;
  url: string;
  constructor(url: string) { this.url = url; FakeSource.made.push(this); }
  close() { this.closed = true; }
  send(data: string) { this.onmessage?.({ data }); }
}
Object.assign(globalThis, { EventSource: FakeSource });

const out = path.join(import.meta.dirname, "../node_modules/.cache/server-gone-test.mjs");
await build({
  stdin: { contents: 'export { eventStream, onServerReplaced, ServerGone } from "./src/workspace/index.ts";', resolveDir: path.join(import.meta.dirname, ".."), loader: "ts" },
  bundle: true, format: "esm", platform: "node", packages: "external", outfile: out, jsx: "automatic", logLevel: "silent",
});
const { eventStream, onServerReplaced, ServerGone } = await import(pathToFileURL(out).href);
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
  src.send('{"type":"server","id":"one"}');  // the same server after a blip: it carries on
  assert.equal(told, 0);
  assert.equal(src.closed, false);
  src.send('{"type":"server","id":"two"}');  // another server on the port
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

test("ServerGone: nothing until the server is another, then Reload and Close window", async () => {
  FakeSource.made = [];
  const host = document.getElementById("r")!, root = createRoot(host);
  const did: string[] = [];
  (dom.window as unknown as { paperboatWindow: unknown }).paperboatWindow = { platform: "linux", close: () => did.push("close"), minimize() {}, toggleMaximize() {}, onMaximized: () => () => {} };
  Object.assign(globalThis, { paperboatWindow: (dom.window as unknown as { paperboatWindow: unknown }).paperboatWindow });
  const stop = eventStream("/events-c")(() => {});
  await act(async () => root.render(h(ServerGone, { app: "Julix", url: "/events-c", reload: () => did.push("reload") })));
  assert.equal(host.querySelector(".dialog"), null);
  await act(async () => { FakeSource.made[0].send('{"type":"server","id":"one"}'); });
  assert.equal(host.querySelector(".dialog"), null);
  await act(async () => { FakeSource.made[0].send('{"type":"server","id":"two"}'); });
  const dialog = host.querySelector(".dialog");
  assert.ok(dialog, "it says so");
  assert.match(dialog.querySelector("h2")!.textContent!, /Julix/);
  assert.equal(dialog.querySelector(".dialog-head button"), null, "no ×: it can't be waved away");
  const keys = [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  assert.deepEqual(keys.map((k) => k.textContent), ["Reload", "Close window"]);
  await act(async () => { keys[0].dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  await act(async () => { keys[1].dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
  assert.deepEqual(did, ["reload", "close"]);
  await act(async () => root.unmount());
  stop();
});
