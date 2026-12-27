import { test } from "node:test";
import assert from "node:assert/strict";
import { chordMatches } from "../src/commands/commands.ts";
import { HELP_CHORD, helpCommand, helpOrder, matches } from "../src/help/helpModel.ts";

test("help items match every word of the query", () => {
  const item = { id: "svd", title: "svd", kind: "function", summary: "singular value decomposition" };
  assert.ok(matches(item, ""));
  assert.ok(matches(item, "SVD value"));
  assert.ok(!matches(item, "svd eigen"));
});

test("F1 opens help in every app", () => {
  let opened = 0;
  const c = helpCommand(() => opened++);
  assert.equal(c.shortcut, "F1");
  assert.ok(chordMatches(HELP_CHORD, { key: "F1", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }));
  c.run();
  assert.equal(opened, 1);
});

import { combineHelp } from "../src/help/docs.ts";

test("the app's own topics come before the guides' pages", () => {
  const list = [
    { id: "a", title: "A page", guide: true },
    { id: "b", title: "A class" },
    { id: "c", title: "Another page", guide: true },
    { id: "d", title: "A block" },
  ];
  assert.deepEqual(
    helpOrder(list).map((i) => i.id),
    ["b", "d", "a", "c"],
  );
});

test("combined help asks each provider in turn", async () => {
  const a = { items: () => [{ id: "a", title: "A" }], page: (id: string) => (id === "a" ? { title: "A" } : null) };
  const b = {
    items: () => [{ id: "b", title: "B" }],
    page: (id: string) => (id === "b" ? { title: "B" } : null),
    link: () => "B",
  };
  const help = combineHelp(a, b);
  assert.deepEqual(
    (await help.items("")).map((i) => i.id),
    ["a", "b"],
  );
  assert.equal((await help.page("b"))?.title, "B");
  assert.equal(help.link?.("x"), "B");
});

test("F1's entry in Settings › Shortcuts says what the key does, under Help", async () => {
  const path = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const { build } = await import("esbuild");
  const out = path.join(import.meta.dirname, "../node_modules/.cache/help-shortcuts-test.mjs");
  await build({
    stdin: {
      contents:
        'export { ShortcutList, helpCommand, F1_DOES } from "./src/index.ts"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
  const { h, html, ShortcutList, helpCommand: help, F1_DOES } = await import(pathToFileURL(out).href);
  const page: string = html(h(ShortcutList, { commands: [help(() => {})], menus: [{ id: "view", label: "View" }] }));
  const does = F1_DOES.replaceAll("'", "&#x27;"); // as markup writes it
  assert.ok(page.includes(`<span>Help<small>${does}</small></span><kbd>F1</kbd>`), page);
});
