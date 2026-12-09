// A package's examples (paperboat#296, the P8 mockup): the offer to install one of a package you don't have, and the
// package on the ExampleBanner of one that is open. Driven in jsdom.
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
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/example-offer-test.mjs");
await build({
  stdin: {
    contents: 'export { ExampleBanner, ExampleOffer } from "./src/index.ts";',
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
const { ExampleBanner, ExampleOffer } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function render(el: unknown) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(el as never));
  const click = (e: Element) =>
    act(async () => {
      e.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    });
  return { host, root, click };
}

test("the offer: what the package adds, Install and open first, Cancel last; Install closes, then installs", async () => {
  const said: string[] = [];
  const adds = [
    { what: "Simplicial toolkit", name: "optimization" },
    { what: "Julia package", name: "JulixOptim" },
    { what: "Examples", name: "4" },
  ];
  const { host, root, click } = await render(
    h(ExampleOffer, {
      name: "LQR cart",
      pkg: "optimization",
      version: "0.2.0",
      index: "paperboatlab",
      adds,
      onInstall: () => said.push("install"),
      onClose: () => said.push("close"),
    }),
  );
  assert.equal(host.querySelector(".dialog h2")?.textContent, "Open LQR cart?");
  assert.match(
    host.querySelector(".dialog p")!.textContent!,
    /LQR cart is an example in the package optimization 0\.2\.0, which you don't have\. Install it, then open the example\?/,
  );
  assert.deepEqual(
    [...host.querySelectorAll(".example-offer-adds li")].map((li) => li.textContent),
    ["Simplicial toolkitoptimization", "Julia packageJulixOptim", "Examples4"],
  );
  assert.equal(host.querySelector(".dialog-foot")?.textContent, "From paperboatlab's index");
  const keys = [...host.querySelectorAll<HTMLButtonElement>(".dialog-actions button")];
  assert.deepEqual(
    keys.map((k) => k.firstChild?.textContent),
    ["Install and open", "Cancel"],
  );
  assert.match(keys[0].className, /\bprimary\b/);
  await click(keys[0]);
  assert.deepEqual(said, ["close", "install"]);
  await act(async () => root.unmount());
});

test("the offer while the dry run is read: a spinner, and Cancel installs nothing", async () => {
  const said: string[] = [];
  const { host, root, click } = await render(
    h(ExampleOffer, {
      name: "Beam",
      pkg: "optimization",
      onInstall: () => said.push("install"),
      onClose: () => said.push("close"),
    }),
  );
  assert.match(host.querySelector(".example-offer-wait")!.textContent!, /Reading what it adds/);
  assert.equal(host.querySelector(".dialog-foot"), null, "no index named: no line");
  await click([...host.querySelectorAll(".dialog-actions button")][1]);
  assert.deepEqual(said, ["close"]);
  await act(async () => root.unmount());
});

test("the banner: a package's example has its package after the name; one without has none", async () => {
  let { host, root } = await render(
    h(ExampleBanner, { name: "Beam sizing", pkg: "optimization 0.2.0", folder: "~/work", onCopy: () => {} }),
  );
  assert.equal(host.querySelector(".example-banner b")?.textContent, "Beam sizing");
  assert.equal(host.querySelector(".example-banner-pkg")?.textContent, "optimization 0.2.0");
  await act(async () => root.unmount());
  ({ host, root } = await render(h(ExampleBanner, { name: "01 Numerics", onCopy: () => {} })));
  assert.equal(host.querySelector(".example-banner-pkg"), null);
  await act(async () => root.unmount());
});
