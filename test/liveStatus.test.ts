// LiveStatus: the words for how a live text stands, and Retry save while it isn't saved. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/live-status-test.mjs");
await build({
  stdin: {
    contents: 'export { LiveStatus } from "./src/index.ts";',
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
const { LiveStatus } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("says the hub's answer, else why, else the head word; Retry save while not saved", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let saves = 0;
  const onSave = () => saves++;
  const show = async (status: object, answered?: string) => {
    await act(async () => root.render(h(LiveStatus, { status, answered, onSave })));
    return { said: host.querySelector("[role=status]"), key: host.querySelector("button") };
  };

  let { said, key } = await show({ joined: true, head: "saved" });
  assert.equal(said!.textContent, "saved");
  assert.equal(said!.className, "lbl");
  assert.equal(key, null);

  ({ said, key } = await show({ joined: true, head: "not saved", why: "The disk is full." }));
  assert.equal(said!.textContent, "The disk is full.");
  assert.equal(said!.className, "lbl sentence");
  assert.equal(key!.textContent, "Retry save");
  await act(async () => key!.click());
  assert.equal(saves, 1);

  ({ said } = await show({ joined: true, head: "not saved", why: "The disk is full." }, "The file is read-only."));
  assert.equal(said!.textContent, "The file is read-only.", "the answer to the save asked for here goes first");

  ({ said, key } = await show({ joined: true, head: "not saved", away: true }, "The file is read-only."));
  assert.equal(said!.textContent, "Disconnected");
  assert.equal(key!.disabled, true, "no save while the server is out of reach");

  ({ key } = await show({ joined: false, head: "not saved" }));
  assert.equal(key, null, "nothing of this window's before it has joined");

  ({ said, key } = await show({ joined: true, head: "not saved", off: true }));
  assert.deepEqual([said, key], [null, null], "a page that can't go on: the app says what to do");
  await act(async () => root.unmount());
});
