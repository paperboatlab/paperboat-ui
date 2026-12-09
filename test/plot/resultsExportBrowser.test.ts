// ResultsPlot's ⋯ › Export and Import in Chromium (demo/results.tsx?shell, the first plot): each export saved where
// the save dialog says and written by the app (window.results.exported): Results of the shown signals (the visible
// range, all), CSV (the visible range, all), MAT, Picture PNG and SVG; Copy picture on Ctrl Shift C; Import › CSV and
// MAT make a .pbr the app opens. Light and dark; RESULTS_SHOTS=<folder> keeps a screenshot of the menus.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, SHIFT, sleep } from "../browser.ts";

type Box = { x: number; y: number; w: number; h: number };
type Exported = { path: string; type: string; head: string; size: number };

const DSRES = readFileSync(new URL("../fixtures/import/dymola_dsres.mat", import.meta.url)).toString("base64");

test("ResultsPlot: ⋯ › Export (Results, CSV, MAT, PNG, SVG), Copy picture and ⋯ › Import (CSV, MAT)", {
  skip: NO_CHROMIUM,
  timeout: 150_000,
}, async () => {
  const c: Chromium = await openChromium("results-export", { width: 1200, height: 1000 });
  const { ev, send } = c;
  try {
    await send("Page.setInterceptFileChooserDialog", { enabled: true });
    for (const theme of ["light", "dark"]) {
      const url = await c.bundle("demo/results.tsx", { body: "margin:0" });
      await c.navigate(`${url}?theme=${theme}&shell&still`);
      assert.ok(await c.until("window.results?.ready && document.querySelectorAll('.pb-results canvas').length === 6"));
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
      // An item of ⋯, by its label (the meta at its right left out).
      const menu = async (item: string, shot?: string) => {
        await clickOn("#main-plot .pb-results-bar .menu-key button");
        if (shot) c.save("RESULTS_SHOTS", `${theme}-${shot}`, await c.shot());
        await clickOn(".menu .menu-item > span:first-child", item);
      };
      const count = () => ev<number>("window.results.exported.length");
      const last = async (n: number): Promise<Exported> => {
        assert.ok(await c.until(`window.results.exported.length >= ${n}`), `export ${n} saved`);
        return ev<Exported>(`(() => {
          const e = window.results.exported[${n - 1}];
          return { path: e.path, type: e.type, size: e.bytes.length, head: new TextDecoder("latin1").decode(e.bytes.subarray(0, 400)) };
        })()`);
      };

      // Zoom to [1, 2] (the time axis' wheel would do; the view's ⋯ entry is exact): the visible range.
      await clickOn("#main-plot .pb-results-bar .menu-key button");
      await clickOn(".menu .menu-item", "Speed and command");
      let n = await count();

      await menu("Results (.pbr), visible range…", "export-menu");
      let e = await last(++n);
      assert.equal(e.path, "/home/demo/motor-step-pole-placed-gain-detail.pbr");
      assert.equal(e.head.slice(0, 2), "PK");
      assert.match(e.head, /manifest\.toml/);

      await menu("Results (.pbr), all…");
      e = await last(++n);
      assert.equal(e.path, "/home/demo/motor-step-pole-placed-gain.pbr");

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
      await c.key("C", CTRL | SHIFT);
      assert.ok(await c.until("window.results.copied > 1000"), "a PNG copied");
      assert.ok(await ev("window.results.notices.includes('Picture copied')"));

      // Import › CSV and MAT: the file picked, a .pbr made, saved and opened.
      const give = (name: string, body: string) =>
        ev(`(() => {
          const input = document.querySelector("#main-plot input[type=file]");
          const dt = new DataTransfer();
          dt.items.add(new File([${body}], ${JSON.stringify(name)}));
          input.files = dt.files;
          input.dispatchEvent(new Event("change", { bubbles: true }));
        })()`);
      await menu("CSV…");
      await give("bench.csv", JSON.stringify('"t (s)","x (m)"\n0,1\n1,2\n2,-0\n'));
      assert.ok(await c.until("window.results.imported.length === 1"), "imported a CSV");
      assert.deepEqual(await ev("window.results.imported[0]"), {
        title: "bench",
        signals: ["x"],
        path: "/home/demo/bench.pbr",
      });
      assert.ok(await c.until("!!document.querySelector('#imported-plot canvas')"));
      await menu("MAT (dsres)…");
      await give("dsres.mat", `Uint8Array.from(atob(${JSON.stringify(DSRES)}), (ch) => ch.charCodeAt(0))`);
      assert.ok(await c.until("window.results.imported.length === 2"), "imported a dsres file");
      const mat = await ev<{ title: string; signals: string[] }>("window.results.imported[1]");
      assert.equal(mat.title, "dsres");
      assert.ok(mat.signals.length > 1, `its signals: ${mat.signals.join(", ")}`);
      await sleep(300);
      c.save("RESULTS_SHOTS", `${theme}-imported`, await c.shot());
      assert.deepEqual(await ev("window.results.errors"), []);
    }
  } finally {
    await c.close();
  }
});
