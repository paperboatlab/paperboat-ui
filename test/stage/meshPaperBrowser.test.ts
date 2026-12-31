// MeshView on paper in Chromium (meshView.page.tsx#paper): a print from the top of a page has the picture of every file,
// on the screen or not, as wide as its frame and on no ground; as the person turned it; and of a file that can't be read,
// or isn't drawn yet, no empty frame. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import * as esbuild from "esbuild";
import { meshWorker } from "../../src/stage/build.js";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const options = { skip: NO_CHROMIUM, timeout: 120_000 };
async function note(use: (chrome: Chromium) => Promise<void>, before = "", hash = "paper") {
  const chrome = await openChromium("mesh-paper", {
    width: 700,
    height: 600,
    args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  try {
    await meshWorker({ esbuild, outfile: join(chrome.dir, "mesh-worker.js") });
    await chrome.send("Page.enable");
    await chrome.send("Page.addScriptToEvaluateOnNewDocument", { source: before });
    await chrome.navigate(`${await chrome.bundle("test/stage/meshView.page.tsx")}#${hash}`);
    await use(chrome);
  } finally {
    await chrome.close();
  }
}
const view = (i: number) => `document.querySelectorAll(".mesh-view")[${i}]`;
const still = (i: number) => `${view(i)}.querySelector("img.mesh-view-paper")`;
const ready = (chrome: Chromium, i: number) => chrome.until(`!!${still(i)}?.naturalWidth`, 400);
/** The pictures in the PDF the browser makes of the page as it is: "width × height" of each. */
async function printed(chrome: Chromium): Promise<string[]> {
  const { data } = await chrome.send("Page.printToPDF", { paperWidth: 8.27, paperHeight: 11.69 });
  const pdf = Buffer.from(data, "base64").toString("latin1");
  // each has a second one beside it for where it is see-through, in grey
  return [...pdf.matchAll(/\/Subtype\s*\/Image\s*\/Width (\d+)\s*\/Height (\d+)\s*\/ColorSpace (\S+)/g)]
    .filter(([, , , colours]) => colours !== "/DeviceGray")
    .map(([, w, h]) => `${w} × ${h}`);
}
/** Of a picture or a canvas: what lies on its ground, as the share of its height it spans each way from the middle. */
const outline = (chrome: Chromium, of: string) =>
  chrome.ev<number[]>(`(() => {
    const from = ${of}, width = from.naturalWidth ?? from.width, height = from.naturalHeight ?? from.height;
    const g = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d");
    g.drawImage(from, 0, 0);
    const { data } = g.getImageData(0, 0, width, height);
    const span = [width, 0, height, 0];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!("naturalWidth" in from) && x > width - 110 && y < 140) continue; // the view cube and its Home key
      const i = (y * width + x) * 4;
      if ([0, 1, 2, 3].every((c) => Math.abs(data[i + c] - data[c]) < 12)) continue;
      span[0] = Math.min(span[0], x); span[1] = Math.max(span[1], x);
      span[2] = Math.min(span[2], y); span[3] = Math.max(span[3], y);
    }
    return span.map((v, i) => (v - (i < 2 ? width : height) / 2) / height);
  })()`);

test("printed from the top: every file's picture, whether or not it was on the screen", options, () =>
  note(async (chrome) => {
    assert.ok((await ready(chrome, 0)) && (await ready(chrome, 1)), "drawn while the page is idle");
    assert.ok(await chrome.until(`${view(2)}.innerText.trim() === "gone.stl isn't there."`));
    assert.equal(await chrome.ev(`document.querySelectorAll(".scene").length`), 1, "one view, of the file in sight");
    assert.equal(await chrome.ev(`${view(1)}.innerText.trim()`), "0.12 × 0.024 × 0.006 · 100 triangles");
    assert.deepEqual(await printed(chrome), ["1399 × 660", "1399 × 660"]);

    await chrome.send("Emulation.setEmulatedMedia", { media: "print" });
    const [frame, picture, ground, scene] = await chrome.ev<[number, number, string, number]>(`(() => {
      const frame = ${view(0)}.firstChild;
      return [frame.clientWidth, ${still(0)}.clientWidth, getComputedStyle(frame).backgroundColor,
        ${view(0)}.querySelector(".scene").clientWidth];
    })()`);
    assert.equal(picture, frame, "as wide as the frame, on any sheet");
    assert.equal(ground, "rgba(0, 0, 0, 0)");
    assert.equal(scene, 0, "never the canvas, which has the theme's ground and the screen's width");
    assert.deepEqual(
      await chrome.ev(`(() => {
        const g = document.createElement("canvas").getContext("2d");
        g.drawImage(${still(0)}, 0, 0);
        return [...g.getImageData(0, 0, 1, 1).data];
      })()`),
      [0, 0, 0, 0],
      "nor has the picture a ground",
    );
  }),
);

test("a turned mesh is on paper as it was turned", options, () =>
  note(async (chrome) => {
    assert.ok(await ready(chrome, 0));
    const first = await chrome.ev<string>(`${still(0)}.src`);
    const opened = await outline(chrome, still(0));
    const mouse = (type: string, x: number, y: number) =>
      chrome.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 });
    await mouse("mousePressed", 200, 200);
    await mouse("mouseMoved", 260, 160);
    await mouse("mouseReleased", 260, 160);
    assert.ok(await chrome.until(`${still(0)}.src !== ${JSON.stringify(first)} && ${still(0)}.complete`, 400));
    const canvas = await outline(chrome, `${view(0)}.querySelector("canvas")`);
    const paper = await outline(chrome, still(0));
    for (const [i, v] of paper.entries())
      assert.ok(Math.abs(v - canvas[i]!) < 0.02, `${paper} on paper, ${canvas} seen`);
    assert.ok(Math.abs(paper[1]! - opened[1]!) > 0.05, "another side than it opened with");

    // out of sight it stays as turned; back in sight it opens anew, and so does its picture
    const turned = await chrome.ev<string>(`${still(0)}.src`);
    await chrome.ev(`${view(2)}.scrollIntoView(), null`);
    assert.ok(await chrome.until(`!${view(0)}.querySelector("canvas")`));
    await sleep(300);
    assert.equal(await chrome.ev(`${still(0)}.src`), turned);
    await chrome.ev("scrollTo(0, 0), null");
    assert.ok(await chrome.until(`${still(0)}.src !== ${JSON.stringify(turned)} && ${still(0)}.complete`, 400));
    assert.deepEqual(await outline(chrome, still(0)), opened);
  }),
);

test(
  "printed before it is drawn: no empty frame",
  options,
  () =>
    note(async (chrome) => {
      assert.ok(await chrome.until(`${view(0)}.querySelector("canvas")`));
      await chrome.send("Emulation.setEmulatedMedia", { media: "print" });
      const tall = (i: number) => chrome.ev<number>(`${view(i)}.firstChild.clientHeight`);
      assert.ok((await tall(0)) > 300, "what is on the screen is there");
      assert.equal(await tall(1), 0);
    }, "requestIdleCallback = () => 0;"), // a page that never rests
);

test("ownShape: the picture for paper is as wide over its height as the view's place", options, () =>
  note(
    async (chrome) => {
      assert.ok((await ready(chrome, 0)) && (await ready(chrome, 1)));
      const [place, own, column] = await chrome.ev<number[]>(`(() => {
        const frame = ${view(0)}.firstChild, shape = (p) => p.naturalWidth / p.naturalHeight;
        return [frame.clientWidth / frame.clientHeight, shape(${still(0)}), shape(${still(1)})];
      })()`);
      assert.ok(Math.abs(own! - place!) < 0.02, `${own} of a place of ${place}`);
      assert.ok(Math.abs(column! - 2.12) < 0.02, `${column} without it`);
    },
    "",
    "own",
  ),
);
