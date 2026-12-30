// A change on a page with the kit's styles restyles what changed, not the whole page: a `:has()` on the root with `*`
// under it made Chromium restyle every element of an app each time one was added or removed, or a text changed. Every
// style sheet of the kit is loaded, and Chromium's own trace says how many elements it restyled. Skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

const SRC = path.join(import.meta.dirname, "../src");
const FRAMES = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))";
// a window's frame: rules of the kit's ask what these hold (`:has()`), so a change inside sends Chromium to them
const WINDOW = `<div class="win"><div class="bar"></div><div class="mid bay"><section class="panel"><div id="in"></div></section></div></div><div class="notch"></div><div class="toasts"></div>`;

test("an element added, removed or reworded restyles no more than that", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const page = await openChromium("restyle");
  try {
    const entry = path.join(page.dir, "restyle.page.ts");
    const sheets = fs.globSync("**/*.css", { cwd: SRC }).sort();
    // and the code editor's theme, whose rules CodeMirror puts in the page with the first editor
    fs.writeFileSync(
      entry,
      `${sheets.map((s) => `import ${JSON.stringify(path.join(SRC, s))};\n`).join("")}
import { EditorView } from "@codemirror/view";
import { paletteOf, themeExtension } from ${JSON.stringify(path.join(SRC, "editor/themes/index.ts"))};
(window as { editor?: () => void }).editor = () => {
  new EditorView({ extensions: [themeExtension(paletteOf("fleet", "light"))], parent: document.body });
};
`,
    );
    await page.navigate(await page.bundle(entry));
    // 500 elements that stay as they are around the one that changes
    await page.ev(
      `(() => { editor(); document.getElementById("root").innerHTML = ${JSON.stringify(WINDOW)} + "<div></div>".repeat(500); document.getElementById("in").innerHTML = "<div></div>".repeat(500); return ${FRAMES}; })()`,
    );

    /** How many elements Chromium restyled for `change`. */
    const restyled = async (change: string) => {
      let count = 0;
      page.on("Tracing.dataCollected", ({ value }) => {
        for (const e of value) if (e.name === "UpdateLayoutTree") count += e.args?.elementCount ?? 0;
      });
      const complete = new Promise((r) => page.on("Tracing.tracingComplete", r));
      await page.send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline"] } });
      await page.ev(`(() => { ${change}; return ${FRAMES}; })()`);
      await page.send("Tracing.end");
      await complete;
      return count;
    };
    // the count is one: a change of what every element inherits restyles them all
    const all = await restyled(`document.getElementById("root").style.fontSize = "13px"`);
    assert.ok(all > 500, `the count counts: ${all}`);
    const changes = ["root", "in"].flatMap((id) => {
      const at = `document.getElementById("${id}")`;
      return [
        // with a class, as an app's own have: a `:has()` asking for an attribute is answered by any element with one
        `${at}.append(Object.assign(document.createElement("span"), { className: "added" }))`,
        `${at}.lastChild.textContent = "reworded"`,
        `${at}.lastChild.remove()`,
        // one of each tag: a `:has()` that names one (`:has(> p …)`) restyles the page for every such element added
        ...["p", "li", "a", "img", "kbd", "code", "input", "textarea", "label", "td"].map(
          (tag) => `${at}.append(document.createElement("${tag}"))`,
        ),
      ];
    });
    for (const change of changes) {
      const count = await restyled(change);
      assert.ok(count < 10, `${change}: ${count} elements restyled`);
    }
  } finally {
    await page.close();
  }
});
