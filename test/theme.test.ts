// useTheme with the system's theme, in jsdom: the theme is read while the page is first drawn and followed a moment
// later, and a change between the two counts.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { act, createElement, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";

const dom = new JSDOM("<!doctype html><div id=r></div>", { url: "http://localhost/" });
let dark = false;
const listening = new Set<() => void>();
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  matchMedia: (query: string) => ({
    get matches() {
      return dark && query === "(prefers-color-scheme: dark)";
    },
    addEventListener: (_: string, f: () => void) => listening.add(f),
    removeEventListener: (_: string, f: () => void) => listening.delete(f),
  }),
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/theme-test.mjs");
await build({
  stdin: {
    contents: 'export { useTheme } from "./src/theme/theme.tsx";',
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
const { useTheme } = await import(pathToFileURL(out).href);

test("the system turning dark between the first paint and the listening is not lost", async () => {
  function Page() {
    const shown = useTheme("system");
    // runs after the first render has read the theme, before the effect that listens
    useLayoutEffect(() => {
      dark = true;
    }, []);
    return createElement("p", null, shown);
  }
  const root = createRoot(dom.window.document.getElementById("r")!);
  await act(async () => root.render(createElement(Page)));
  assert.equal(dom.window.document.querySelector("p")!.textContent, "dark");
  assert.equal(dom.window.document.documentElement.dataset.theme, "dark");

  // and a change from then on is followed
  await act(async () => {
    dark = false;
    for (const f of listening) f();
  });
  assert.equal(dom.window.document.documentElement.dataset.theme, "light");
  await act(async () => root.unmount());
  assert.equal(listening.size, 0);
});
