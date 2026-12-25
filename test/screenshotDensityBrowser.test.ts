import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { test } from "node:test";
import { MOD, NO_CHROMIUM, openChromium } from "./browser.ts";

// A screenshot has its screen's own pixels: on screens of density 1, 1.5 and 2 (Chromium's --screen-info) a region of
// demo/screenshot.tsx is captured with the browser's own tab capture, a number put on it, and the picture saved as PNG
// and copied. Both have the region's size times the density, lines one of the screen's pixels wide are lines in them, and
// the number is where it was put on the page and as big as the kit draws it. Skipped where no Chromium is installed.
const TITLE = "Density test";
/** The region dragged, in the page's pixels: odd, so at 1.5 its sides fall between two of the screen's. */
const REGION = [101, 51, 601, 401];
/** Where the lines are on the page, and how many of the screen's pixels across. */
const LINES = [200, 100, 64];
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

type Look = { size: [number, number]; lines: number[]; number: [number, number, number, number] };

for (const density of [1, 1.5, 2])
  test(`a screen of density ${density}: the saved and the copied picture have its pixels, the crop and the number their places`, {
    skip: NO_CHROMIUM,
    timeout: 120_000,
  }, async () => {
    const chrome = await openChromium("density", {
      width: 1280,
      height: 800,
      args: [
        `--auto-select-tab-capture-source-by-title=${TITLE}`,
        `--screen-info={${1600 * density}x${1000 * density} devicePixelRatio=${density}}`,
      ],
    });
    const { dir, send, ev } = chrome;
    // served over http, as an app's page is: the page reads its own stylesheets to paint the marks in the image
    const server = createServer((req, res) => {
      const f = join(dir, (req.url ?? "/").split("?")[0].replace(/^\/+/, "") || "page.html");
      if (!f.startsWith(dir) || !existsSync(f)) return res.writeHead(404).end();
      res.writeHead(200, { "content-type": TYPES[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f));
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const http = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    try {
      await chrome.bundle("demo/screenshot.tsx", { head: `<title>${TITLE}</title>`, body: "margin:0" });
      const until = async (what: string, expression: string) =>
        assert.ok(await chrome.until(expression, 200), `waited for ${what}`);
      const press = async (sel: string, text: string) => {
        await chrome.settle();
        const [x, y] = await chrome.middle(
          `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`,
        );
        await chrome.click(x, y);
      };
      const mouse = (type: string, x: number, y: number) =>
        send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 });

      await send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
      await chrome.navigate(`${http}/page.html`);
      await until("the page", `!!document.querySelector('[data-help="files"]')`);
      assert.equal(await ev("devicePixelRatio"), density, "the screen's density");
      await ev(`(() => { const c = document.createElement("canvas"), [x, y, n] = ${JSON.stringify(LINES)};
        c.width = n; c.height = 40;
        c.style.cssText = "position:fixed;pointer-events:none;left:" + x + "px;top:" + y + "px;width:" + n / devicePixelRatio + "px;height:" + 40 / devicePixelRatio + "px";
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, n, 40); g.fillStyle = "#000";
        for (let i = 0; i < n; i += 2) g.fillRect(i, 0, 1, 40);
        document.body.append(c); })()`);

      // Screenshot and annotate…, A region, dragged on the frozen window
      const height = await ev<number>("innerHeight");
      await press("header button", "Screenshot and annotate");
      await until("the capture dialog", `!!document.querySelector(".shot-ask")`);
      await press(".shot-ask button", "A region");
      await press(".shot-ask button", "Capture");
      await until("the picker", `!!document.querySelector(".shot-picker")`);
      // the browser's "Sharing this tab" bar takes some of the page's height; what opens next must not move under a click
      assert.equal(await ev("innerHeight"), height, "the sharing bar is gone when the picker opens");
      // where the picture is first laid out
      await ev(`new MutationObserver((_, o) => { const r = document.querySelector(".shot-image")?.getBoundingClientRect();
        if (r) { window.first = [r.x, r.y, r.width]; o.disconnect(); } }).observe(document.body, { childList: true, subtree: true })`);
      const [x, y, w, h] = REGION;
      await mouse("mousePressed", x, y);
      await mouse("mouseMoved", x + 40, y + 40);
      await mouse("mouseMoved", x + w, y + h);
      await mouse("mouseReleased", x + w, y + h);
      await until("the annotate window", `!!document.querySelector(".shot-image svg")`);
      const view = await ev<string>(`document.querySelector(".shot-image svg").getAttribute("viewBox")`);
      assert.deepEqual(view.split(" ").map(Number), REGION, "the crop is in the page's pixels");

      // N and a click: a number; where it is, in the page's pixels, is what the list says (after the crop)
      await chrome.settle();
      await chrome.key("n");
      const [ix, iy, iw] = await ev<number[]>(
        `(() => { const r = document.querySelector(".shot-image").getBoundingClientRect(); return [r.x, r.y, r.width]; })()`,
      );
      assert.deepEqual([ix, iy, iw], await ev("window.first"), "the picture is where it was first laid out");
      await chrome.click(ix + (iw * (450 - x)) / w, iy + (iw * (300 - y)) / w);
      await until("the number", `!!document.querySelector(".shot-image .mark-number")`);
      const at = (await ev<string>(`[...document.querySelectorAll(".shot-mark code")].at(-1).textContent`))
        .match(/\d+/g)
        ?.map(Number);
      assert.ok(at && Math.abs(at[0] - 450) <= 2 && Math.abs(at[1] - 300) <= 2, `the number: ${at}`);

      // Copy, then Save… as PNG
      await chrome.key("c", MOD);
      await until("the copy", `notes.includes("Screenshot copied")`);
      await chrome.key("s", MOD);
      await until("the Save dialog", `!!document.querySelector(".shot-save")`);
      await press(".shot-save [role=radio]", "PNG");
      await press(".shot-save button", "Save");
      await until("the files", "!!window.saved");

      // each picture's size, the lines' pixels, and the box of the number's purple round where it was put
      const across = (v: number) => Math.round(v * density);
      const left = across(x),
        top = across(y);
      const look = (blob: string) =>
        ev<Look>(`(async () => { const b = await createImageBitmap(${blob}), c = document.createElement("canvas");
          c.width = b.width; c.height = b.height; const g = c.getContext("2d"); g.drawImage(b, 0, 0);
          const px = (x, y) => [...g.getImageData(x, y, 1, 1).data];
          const lines = Array.from({ length: ${LINES[2]} }, (_, i) => px(${LINES[0] * density - left} + i, ${across(LINES[1] + 8) - top})[1]);
          const r = ${across(40)}, x0 = ${across(at[0]) - left} - r, y0 = ${across(at[1]) - top} - r, d = g.getImageData(x0, y0, 2 * r, 2 * r).data;
          let box = [1e9, 1e9, -1, -1];
          for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 103) + Math.abs(d[i + 1] - 84) + Math.abs(d[i + 2] - 146) < 24) {
            const x = (i / 4) % (2 * r), y = Math.floor(i / 4 / (2 * r));
            box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + 1), Math.max(box[3], y + 1)]; }
          return { size: [b.width, b.height], lines, number: [box[0] + x0, box[1] + y0, box[2] + x0, box[3] + y0] }; })()`);
      const pictures = {
        copied: await look(`await (await navigator.clipboard.read())[0].getType("image/png")`),
        saved: await look(`await (await fetch(window.saved.find((f) => f.path.endsWith(".png")).data)).blob()`),
      };
      // the number without its ring, as the kit draws it on the page
      const disc = await ev<number>(
        `+document.querySelector(".shot-image .mark-number .mark-key").getAttribute("width")`,
      );
      for (const [name, p] of Object.entries(pictures)) {
        assert.deepEqual(
          p.size,
          [across(x + w) - left, across(y + h) - top],
          `${name}: the region in the screen's pixels`,
        );
        const wrong = p.lines.filter((v, i) => (i % 2 ? v < 235 : v > 20));
        assert.deepEqual(wrong, [], `${name}: each line is one pixel wide (${p.lines.slice(0, 8)})`);
        const [l, t, r, b] = p.number.map((v) => v / density);
        assert.ok(
          Math.abs((l + r) / 2 + x - at[0]) <= 1 && Math.abs((t + b) / 2 + y - at[1]) <= 1,
          `${name}: the number round ${at}: ${[(l + r) / 2 + x, (t + b) / 2 + y]}`,
        );
        assert.ok(
          Math.abs(r - l - disc) <= 2.5 && Math.abs(b - t - disc) <= 2.5,
          `${name}: the number's size ${r - l} × ${b - t}, not ${disc}`,
        );
      }
    } finally {
      server.close();
      await chrome.close();
    }
  });
