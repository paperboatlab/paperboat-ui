// A setting's row, and the list of pages beside the rows.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/setting-row-test.mjs");
await build({
  stdin: {
    contents:
      'export { SettingRow, SettingsNav } from "./src/settings/Settings.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  loader: { ".css": "empty" },
  logLevel: "silent",
});
const { h, html, SettingRow, SettingsNav } = await import(pathToFileURL(out).href);

test("a row that doesn't apply is greyed and can say why; its dot says it differs", () => {
  const row = html(
    h(SettingRow, { label: "T", className: "isset", title: "enable = withT", off: true, changed: "Set here" }, "x"),
  );
  assert.match(row, /^<div class="set-row isset off" title="enable = withT">/);
  assert.match(row, /<i class="set-dot" role="img" aria-label="Set here" title="Set here">/);
  assert.match(html(h(SettingRow, { label: "T" }, "x")), /^<div class="set-row">/);
});

test("the list of pages says which is on show", () => {
  const nav = html(
    h(SettingsNav, {
      label: "Slide settings groups",
      pages: [
        { id: "page", label: "Page", icon: "note" },
        { id: "text", label: "Text", icon: "note" },
      ],
      page: "text",
      onPage: () => {},
    }),
  );
  assert.match(nav, /^<nav class="settings-nav" aria-label="Slide settings groups">/);
  assert.equal(nav.match(/aria-current="page"[^>]*>(?:<svg.*?<\/svg>)?([^<]+)</)?.[1], "Text");
});
