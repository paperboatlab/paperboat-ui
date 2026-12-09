// NotchError (paperboat-ui#225): a run's failure in the open notch, which Julix (.rn-err) and Simplicial
// (.run-status.status-failed) each wrote: 16 characters kept until the last drop, tight, then it gives way.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const out = path.join(import.meta.dirname, "../node_modules/.cache/notch-error-test.mjs");
await build({
  stdin: {
    contents:
      'export { NotchError } from "./src/index.ts"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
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
const { h, html, NotchError } = await import(pathToFileURL(out).href);

test("with onClick, a key (Julix's: to the line that failed); disabled when there is no line", () => {
  assert.equal(
    html(h(NotchError, { title: "UndefVarError", onClick: () => {} }, "line 12: UndefVarError")),
    '<button type="button" class="notch-error" title="UndefVarError">line 12: UndefVarError</button>',
  );
  assert.equal(
    html(h(NotchError, { title: "boom", disabled: true, onClick: () => {}, className: "rn-err" }, "boom")),
    '<button type="button" class="notch-error rn-err" title="boom" disabled="">boom</button>',
  );
});

test("without, words (Simplicial's), with the whole on hover", () => {
  assert.equal(
    html(
      h(
        NotchError,
        { title: "the solver failed at t = 2.4 s", className: "run-status" },
        "the solver failed at t = 2.4 s",
      ),
    ),
    '<span class="notch-error run-status" title="the solver failed at t = 2.4 s">the solver failed at t = 2.4 s</span>',
  );
});

test("the CSS: 16 characters or all of a shorter one, mono, the danger's text colour; it gives way only at tight", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/theme/parts.css"), "utf8");
  const rule = /\n\.notch-error \{([^}]*)\}/.exec(css)![1];
  assert.match(rule, /min-width: 16ch;\s+min-width: calc-size\(max-content, min\(size, 16ch\)\);/);
  assert.match(rule, /overflow: hidden;\s+text-overflow: ellipsis;\s+white-space: nowrap;/);
  assert.match(rule, /font: var\(--size-xs\) var\(--font-mono\);\s+color: var\(--danger-text\);/);
  assert.match(css, /button\.notch-error:not\(:disabled\):hover \{ text-decoration: underline; \}/);
  const tight = css.indexOf(':where(.notch-content[data-drop~="tight"]) .notch-error { min-width: 0; }');
  assert.ok(tight > css.indexOf("\n.notch-error {"), "after the rule it overrides, at the same weight");
  assert.doesNotMatch(css, /\.notch-error[^{]*\{[^}]*max-width/, "how wide it may grow is the app's");
});
