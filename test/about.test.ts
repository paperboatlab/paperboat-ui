// About: the same window everywhere, save the one key a shared hub's page in a browser can't offer.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/about-test.mjs");
await build({
  stdin: {
    contents: 'export { About } from "./src/help/About.tsx";',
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
const { About } = await import(pathToFileURL(out).href);
const { createElement: h } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");

const keys = (pathname: string) => {
  Object.assign(globalThis, { location: { pathname } });
  const html = renderToStaticMarkup(
    h(About, { app: "malachite", role: "Notebooks", version: "1.0.0", repo: "paperboatlab/malachite", onClose() {} }),
  );
  return ["Copy version info", "Check for updates", "Source on GitHub"].filter((key) => html.includes(key));
};

test("Check for updates is left out on a page that a shared hub serves, and nowhere else", () => {
  assert.deepEqual(keys("/"), ["Copy version info", "Check for updates", "Source on GitHub"]);
  assert.deepEqual(keys("/h/a1b2/"), ["Copy version info", "Source on GitHub"]);
  assert.deepEqual(keys("/h/a1b2/malachite/"), ["Copy version info", "Source on GitHub"]);
  assert.deepEqual(keys("/home/me/malachite/"), ["Copy version info", "Check for updates", "Source on GitHub"]);
});
