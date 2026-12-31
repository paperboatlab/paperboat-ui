// The licence badge: where its words say only a part of the licence, the whole value is on hover.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/licence-badge-test.mjs");
await build({
  stdin: {
    contents: 'export { LicenceBadge } from "./src/packages/Page.tsx";',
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
const { LicenceBadge } = await import(pathToFileURL(out).href);
const { createElement: h } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

const badge = (license: string) => renderToStaticMarkup(h(LicenceBadge, { pkg: { license } }));

test("a noncommercial licence: the short words, the whole value on hover; another licence has no hover", () => {
  assert.match(
    badge("PolyForm-Noncommercial-1.0.0 AND GPL-3.0-only"),
    /title="PolyForm-Noncommercial-1\.0\.0 AND GPL-3\.0-only">Free for noncommercial use · PolyForm Noncommercial</,
  );
  // a licence of a package's own beside it: the value says it, the kit names no package
  const own = "PolyForm-Noncommercial-1.0.0 AND LicenseRef-Some-Package";
  assert.ok(badge(own).includes(`title="${own}">Free for noncommercial use · PolyForm Noncommercial<`));
  assert.ok(!badge("LicenseRef-Some-Package").includes("noncommercial"));
  assert.ok(!badge("GPL-3.0-only").includes("title="));
});
