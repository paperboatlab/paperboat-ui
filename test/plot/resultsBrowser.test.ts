// ResultsPlot in Chromium (demo/results.tsx, the mockup's motor step written and read back as a results file): wheel
// and box zoom, Move, Fit, the cursors and their deltas, the keys, Add signal, compare (Compare, a chip, the
// difference, bit-identical), X–Y and Frequency, the file's views in and Save view out, linked x; light and dark.
// RESULTS_SHOTS=<folder> keeps a screenshot of each step. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Box = { x: number; y: number; w: number; h: number };

async function page(c: Chromium, theme: string) {
  const url = await c.bundle("demo/results.tsx", { body: "margin:0" });
  await c.navigate(`${url}?theme=${theme}`);
  assert.ok(await c.until("window.results?.ready && document.querySelectorAll('.pb-results canvas').length === 8"));
  await sleep(300);
}

test("ResultsPlot: zoom, pan, Home, cursors, keys, picker, compare, modes, views and linked x", {
  skip: NO_CHROMIUM,
  timeout: 150_000,
}, async () => {
  const c = await openChromium("results", { width: 1200, height: 1000 });
  const { ev, send } = c;
  try {
    for (const theme of ["light", "dark"]) {
      await page(c, theme);
      const shot = async (name: string) => c.save("RESULTS_SHOTS", `${theme}-${name}`, await c.shot());
      const span = async (sel = "#main-plot") =>
        (await ev<string>(`document.querySelector("${sel} .pb-results").dataset.span`)).split(" ").map(Number);
      const near = (got: number[], want: number[], tol: number, what: string) =>
        assert.ok(
          Math.abs(got[0] - want[0]) <= tol && Math.abs(got[1] - want[1]) <= tol,
          `${what}: ${got.join(" … ")}, not ${want.join(" … ")}`,
        );
      const over = (sel = "#main-plot") =>
        ev<Box>(
          `(() => { const r = document.querySelector("${sel} .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
        );
      const mouse = (type: string, x: number, y: number, extra: object = {}) =>
        send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: 1, clickCount: 1, ...extra });
      const drag = async (x0: number, y0: number, x1: number, y1: number) => {
        await mouse("mousePressed", x0, y0);
        for (let k = 1; k <= 6; k++) await mouse("mouseMoved", x0 + ((x1 - x0) * k) / 6, y0 + ((y1 - y0) * k) / 6);
        await mouse("mouseReleased", x1, y1);
        await sleep(120);
      };
      const wheel = async (x: number, y: number, deltaY: number, sel = "#main-plot") => {
        await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
        await sleep(120);
        return span(sel);
      };
      const press = async (k: string, sel = "#main-plot") => {
        await ev(`document.querySelector("${sel} .pb-results").focus()`);
        await c.key(k);
        await sleep(120);
      };
      const texts = (sel: string) =>
        ev<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
      const clickOn = async (sel: string, text?: string) => {
        const r = await ev<Box | null>(`(() => {
          const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text ? `e.textContent.trim() === ${JSON.stringify(text)}` : "true"});
          if (!el) return null;
          const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
        })()`);
        assert.ok(r, `${sel} ${text ?? ""}`);
        await c.click(r.x + r.w / 2, r.y + r.h / 2);
        await sleep(150);
      };

      // The file as the mockup draws it: the whole run, the legend, the compared run bit-identical.
      near(await span(), [0, 5], 1e-9, "the whole run");
      assert.deepEqual(await texts("#main-plot .pb-plothead .pb-plot-signame"), ["Motor speed", "Current", "Control"]);
      assert.deepEqual(await texts("#main-plot .pb-plothead .pb-plot-unit"), ["rad/s", "A", "V"]);
      assert.deepEqual(
        await ev(
          `[...document.querySelectorAll("#main-plot .pb-plothead .pb-plot-signal [data-tip], #main-plot .pb-plothead .pb-plot-signal[data-tip]")].map((e) => e.dataset.tip)`,
        ),
        ["Hide Motor speed (motor.w)", "Hide Current (motor.i)", "Hide Control (ctrl.u, held)"],
      );
      const on = () =>
        ev<string[]>(
          `[...document.querySelectorAll("#main-plot .pb-plotbar :is([aria-pressed=true], [role=radio][aria-checked=true])")].map((e) => e.textContent.trim())`,
        );
      assert.deepEqual(await texts("#main-plot .pb-results-chip .tag"), ["bit-identical"]);
      await shot("start");

      // The wheel zooms about the pointer; A (or Home) goes back to the whole run.
      const b = await over();
      const zoomed = await wheel(b.x + b.w / 2, b.y + b.h / 2, -300);
      assert.ok(zoomed[1] - zoomed[0] < 5 && zoomed[0] > 0 && zoomed[1] < 5, `zoomed in: ${zoomed}`);
      await press("a");
      near(await span(), [0, 5], 1e-9, "Home");

      // Z: the box zoom tool; a box from 1 s to 2 s; Escape goes back to Move; Home.
      await press("z");
      assert.deepEqual(await on(), ["Time", "Zoom"]);
      await drag(b.x + b.w * 0.2, b.y + b.h * 0.2, b.x + b.w * 0.4, b.y + b.h * 0.8);
      near(await span(), [1, 2], 0.02, "box zoom");
      await shot("box-zoom");
      await press("Escape");
      assert.deepEqual(await on(), ["Time", "Move"]);
      await press("Home");

      // A drag pans: a fifth of the plot to the left is a second later.
      await drag(b.x + b.w * 0.6, b.y + b.h / 2, b.x + b.w * 0.4, b.y + b.h / 2);
      near(await span(), [1, 6], 0.02, "pan");
      await ev(`document.querySelector("#main-plot .pb-results").focus()`);
      await press("a");

      // C: cursors A and B with their deltas; a drag moves B.
      await press("c");
      assert.ok(await ev(`!!document.querySelector("#main-plot [aria-label='Cursors']")`), "the cursors' box");
      const before = await texts("#main-plot [aria-label='Cursors'] div");
      assert.equal(before[0], "Δt 1.667 s");
      assert.match(before[1], /^Δ Motor speed [+−][\d.]+ rad\/s$/);
      const bx = b.x + (b.w * 2) / 3;
      await drag(bx, b.y + b.h / 2, b.x + b.w * 0.8, b.y + b.h / 2);
      const after = await texts("#main-plot [aria-label='Cursors'] div");
      assert.notEqual(after[0], before[0], "B moved");
      await shot("cursors");
      await press("c");
      assert.ok(!(await ev(`!!document.querySelector("#main-plot [aria-label='Cursors']")`)));

      // The hover's readout: the time and each value.
      await mouse("mouseMoved", b.x + b.w / 2, b.y + b.h / 2, { buttons: 0 });
      await sleep(100);
      const readout = await texts("#main-plot [aria-label='Readout'] div");
      assert.match(readout[0], /^t 2\.\d+ s$/);
      assert.ok(readout.some((r) => /Motor speed [\d.]+ rad\/s/.test(r)));
      await mouse("mouseMoved", 5, 5, { buttons: 0 });

      // Add signal: the tree by path, a search, a check shows the signal.
      await clickOn("#main-plot .pb-plot-add");
      assert.deepEqual(await texts(".pb-results-picker li.group"), [
        "motor",
        "inertia",
        "coil",
        "load",
        "mass",
        "ctrl",
      ]);
      await ev(`(() => { const i = document.querySelector(".pb-results-picker input");
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        set.call(i, "posi"); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      await sleep(100);
      assert.deepEqual(await texts(".pb-results-picker label .name"), ["Position"]);
      await shot("picker");
      await clickOn(".pb-results-picker li label");
      assert.ok(await c.until(`document.querySelectorAll("#main-plot .pb-plothead .pb-plot-signame").length === 4`));
      await c.key("Escape");
      await sleep(100);
      await clickOn("#main-plot .pb-plothead .pb-plot-signame", "Position");
      assert.deepEqual(await texts("#main-plot .pb-plothead [aria-pressed='false'] .pb-plot-signame"), ["Position"]);

      // Compare: Compare adds a run (dashed, its chip); Δ draws the differences; a chip hides its run.
      const n0 = await ev<number>("window.results.compared");
      await clickOn("#main-plot .pb-plothead .key", "Compare");
      assert.ok(await c.until(`document.querySelectorAll("#main-plot .pb-results-chip").length === 3`));
      assert.equal(await ev("window.results.compared"), n0 + 1);
      assert.deepEqual(await texts("#main-plot .pb-results-chip .tag"), ["bit-identical"]);
      await clickOn("#main-plot .pb-results-files .key", "Δ Difference");
      assert.ok(
        await ev(`document.querySelector("#main-plot .pb-results-files .key").getAttribute("aria-pressed") === "true"`),
      );
      await shot("compare");
      await clickOn("#main-plot .pb-results-chip > button", "motor-step-gain.pbr");
      assert.deepEqual(await texts("#main-plot .pb-results-chip.off > button:first-child"), ["motor-step-gain.pbr"]);
      await clickOn("#main-plot .pb-results-chip .remove");
      assert.ok(await c.until(`document.querySelectorAll("#main-plot .pb-results-chip").length === 2`));

      // X–Y: speed against the others; Frequency: each spectrum, in Hz.
      await clickOn("#main-plot .seg [role=radio]", "X–Y");
      const xy = await span();
      assert.ok(xy[0] < 1 && xy[1] > 100 && xy[1] < 110, `x is the speed: ${xy}`);
      await shot("xy");
      await clickOn("#main-plot .seg [role=radio]", "Frequency");
      const f = await span();
      assert.ok(f[0] > 0 && f[1] > 10, `x is frequency: ${f}`);
      await shot("fft");
      // a unit's list, drawn before the view changed, changes the view as it is now
      await clickOn("#main-plot .pb-plothead .split-caret");
      await clickOn(".menu .menu-item", "rpm");
      assert.deepEqual(await on(), ["Frequency", "Move"]);
      assert.equal((await texts("#main-plot .pb-plothead .pb-plot-unit"))[0], "rpm");
      await clickOn("#main-plot .seg [role=radio]", "Time");
      near(await span(), [0, 5], 1e-9, "back to time");

      // The file's views in More; Save view writes the view as it is.
      await clickOn("#main-plot .pb-plot-morekey");
      await clickOn(".pb-plot-pop .menu-item", "Speed and command");
      near(await span(), [0.8, 1.6], 1e-9, "the saved view's span");
      assert.deepEqual(await texts("#main-plot .pb-plothead .pb-plot-unit"), ["rpm", "V"]);
      assert.ok(await ev(`!!document.querySelector("#main-plot [aria-label='Cursors']")`), "its cursors");
      await clickOn("#main-plot .pb-plot-morekey");
      await clickOn(".pb-plot-pop .menu-item", "Save view");
      const saved = await ev<Record<string, unknown>>("window.results.saved.at(-1)");
      assert.deepEqual(saved, {
        name: "Speed and command",
        mode: "time",
        signals: ["motor.w", "ctrl.u"],
        x: [0.8, 1.6],
        cursors: [1, 1.2],
        display_units: { "motor.w": "rpm" },
      });

      // G turns the grid off and on (More's switch says so).
      await press("g");
      await clickOn("#main-plot .pb-plot-morekey");
      assert.equal(
        await ev(`document.querySelector(".pb-plot-pop [role=switch]").getAttribute("aria-checked")`),
        "false",
      );
      await c.key("Escape");
      await press("g");

      // Linked x: a zoom in one plot moves the other.
      const la = await over("#linked-a");
      const moved = await wheel(la.x + la.w / 2, la.y + la.h / 2, -300, "#linked-a");
      near(await span("#linked-b"), moved, 1e-9, "the linked plot");
      await press("a", "#linked-a");
      near(await span("#linked-b"), [0, 5], 1e-9, "both home");
      await shot("linked");

      assert.deepEqual(await ev("window.results.errors"), []);
    }
  } finally {
    await c.close();
  }
});
