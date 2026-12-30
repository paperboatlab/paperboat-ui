// ResultsPlot on a live run, in the demo (demo/results.html?still, its live section), light and dark: the window
// follows the run as rows are appended, F freezes it and A follows again, T and the trigger's settings hold it at an
// edge, the time shown's list shows the whole run, and once the run stopped it shows whole and a replay's playhead cuts
// it. The kit's Scope on the same run (its channels and settings, ResultsPlot its screen) follows, freezes, stops and
// replays alike.
// RESULTS_SHOTS=<dir> saves a shot at each step. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const PAGE = resolve("demo/results.html");

test("ResultsPlot live and the Scope on it: append, the window, freeze, trigger, the whole run, stopped and replayed", {
  skip: NO_CHROMIUM,
  timeout: 170_000,
}, async () => {
  const { build } = await import("esbuild");
  await build({
    entryPoints: ["demo/results.tsx"],
    bundle: true,
    format: "esm",
    outdir: "demo/out",
    jsx: "automatic",
    logLevel: "silent",
    loader: { ".woff2": "file", ".woff": "file", ".ttf": "file" },
  });
  const c = await openChromium("results-live", { width: 1200, height: 900, args: ["--allow-file-access-from-files"] });
  const shots = process.env.RESULTS_SHOTS;
  try {
    for (const theme of ["light", "dark"]) {
      await c.navigate(`file://${PAGE}?theme=${theme}&still`);
      assert.ok(await c.until("window.results?.ready && !!window.results.live", 200, 100), "the page");
      const ev = c.ev;
      const plot = "#live-plot .pb-results";
      await ev(`document.querySelector("${plot}").scrollIntoView(), true`);
      const frame = () => sleep(160);
      const span = async () =>
        (await ev<string>(`document.querySelector("${plot}").dataset.span`)).split(" ").map(Number);
      const status = () => ev<string>(`document.querySelector("${plot}").dataset.status`);
      // The Scope: its screen's span, the state in its row, its keys on the figure.
      const scope = "#live-scope";
      const scopeSpan = async () =>
        (await ev<string>(`document.querySelector("${scope} .pb-results").dataset.span`)).split(" ").map(Number);
      const scopeStatus = () => ev<string>(`document.querySelector("${scope} .pb-plot-state").textContent`);
      const scopeKey = async (k: string) => {
        await ev(`document.querySelector("${scope} .scope").focus(), true`);
        await c.key(k);
        await frame();
      };
      const t = () => ev<number>("window.results.live.t");
      const advance = async (s: number) => {
        await ev(`window.results.live.advance(${s}), true`);
        await frame();
      };
      const press = async (k: string) => {
        await ev(`document.querySelector("${plot}").focus(), true`);
        await c.key(k);
        await frame();
      };
      const near = (a: number[], b: number[], eps: number, what: string) =>
        assert.ok(
          a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= eps),
          `${what}: ${a.join(" ")} ≉ ${b.join(" ")}`,
        );
      const shot = async (name: string) => {
        if (shots) writeFileSync(join(shots, `live-${theme}-${name}.png`), Buffer.from(await c.shot(), "base64"));
      };
      const clickText = async (sel: string, text: string) => {
        const ok = await ev<boolean>(`(() => {
          const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}) || e.getAttribute("aria-label") === ${JSON.stringify(text)});
          if (!el) return false;
          el.click();
          return true;
        })()`);
        assert.ok(ok, `${sel} ${text}`);
        await frame();
      };
      const trigger = async (edge: string) => {
        await ev(`document.querySelector("${plot} .pb-plot-trigger").click(), true`);
        await frame();
        await clickText('.pb-plot-pop [role="radio"]', edge);
      };
      const shown = async (time: string) => {
        await ev(`document.querySelector("${plot} .pb-plotbar [data-tip='Time shown']").click(), true`);
        await frame();
        await clickText(".pb-plot-items .menu-item", time);
      };

      // Appended rows: the last 4 s follow the run's end.
      await frame();
      assert.equal(await status(), "live");
      near(await span(), [(await t()) - 0.001 - 4, (await t()) - 0.001], 1e-6, "the last 4 s at 1.5 s");
      await advance(2);
      near(await span(), [(await t()) - 4.001, (await t()) - 0.001], 1e-6, "they follow at 3.5 s");
      await shot("following");

      // The Scope follows the same run, its last 4 s (its settings'); F holds it, F again follows.
      assert.equal(await scopeStatus(), "Live");
      assert.ok(await ev(`!!document.querySelector("${scope} .scope canvas")`), "the Scope's screen");
      near(await scopeSpan(), [(await t()) - 4.001, (await t()) - 0.001], 1e-6, "the Scope follows");
      await scopeKey("f");
      assert.equal(await scopeStatus(), "Frozen");
      const scopeHeld = await scopeSpan();
      await advance(0.5);
      near(await scopeSpan(), scopeHeld, 1e-9, "the Scope frozen");
      await scopeKey("f");
      assert.equal(await scopeStatus(), "Live");
      near(await scopeSpan(), [(await t()) - 4.001, (await t()) - 0.001], 1e-6, "the Scope follows again");
      await shot("scope");

      // F holds the window while the run goes on; Home follows it again.
      await press("f");
      assert.equal(await status(), "frozen");
      const held = await span();
      await advance(1);
      near(await span(), held, 1e-9, "frozen");
      await press("a");
      assert.equal(await status(), "live");
      near(await span(), [(await t()) - 4.001, (await t()) - 0.001], 1e-6, "followed again");

      // T: a rising trigger on the first signal, at the middle of what it shows; the window holds at its edge, the
      // edge 10 % in; it moves on only at the next edge.
      await press("t");
      const trig = await ev<{ source: string; level: number; edge: string }>("window.results.triggers.at(-1)");
      assert.equal(trig.source, "motor.w");
      assert.equal(trig.edge, "rising");
      assert.equal(await status(), "triggered");
      let s = await span();
      assert.ok(Math.abs(s[1] - s[0] - 4) < 1e-9, "a window of 4 s");
      // The speed rises after each even second's step up: the edge is just after an even second.
      const edge = s[0] + 0.4;
      assert.ok(edge % 2 > 0 && edge % 2 < 0.2, `a rising edge at ${edge}`);
      await shot("triggered");
      await advance(0.5);
      near(await span(), s, 1e-9, "held at the same edge");
      await advance(2);
      s = await span();
      // The next rising edge, two seconds on (the first rose from rest, the next from below: a little later).
      const next = s[0] + 0.4;
      assert.ok(next - edge > 1.9 && next % 2 > 0 && next % 2 < 0.2, `the next edge at ${next}, after ${edge}`);
      // The trigger's settings, from its chip: falling, then off.
      await trigger("Falling");
      assert.equal((await ev<{ edge: string }>("window.results.triggers.at(-1)")).edge, "falling");
      const fall = (await span())[0] + 0.4;
      assert.ok(fall % 2 > 1 && fall % 2 < 1.2, `a falling edge at ${fall}`);
      await clickText('.pb-plot-pop [role="radio"]', "Off"); // still open
      assert.equal(await ev("window.results.triggers.at(-1) === undefined"), true, "no trigger");
      assert.equal(await status(), "live");

      // Whole run: squished from its start; and back to the last 4 s.
      await shown("Whole run");
      near(await span(), [0, (await t()) - 0.001], 1e-6, "the whole run");
      await advance(1);
      near(await span(), [0, (await t()) - 0.001], 1e-6, "still the whole run");
      await shot("whole");
      await shown("Last 4 s");
      near(await span(), [(await t()) - 4.001, (await t()) - 0.001], 1e-6, "the last 4 s again");

      // Stopped: a finished result, whole. Replayed: the window ends at the playhead.
      await clickText("#live-plot ~ .live-keys button", "Stop the run");
      assert.equal(await status(), "result");
      near(await span(), [0, (await t()) - 0.001], 1e-6, "the run whole");
      assert.equal(await scopeStatus(), "Result");
      near(await scopeSpan(), [0, (await t()) - 0.001], 1e-6, "the Scope shows the run whole");
      await ev(`(() => {
        const input = document.querySelector('input[aria-label="Playhead"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "3");
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      })()`);
      await frame();
      near(await span(), [-1, 3], 1e-6, "the window ending at the playhead");
      near(await scopeSpan(), [-1, 3], 1e-6, "the Scope's window ends at the playhead too");
      await shot("replay");
      assert.deepEqual(await ev("window.results.errors"), []);
    }
  } finally {
    await c.close();
  }
});
