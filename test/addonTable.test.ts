// The Packages page's table of app packages: its column is "Targets", and each target shows the app's small mark as the
// file tree draws it (in the app's tone), then what they are; a kind not in the owner's list has words only.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/addon-table-test.mjs");
await build({
  stdin: {
    contents: 'export { AddonTable } from "./src/packages/Page.tsx";',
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
const { AddonTable } = await import(pathToFileURL(out).href);
const { createElement: h } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

test("the table says Targets, with the app's file-tree mark before the words", () => {
  const html = renderToStaticMarkup(
    h(AddonTable, {
      addons: [
        { kind: "toolkit", name: "control", version: "0.3.0", state: "pending" },
        { kind: "julia-package", name: "JulixPlot", version: "0.4.1", goesTo: { by: "runtime julia", label: "julia" } },
        { kind: "python-package", name: "numpy", version: "2", goesTo: { by: "runtime python", label: "python" } },
      ],
    }),
  );
  assert.match(html, /<th>Targets<\/th>/);
  assert.ok(!html.includes("Goes to"));
  assert.match(html, /aria-label="Simplicial"[^>]*>.*?<\/span>toolkits · waiting/);
  assert.match(html, /var\(--file-julix\)/);
  assert.match(html, /aria-label="Julix"/);
  assert.match(html, /<\/span>Julia packages/);
  assert.ok(!html.includes("</span>Julix"), "the app's name is the mark, not words");
  assert.match(html, /<td>Python package · python<\/td>/, "not in the list: words only, no mark");
  assert.equal((html.match(/pp-target-mark/g) ?? []).length, 2);
});
