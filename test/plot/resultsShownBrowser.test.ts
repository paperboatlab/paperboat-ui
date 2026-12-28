// ResultsPlot where the app chooses what is shown (resultsShown.page.tsx), in Chromium, light and dark: with none of it
// the plot is as ever; `names` and `shown` one by one and together, a colour and a dash by `line`, all changed while
// shown; the mode changed from outside; a live run; and what Export and Save view give. RESULTS_SHOTS=<dir> saves a
// shot at each step. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Box = { x: number; y: number; w: number; h: number };

test("ResultsPlot: what the app chooses to show, its lines and a renamed signal, and what is exported of it", {
  skip: NO_CHROMIUM,
  timeout: 150_000,
}, async () => {
  const c: Chromium = await openChromium("results-shown", { width: 1000, height: 800 });
  const { ev, send } = c;
  try {
    for (const theme of ["light", "dark"]) {
      const url = await c.bundle("test/plot/resultsShown.page.tsx", { body: "margin:0" });
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until("window.shown?.ready && !!document.querySelector('#plot canvas')"), "the page");
      const shot = async (name: string) => c.save("RESULTS_SHOTS", `${theme}-shown-${name}`, await c.shot());
      const count = (sel: string) => ev<number>(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
      const texts = (sel: string) =>
        ev<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
      /** What the plot strokes for its traces, once it is this. */
      const strokes = async (want: string[], what: string) => {
        const is = `JSON.stringify(window.shown.strokes()) === ${JSON.stringify(JSON.stringify(want))}`;
        await c.until(is, 60, 50);
        assert.deepEqual(await ev("window.shown.strokes()"), want, what);
      };
      const set = (props: string) => ev(`window.shown.set(${props}), true`);
      const span = async () =>
        (await ev<string>("document.querySelector('#plot .pb-results').dataset.span")).split(" ").map(Number);
      const clickOn = async (sel: string, text?: string) => {
        const r = await ev<Box | null>(`(() => {
          const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.trim() === ${JSON.stringify(text)}` : "true"});
          if (!el) return null;
          const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()`);
        assert.ok(r, `${sel} ${text ?? ""}`);
        await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x + r.w / 2, y: r.y + r.h / 2 });
        await c.click(r.x + r.w / 2, r.y + r.h / 2);
        await sleep(150);
      };
      const menu = async (item: string) => {
        await clickOn("#plot .pb-results-bar .menu-key button[aria-label='More']");
        await clickOn(".menu .menu-item > span:first-child", item);
      };
      const exported = async (item: string) => {
        const n = await ev<number>("window.shown.exported.length");
        await menu(item);
        assert.ok(await c.until(`window.shown.exported.length > ${n}`), `${item} saved`);
        return ev<string>(`window.shown.exported[${n}].text`);
      };
      const over = () =>
        ev<Box>(
          "(() => { const r = document.querySelector('#plot .u-over').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()",
        );
      const boxZoom = async (from: number, to: number) => {
        await clickOn("#plot .pb-results-bar .key", "zoom");
        const o = await over();
        const at = (k: number) => o.x + o.w * k;
        const mouse = (type: string, x: number, y: number) =>
          send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1 });
        await mouse("mousePressed", at(from), o.y + 20);
        for (let k = 1; k <= 5; k++) await mouse("mouseMoved", at(from + ((to - from) * k) / 5), o.y + 20 + k * 30);
        await mouse("mouseReleased", at(to), o.y + 170);
        await sleep(150);
        await clickOn("#plot .pb-results-bar .key", "zoom");
      };
      const chrome = async () => ({
        legend: await count("#plot .pb-results-legend"),
        chips: await count("#plot .pb-results-chip"),
        picker: await count("#plot .pb-results-pick"),
        modes: await count("#plot .pb-results-bar [role='radio'], #plot .pb-results-bar .seg"),
      });

      // None of it: the plot as ever, the renamed signal in the first run only.
      await strokes(["1", "2", "2d", "3", "3d"], "as ever");
      const usual = await chrome();
      assert.deepEqual([usual.legend, usual.chips, usual.picker], [1, 2, 1]);
      assert.ok(usual.modes > 0, "a mode switch");

      // `names` alone: the second run's speed under its own name, in the same plot, with its difference.
      await ev("window.shown.files('two', true), true");
      await strokes(["1", "1d", "2", "2d", "3", "3d"], "the renamed speed drawn");
      assert.deepEqual(await texts("#plot .pb-results-entry > button"), ["Motor speed", "Current", "Control"]);
      await clickOn("#plot .pb-results-files button.key", "Δ difference");
      assert.ok(await c.until("window.shown.strokes().length === 9"), "a difference of each, the renamed one too");
      await clickOn("#plot .pb-results-files button.key", "Δ difference");
      await ev("window.shown.files('two'), true");

      // `shown` alone: no legend, chips, picker or mode switch; the signals are the app's, and change with it.
      await set("{ shown: { mode: 'time', signals: ['motor.i'] } }");
      await strokes(["1", "1d"], "one signal");
      assert.deepEqual(await chrome(), { legend: 0, chips: 0, picker: 0, modes: 0 });
      assert.equal(await count("#plot .pb-results-bar .key"), 5, "cursors, zoom, pan, Home and ⋯");
      await set("{ shown: { mode: 'time', signals: ['ctrl.u', 'motor.i'] } }");
      await strokes(["1", "1d", "2", "2d"], "other signals, while shown");
      await clickOn("#plot .pb-results-bar .menu-key button[aria-label='More']");
      assert.ok(!(await texts(".menu .menu-item > span:first-child")).includes("Speed and command"), "no saved views");
      await c.key("Escape");
      await sleep(150);
      await set("{ shown: { mode: 'time', signals: [] } }");
      assert.ok(await c.until("document.querySelector('#plot .pb-results-note')?.textContent === 'No signal shown'"));

      // `line`: a colour and a dash by signal and file, changed while shown.
      await set(`{ shown: { mode: 'time', signals: ['ctrl.u', 'motor.i'],
        line: (s, f) => ({ colour: f ? 4 : 3, dashed: s === 'motor.i' }) } }`);
      await strokes(["4", "5", "4d", "5d"], "a colour a file, a dash a signal");
      await set(`{ shown: { mode: 'time', signals: ['ctrl.u', 'motor.i'],
        line: (s) => ({ colour: s === 'motor.i' ? 1 : 5 }) } }`);
      await strokes(["6", "6", "2", "2"], "a colour a signal, all solid");

      // All together: three lines of the app's, the renamed signal in the same plot, each readout naming its file.
      await ev("window.shown.files('two', true), true");
      const all = `{ shown: { mode: 'time', signals: ['motor.w'], line: (s, f) => ({ colour: 3 + f, dashed: !!f }) } }`;
      await set(all);
      await strokes(["4", "5d"], "both runs of the speed");
      const o = await over();
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: o.x + o.w / 2, y: o.y + o.h / 2 });
      assert.ok(await c.until("!!document.querySelector('#plot .pb-results-box.hover')"));
      assert.deepEqual(await texts("#plot .pb-results-box.hover div > span"), [
        "t",
        "motor.w (run 1)",
        "rotor.w (run 2)",
      ]);
      await shot("all");

      // Export: every file's in the CSV, the lines in the picture, the whole run and what is zoomed to.
      const csv = await exported("CSV, all");
      assert.equal(csv.split("\n")[0], "time (run 1),motor.w (run 1),time (run 2),rotor.w (run 2)");
      assert.ok(+csv.trimEnd().split("\n").at(-1)!.split(",")[0]! > 4.99, "to the run's end");
      await boxZoom(0.2, 0.4);
      const [x0, x1] = await span();
      assert.ok(x0 > 0.9 && x1 < 2.1, `zoomed: ${x0} … ${x1}`);
      const part = (await exported("CSV, visible range")).trimEnd().split("\n").slice(1);
      assert.ok(part.every((l) => !l.split(",")[0] || (+l.split(",")[0]! >= x0 && +l.split(",")[0]! <= x1)));
      assert.ok(part.length > 50 && part.length < csv.split("\n").length / 2, `${part.length} rows`);
      const svg = await exported("Picture, SVG");
      const [c4, c5] = await ev<string[]>(
        "[4, 5].map((k) => getComputedStyle(document.querySelector('#plot .pb-results')).getPropertyValue('--series-' + k).trim())",
      );
      assert.ok(svg.includes(`stroke="${c4}" stroke-width="1.5"`), "the first run's colour");
      assert.ok(
        svg.includes(`stroke="${c5}" stroke-width="1.5" stroke-linejoin="round" stroke-dasharray="6 4"`),
        "the second's, dashed",
      );
      await menu("Save view");
      const saved = await ev<{ mode: string; signals: string[]; x: number[] }>("window.shown.saved.at(-1)");
      assert.deepEqual([saved.mode, saved.signals], ["time", ["motor.w"]]);
      assert.deepEqual(saved.x, [x0, x1]);

      // The first file renamed: Save view writes that file's own id.
      await ev("window.shown.files('renamedFirst', true), true");
      await set(all);
      await strokes(["4", "5d"], "the renamed run first");
      await menu("Save view");
      assert.deepEqual(await ev("window.shown.saved.at(-1).signals"), ["rotor.w"]);

      // The mode from outside: x–y fits its own data, not the time that was zoomed to, and the first signal is x.
      await ev("window.shown.files('two', true), true");
      await set(all);
      await strokes(["4", "5d"], "back");
      await boxZoom(0.2, 0.4);
      await set(`{ shown: { mode: 'xy', signals: ['motor.i', 'motor.w'],
        line: (s, f) => ({ colour: 3 + f, dashed: !!f }) } }`);
      await strokes(["4", "5d"], "x–y, a curve a run");
      assert.ok(await c.until("+document.querySelector('#plot .pb-results').dataset.span.split(' ')[1] > 10"), "amps");
      await shot("xy");
      // a run without the x signal has no curve, rather than its next signal as x
      await set("{ shown: { mode: 'xy', signals: ['mass.s', 'motor.i', 'ctrl.u'] } }");
      await strokes(["2", "2d", "3", "3d"], "x–y of both");
      await ev("window.shown.files('two'), true");
      await set("{ shown: { mode: 'xy', signals: ['motor.w', 'motor.i', 'ctrl.u'] } }");
      await strokes(["2", "3"], "the run without x left out");

      // A live run: signals and lines changed as it runs, the window following.
      await ev("window.shown.files('live'), true");
      await set("{ shown: { mode: 'time', signals: ['motor.w'] } }");
      await strokes(["1"], "the live run");
      await set("{ shown: { mode: 'time', signals: ['motor.i', 'ctrl.u'], line: () => ({ colour: 2 }) } }");
      await strokes(["3", "3"], "changed while it runs");
      const before = (await span())[1]!;
      await ev("window.shown.live.advance(1), true");
      assert.ok(
        await c.until(`+document.querySelector('#plot .pb-results').dataset.span.split(' ')[1] > ${before + 0.9}`),
        "it follows",
      );
      await strokes(["3", "3"], "still drawn");
      const now = await exported("CSV, all");
      assert.equal(now.split("\n")[0], "time (live),motor.i (live),ctrl.u (live)");
      assert.equal(+now.trimEnd().split("\n").at(-1)!.split(",")[0]!, await ev("window.shown.live.t - 0.001"));
      await shot("live");

      // An x–y the app asks for at once: the first view's span in time is none of x–y's.
      await c.navigate(`${url}?theme=${theme}&view`);
      assert.ok(await c.until("window.shown?.ready && !!document.querySelector('#plot canvas')"), "the page again");
      await strokes(["2", "2d", "3", "3d"], "x–y from the start");
      const [from, upto] = await span();
      assert.ok(from! < 0.1 && upto! > 9, `its own data: ${from} … ${upto}`);
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until("window.shown?.ready && !!document.querySelector('#plot canvas')"), "the page again");

      // Without `shown` again, the kit's own choices are back.
      await set("{}");
      assert.ok(await c.until("!!document.querySelector('#plot .pb-results-legend')"));
      assert.equal((await chrome()).picker, 1);
    }
  } finally {
    await c.close();
  }
});
