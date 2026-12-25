// The Help window with nothing typed says what to type, and says nothing matches only of words it has searched for.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/help-window-test.mjs");
await build({
  stdin: {
    contents:
      'export { HelpWindow } from "./src/help/Help.tsx"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
const { h, html, HelpWindow } = await import(pathToFileURL(out).href);
const provider = { items: () => [], page: () => null };

test("before a search has answered, the window never says that nothing matches", () => {
  const empty: string = html(h(HelpWindow, { app: "Julix", provider, onClose: () => {} }));
  assert.match(empty, /Type a name to look it up\./);
  assert.doesNotMatch(empty, /Nothing matches/);
  assert.doesNotMatch(
    html(h(HelpWindow, { app: "Julix", provider, query: "zzz", onClose: () => {} })),
    /Nothing matches/,
  );
});
