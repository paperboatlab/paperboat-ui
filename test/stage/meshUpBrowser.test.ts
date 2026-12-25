// MeshView's `up` in Chromium (meshView.page.tsx#up): a pyramid with its tip at the top of its z stands with z up and lies
// with y up, on the screen and on paper; the view cube names that axis; the size under it is the file's either way.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import * as esbuild from "esbuild";
import { meshWorker } from "../../src/stage/build.js";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("the axis that points up, in the view, on its cube and on paper", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("mesh-up", {
    width: 700,
    height: 900,
    args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    await meshWorker({ esbuild, outfile: join(chrome.dir, "mesh-worker.js") });
    await chrome.navigate(`${await chrome.bundle("test/stage/meshView.page.tsx")}#up`);
    const inView = (i: number, what: string) =>
      `document.querySelectorAll(".mesh-view")[${i}].querySelector("${what}")`;
    /** What stands on the ground of a picture, the view cube's corner left out: its height over its width, and how wide it
     *  is near its top over near its bottom. */
    const shape = (of: string) =>
      chrome.ev<{ tall: number; tapers: number }>(`(() => {
        const from = ${of}, width = from.naturalWidth ?? from.width, height = from.naturalHeight ?? from.height;
        const g = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
        g.drawImage(from, 0, 0);
        const { data } = g.getImageData(0, 0, width, height);
        const rows = [];
        for (let y = 0; y < height; y++) {
          let first = -1, last = -1;
          for (let x = 0; x < width; x++) {
            if (!("naturalWidth" in from) && x > width - 120 && y < 150) continue;
            const i = (y * width + x) * 4;
            if ([0, 1, 2, 3].every((c) => Math.abs(data[i + c] - data[c]) < 12)) continue;
            if (first < 0) first = x;
            last = x;
          }
          if (first >= 0) rows.push([first, last]);
        }
        const wide = (part) => { const [a, b] = rows[Math.floor(part * (rows.length - 1))]; return b - a + 1; };
        const left = Math.min(...rows.map((r) => r[0])), right = Math.max(...rows.map((r) => r[1]));
        return { tall: rows.length / (right - left + 1), tapers: wide(0.15) / wide(0.75) };
      })()`);
    /** The axis whose colour is highest on the cube. */
    const cubeUp = (i: number) =>
      chrome.ev<string>(`(() => {
        const from = ${inView(i, "canvas")}, g = Object.assign(document.createElement("canvas"), { width: 110, height: 110 }).getContext("2d");
        g.drawImage(from, from.width - 110, 0, 110, 110, 0, 0, 110, 110);
        const { data } = g.getImageData(0, 0, 110, 110);
        for (let i = 0; i < data.length; i += 4) {
          const [x, y, z] = data.subarray(i, i + 3), most = Math.max(x, y, z);
          if (most - Math.min(x, y, z) > 60) return most === x ? "x" : most === y ? "y" : "z";
        }
        return "none";
      })()`);

    for (const [i, up] of ["z", "y"].entries()) {
      assert.ok(
        await chrome.until(`!!${inView(i, "canvas")} && !!${inView(i, "img.mesh-view-paper")}?.naturalWidth`, 400),
      );
      await sleep(300);
      assert.equal(
        await chrome.ev(`${inView(i, "figcaption")}.innerText`),
        "20 × 20 × 60 · 6 triangles",
        "the file's own",
      );
      assert.equal(await cubeUp(i), up);
      for (const what of ["canvas", "img.mesh-view-paper"]) {
        const { tall, tapers } = await shape(inView(i, what));
        const said = `${what} with ${up} up: ${tall} times as tall as wide, its top ${tapers} of its bottom`;
        if (up === "z") assert.ok(tall > 1.5 && tapers < 0.5, said);
        else assert.ok(tall < 1.2, said);
      }
    }
  } finally {
    await chrome.close();
  }
});
