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

test("an element added, removed or reworded restyles no more than that", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const page = await openChromium("restyle");
  try {
    const entry = path.join(page.dir, "restyle.page.ts");
    const sheets = fs.globSync("**/*.css", { cwd: SRC }).sort();
    fs.writeFileSync(entry, sheets.map((s) => `import ${JSON.stringify(path.join(SRC, s))};\n`).join(""));
    await page.navigate(await page.bundle(entry));
    const frames = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))";
    // 500 elements that stay as they are beside the one that changes
    await page.ev(
      `(() => { document.getElementById("root").innerHTML = "<div></div>".repeat(500); return ${frames}; })()`,
    );

    /** How many elements Chromium restyled for `change`. */
    const restyled = async (change: string) => {
      let count = 0;
      page.on("Tracing.dataCollected", ({ value }) => {
        for (const e of value) if (e.name === "UpdateLayoutTree") count += e.args?.elementCount ?? 0;
      });
      const complete = new Promise((r) => page.on("Tracing.tracingComplete", r));
      await page.send("Tracing.start", { traceConfig: { includedCategories: ["devtools.timeline"] } });
      await page.ev(`(() => { ${change}; return ${frames}; })()`);
      await page.send("Tracing.end");
      await complete;
      return count;
    };
    // the count is one: a change of what every element inherits restyles them all
    const all = await restyled(`document.getElementById("root").style.fontSize = "13px"`);
    assert.ok(all > 500, `the count counts: ${all}`);
    const root = 'document.getElementById("root")';
    for (const change of [
      `${root}.append(document.createElement("span"))`,
      `${root}.lastChild.textContent = "reworded"`,
      `${root}.lastChild.remove()`,
    ]) {
      const count = await restyled(change);
      assert.ok(count < 10, `${change}: ${count} elements restyled`);
    }
  } finally {
    await page.close();
  }
});
