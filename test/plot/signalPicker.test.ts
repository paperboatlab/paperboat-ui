// The signal picker of one signal (a card's, a From series block's): each row says the signal once.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../../node_modules/.cache/signal-picker-test.mjs");
await build({
  stdin: {
    contents:
      'export { SignalPicker } from "./src/plot/resultsplot/ResultsPicker.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
    resolveDir: path.join(import.meta.dirname, "../.."),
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
const { h, html, SignalPicker } = await import(pathToFileURL(out).href);

test("a row writes a signal's id only when its name and groups do not already say it", () => {
  const signals = [
    { id: "pos", table: "main", type: "f64" },
    { id: "motor.w", path: "motor.w", table: "main", type: "f64" },
    { id: "v1", path: "motor.i", table: "main", type: "f64" },
    { id: "v2", name: "speed", table: "main", type: "f64" },
    { id: "R(1,1)", name: "R[1,1]", table: "main", type: "f64" },
  ];
  const results = { signals, table: () => ({ rows: 3 }) };
  const m: string = html(h(SignalPicker, { results, onPick: () => {} }));
  const row = (id: string) =>
    m
      .split(`data-signal="${id}"`)[1]
      .split("</button>")[0]
      .replace(/<[^>]*>/g, "|");
  assert.doesNotMatch(row("pos"), /\|pos\|.*\|pos\|/);
  assert.doesNotMatch(row("motor.w"), /motor\.w/);
  assert.match(row("v1"), /\|i\|.*\|v1\|/);
  assert.match(row("v2"), /\|speed\|.*\|v2\|/);
  // an element's id is its name with round brackets, which an id has to have: nothing to read beside it
  assert.match(row("R(1,1)"), /\|R\[1,1\]\|/);
  assert.doesNotMatch(row("R(1,1)"), /R\(1,1\)/);
});
