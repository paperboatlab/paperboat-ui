// ResultsPlot's More › Export in Chromium over a file the page read itself (demo/results.tsx?shell, the first plot), with
// no pbr service: each export saved where the save dialog says and written by the app (window.results.exported): CSV
// (the visible range, all), MAT, Picture PNG and SVG; Copy picture on Ctrl Shift C. A `.pbr` is the service's to make,
// so those two are off. resultsServedBrowser.test.ts has them, and Import. Light and dark; RESULTS_SHOTS=<folder> keeps
// a screenshot of the menus.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, MOD, NO_CHROMIUM, openChromium, SHIFT, sleep } from "../browser.ts";

type Box = { x: number; y: number; w: number; h: number };
type Exported = { path: string; type: string; head: string; size: number };

test("ResultsPlot: More › Export (CSV, MAT, PNG, SVG) and Copy picture, with no pbr service", {
  skip: NO_CHROMIUM,
  timeout: 150_000,
}, async () => {
  const c: Chromium = await openChromium("results-export", { width: 1200, height: 1000 });
  const { ev, send } = c;
  try {
    for (const theme of ["light", "dark"]) {
      const url = await c.bundle("demo/results.tsx", { body: "margin:0" });
      await c.navigate(`${url}?theme=${theme}&shell&still`);
      assert.ok(await c.until("window.results?.ready && document.querySelectorAll('.pb-results canvas').length === 8"));
      await sleep(300);
      const rect = (sel: string, text?: string) =>
        ev<Box | null>(`(() => {
          const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.trim() === ${JSON.stringify(text)}` : "true"});
          if (!el) return null;
          const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()`);
      const clickOn = async (sel: string, text?: string) => {
        const r = await rect(sel, text);
        assert.ok(r, `${sel} ${text ?? ""}`);
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x + r.w / 2, y: r.y + r.h / 2 });
        await c.click(r.x + r.w / 2, r.y + r.h / 2);
        await sleep(150);
      };
      // An item of More, by its label (the meta at its right left out).
      const menu = async (item: string) => {
        await clickOn("#main-plot .pb-results-bar .pb-plot-morekey");
        await clickOn(".pb-plot-pop .menu-item > span:first-child", item);
      };
      const count = () => ev<number>("window.results.exported.length");
      const last = async (n: number): Promise<Exported> => {
        assert.ok(await c.until(`window.results.exported.length >= ${n}`), `export ${n} saved`);
        return ev<Exported>(`(() => {
          const e = window.results.exported[${n - 1}];
          return { path: e.path, type: e.type, size: e.bytes.length, head: new TextDecoder("latin1").decode(e.bytes.subarray(0, 400)) };
        })()`);
      };

      // Zoom to [1, 2] (the time axis' wheel would do; the view's entry in More is exact): the visible range.
      await clickOn("#main-plot .pb-results-bar .pb-plot-morekey");
      await clickOn(".pb-plot-pop .menu-item", "Speed and command");
      let n = await count();
      let e: Exported;

      await clickOn("#main-plot .pb-results-bar .pb-plot-morekey");
      c.save("RESULTS_SHOTS", `${theme}-export-menu`, await c.shot());
      assert.deepEqual(
        await ev(
          "[...document.querySelectorAll('.pb-plot-pop .menu-item[aria-disabled=\\\"true\\\"]')].map((e) => e.textContent)",
        ),
        ["Results (.pbr), visible range…needs Paperboat", "Results (.pbr), all…needs Paperboat"],
      );
      await send("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: "Escape",
        code: "Escape",
        windowsVirtualKeyCode: 27,
      });
      await sleep(150);

      await menu("CSV, visible range");
      e = await last(++n);
      assert.equal(e.path, "/home/demo/motor-step-pole-placed-gain.csv");
      const csv = await ev<string>(`new TextDecoder().decode(window.results.exported[${n - 1}].bytes)`);
      const lines = csv.trim().split(/\r?\n/);
      assert.equal(lines[0], "t (s),Motor speed (rpm),Control (V)");
      const ts = lines.slice(1).map((l) => Number(l.split(",")[0]));
      assert.ok(ts[0] >= 0.8 && ts.at(-1)! <= 1.6, `the visible range: ${ts[0]} … ${ts.at(-1)}`);

      await menu("CSV, all");
      await last(++n);
      const all = await ev<string>(`new TextDecoder().decode(window.results.exported[${n - 1}].bytes)`);
      assert.ok(Number(all.trim().split(/\r?\n/).at(-1)!.split(",")[0]) === 5, "all: to 5 s");

      await menu("MAT…");
      e = await last(++n);
      assert.match(e.head, /^MATLAB 5\.0 MAT-file/);

      await menu("Picture, SVG");
      e = await last(++n);
      assert.match(e.head, /^<svg /);
      const svg = await ev<string>(`new TextDecoder().decode(window.results.exported[${n - 1}].bytes)`);
      assert.match(svg, theme === "dark" ? /fill="#1f1f21"/ : /fill="#ffffff"/);
      assert.match(svg, /Motor speed · rpm/);

      await menu("Picture, PNG");
      e = await last(++n);
      assert.equal(e.head.slice(1, 4), "PNG");
      assert.equal(e.type, "image/png");
      c.save(
        "RESULTS_SHOTS",
        `${theme}-picture`,
        await ev<string>(`(() => {
          const b = window.results.exported[${n - 1}].bytes;
          let s = "";
          for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
          return btoa(s);
        })()`),
      );

      // Copy picture: Ctrl Shift C with the plot focused puts a PNG on the clipboard.
      await ev(`(() => {
        window.results.copied = 0;
        navigator.clipboard.write = async (items) => { window.results.copied = (await items[0].getType("image/png")).size; };
        document.querySelector("#main-plot .pb-results").focus();
      })()`);
      await c.key("C", MOD | SHIFT);
      assert.ok(await c.until("window.results.copied > 1000"), "a PNG copied");
      assert.ok(await ev("window.results.notices.includes('Picture copied')"));

      assert.deepEqual(await ev("window.results.errors"), []);
    }
  } finally {
    await c.close();
  }
});
