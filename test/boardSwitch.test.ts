// The Board in place of a view (BoardSwitch): the view under it stays mounted, and is told that it doesn't show, so its
// window keys do nothing there: Delete on the Board removes no part of the diagram below.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/board-switch-test.mjs");
await build({
  stdin: {
    contents:
      'export { BoardSwitch } from "./src/board/BoardTabs.tsx"; export { usePanelShown } from "./src/layout/panelShown.ts"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
const { BoardSwitch, h, html, usePanelShown } = await import(pathToFileURL(out).href);

test("the view under the Board is told that it doesn't show; without the Board it shows", () => {
  const Says = ({ of }: { of: string }) => `${of} ${usePanelShown() ? "shows" : "is covered"}`;
  const page = (showBoard: boolean): string =>
    html(h(BoardSwitch, { showBoard, board: h(Says, { of: "the Board" }) }, h(Says, { of: "the diagram" })));
  assert.match(page(true), /the diagram is covered/);
  assert.match(page(true), /the Board shows/);
  assert.match(page(false), /the diagram shows/);
});
