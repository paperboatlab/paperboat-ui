// The Console window (paperboat-ui#132): the log alone, or tabs with their counts, the chosen one's content and Copy all.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/console-test.mjs");
await build({
  stdin: {
    contents:
      'export { ConsoleWindow } from "./src/feedback/Console.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
const { h, html, ConsoleWindow } = await import(pathToFileURL(out).href);
const close = () => {};

test("without tabs, the window is the log alone, as before", () => {
  const m: string = html(h(ConsoleWindow, { logs: [{ level: "error", text: "boom" }], errors: 1, onClose: close }));
  assert.doesNotMatch(m, /role="tablist"/);
  assert.match(m, /boom/);
  assert.match(m, /1 line · 1 error/);
  assert.match(m, /Copy all/);
});

test("with tabs, each with its count, the chosen one shown with its words, keys and Copy all", () => {
  const tabs = [
    { value: "log", label: "Log", count: 7, content: h("p", null, "the log"), meta: "7 lines", text: () => "x" },
    {
      value: "messages",
      label: "Messages",
      count: 2,
      content: h("p", null, "the messages"),
      meta: "2 errors",
      tools: h("button", null, "Check model"),
    },
    { value: "none", label: "Empty", count: 0, content: null },
  ];
  const first: string = html(h(ConsoleWindow, { tabs, onClose: close }));
  assert.match(first, /role="tablist"/);
  assert.deepEqual(
    [...first.matchAll(/role="tab"[^>]*>(.*?)<\/button>/g)].map((x) => x[1]),
    ["Log<small>7</small>", "Messages<small>2</small>", "Empty"],
    "a count of 0 shows no badge",
  );
  assert.match(first, /the log/);
  assert.doesNotMatch(first, /the messages/);
  assert.match(first, /Copy all/);
  assert.match(first, /7 lines/);
  const second: string = html(h(ConsoleWindow, { tabs, tab: "messages", onClose: close }));
  assert.match(second, /aria-selected="true"[^>]*>Messages/);
  assert.match(second, /the messages/);
  assert.match(second, /Check model/);
  assert.match(second, /2 errors/);
  assert.doesNotMatch(second, /Copy all/, "a tab without text has no Copy all");
});
