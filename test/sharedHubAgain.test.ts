// The People of a shared hub's page (useSharedHub) once the hub refuses it, signed out in another tab: it asks again when
// the window comes to the front, and once a minute while it is in front, so signing in again brings the discs back.
import assert from "node:assert/strict";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { SharedHub } from "../src/workspace/SharedHub.tsx";

const dom = new JSDOM("<!doctype html><div id=r></div>", {
  url: "https://hub.example/h/alpha/julix/",
  pretendToBeVisual: true,
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  location: dom.window.location,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
let shown: "visible" | "hidden" = "visible";
Object.defineProperty(dom.window.document, "visibilityState", { get: () => shown });

// the page's clock, moved by hand
let now = 0;
let last = 0;
const timers = new Map<number, { at: number; run: () => void }>();
dom.window.setTimeout = ((run: () => void, ms = 0) => {
  timers.set(++last, { at: now + ms, run });
  return last;
}) as unknown as typeof dom.window.setTimeout;
dom.window.clearTimeout = ((id: number) => void timers.delete(id)) as typeof dom.window.clearTimeout;

// the hub: it refuses (401) until signed in again
let signedIn = false;
let asked = 0;
globalThis.fetch = (async () => {
  asked++;
  const people = [{ actor: "1", name: "Ada", color: 0, state: "here", document: "models/pendulum.jl" }];
  return signedIn
    ? Response.json({ id: "lab", name: "Furuta Lab", scripts: [], apps: [], people })
    : new Response("", { status: 401 });
}) as typeof fetch;

const out = path.join(import.meta.dirname, "../node_modules/.cache/shared-hub-again-test.mjs");
await build({
  stdin: {
    contents: 'export { useSharedHub } from "./src/workspace/SharedHub.tsx";',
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
const { useSharedHub } = (await import(pathToFileURL(out).href)) as typeof import("../src/workspace/SharedHub.tsx");
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

/** Lets the request's answer arrive and the page draw it. */
const answered = async () => {
  for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done));
};
const pass = async (ms: number) => {
  const end = now + ms;
  for (;;) {
    const [id, next] = [...timers].sort((a, b) => a[1].at - b[1].at)[0] ?? [];
    if (!next || next.at > end) break;
    timers.delete(id as number);
    now = next.at;
    await act(async () => {
      next.run();
      await answered();
    });
  }
  now = end;
};
const event = (at: EventTarget, type: string) =>
  act(async () => {
    at.dispatchEvent(new dom.window.Event(type));
    await answered();
  });

let hub: SharedHub | undefined;
function Page() {
  hub = useSharedHub("julix", "models/pendulum.jl");
  return null;
}
const root = createRoot(dom.window.document.getElementById("r") as HTMLElement);
after(() => act(async () => root.unmount()));

test("signed out in another tab and in again: the people are back as the window comes to the front", async () => {
  await act(async () => {
    root.render(h(Page));
    await answered();
  });
  assert.deepEqual([asked, hub], [1, undefined], "refused: nobody to show");
  signedIn = true;
  await event(dom.window, "focus");
  assert.equal(asked, 2, "asked again");
  assert.ok(hub, "the people are back");
  await pass(2500);
  assert.equal(asked, 3, "and followed as before");
});

test("refused, it asks once a minute while it is in front, and at once when it is in front again", async () => {
  signedIn = false;
  await pass(2500);
  assert.equal(hub, undefined);
  let was = asked;
  await pass(59_000);
  assert.equal(asked - was, 0, "not sooner than a minute");
  await pass(1000);
  assert.equal(asked - was, 1, "once a minute");
  was = asked;
  shown = "hidden";
  await event(dom.window.document, "visibilitychange");
  await pass(600_000);
  assert.equal(asked - was, 0, "not while another tab is in front");
  signedIn = true;
  shown = "visible";
  await event(dom.window.document, "visibilitychange");
  assert.equal(asked - was, 1, "at once");
  assert.ok(hub, "the people are back");
});
