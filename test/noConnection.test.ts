// NoConnection: a loss is said once it lasts a moment, with Try now, and no longer once the server answers. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
const out = path.join(import.meta.dirname, "../node_modules/.cache/no-connection-test.mjs");
await build({
  stdin: {
    contents: 'export { NoConnection } from "./src/index.ts";',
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
const { NoConnection } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("a short break isn't said; one that lasts is, with Try now; it goes once the server answers", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const host = document.getElementById("r")!,
    root = createRoot(host);
  let tried = 0;
  const onTry = () => tried++;
  const show = (up: boolean) => act(async () => root.render(h(NoConnection, { up, onTry })));
  const pass = (ms: number) => act(async () => mock.timers.tick(ms));

  await show(false);
  await pass(600);
  assert.equal(host.textContent, "");
  await show(true);
  await pass(600);
  assert.equal(host.textContent, "", "back within the moment: never said");

  await show(false);
  await pass(600);
  assert.equal(host.textContent, "", "the wait starts anew with each loss");
  await pass(100);
  assert.equal(host.querySelector("p")!.textContent, "No connection · You can keep typing");
  const key = host.querySelector("button")!;
  assert.equal(key.textContent, "Try now");
  await act(async () => key.click());
  assert.equal(tried, 1);

  await show(true);
  assert.equal(host.textContent, "");
  await show(false);
  assert.equal(host.textContent, "", "the next loss waits its moment again");
  await act(async () => root.unmount());
  mock.timers.reset();
});
