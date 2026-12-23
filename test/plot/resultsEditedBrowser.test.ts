// A results file whose data was edited, in ResultsPlot (test/plot/resultsEdited.page.tsx): the Edited chip in its head,
// the list of marks with Undo where the service allows it, the edit's span shaded on the time axis; after Undo the
// file is read again, and neither chip nor shading is left. Light and dark; RESULTS_SHOTS=<dir> saves pictures.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Asked = { method: string; route: string; query: Record<string, string>; body?: string; match?: string };
const SHOTS = process.env.RESULTS_SHOTS;

test("ResultsPlot: an edited file shows Edited, its marks with Undo, and the edit's span", {
  skip: NO_CHROMIUM,
  timeout: 90_000,
}, async () => {
  const c: Chromium = await openChromium("results-edited", { width: 920, height: 540 });
  const { ev, send } = c;
  try {
    const page = await c.bundle("test/plot/resultsEdited.page.tsx", { body: "margin:0;font:13px var(--font-sans)" });
    const open = async (hash: string) => {
      await c.navigate("about:blank");
      await c.navigate(`${page}#${hash}`);
      assert.ok(await c.until("!!window.served && !!document.querySelector('.pb-results[data-edited]')"), hash);
      assert.ok(await c.until("!!document.querySelector('.pb-edited')"), `${hash}: the chip`);
      await sleep(300);
    };
    const shot = async (name: string) => {
      if (!SHOTS) return;
      const { data } = (await send("Page.captureScreenshot", { format: "png" })) as { data: string };
      writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(data, "base64"));
    };
    const press = async (sel: string) => {
      const r = await ev<{ x: number; y: number } | null>(`(() => {
        const el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      assert.ok(r, sel);
      await c.click(r.x, r.y);
      await sleep(200);
    };
    const spans = () => ev<string>("document.querySelector('.pb-results').getAttribute('data-edited')");
    const listed = () => ev<string[]>("[...document.querySelectorAll('.pb-edits li > span')].map((e) => e.innerText)");

    for (const theme of ["light", "dark"]) {
      await open(theme);
      assert.equal(await ev("document.querySelector('.pb-results-bar .pb-edited').textContent"), "Edited");
      assert.ok(await c.until("document.querySelector('.pb-results').getAttribute('data-edited') === '1'"), "shaded");
      await press(".pb-edited");
      assert.ok(await c.until("document.querySelectorAll('.pb-edits li').length === 2"), "the marks");
      await shot(`edited-${theme}`);
    }

    assert.equal(await ev("document.querySelector('.pb-edits > b').textContent"), "2 edits");
    assert.match(await ev<string>("document.querySelector('.pb-edits').innerText"), /guaranteed run, edited since/);
    const [data, renamed] = await listed();
    assert.match(data, /^Set 11 values of motor\.w\n+ada@lab · Articula · .*\d\d:\d\d\n+“Sensor spike removed”$/);
    assert.match(renamed, /^Renamed the results\n+bo@lab · Simplicial · .*14.*\d\d:\d\d$/);
    // Undo only where the service allows it
    assert.equal(await ev("document.querySelectorAll('.pb-edits li button').length"), 1);

    const rows = () => ev<number>("window.served.asked.filter((a) => a.route === 'results/rows').length");
    const read = await rows();
    await press(".pb-edits li button");
    assert.ok(await c.until("!document.querySelector('.pb-edited') && !document.querySelector('.pb-edits')"), "gone");
    assert.ok(
      await c.until("document.querySelector('.pb-results').getAttribute('data-edited') === '0'"),
      await spans(),
    );
    assert.ok((await rows()) > read, "its rows are read again");
    const [undo] = await ev<Asked[]>("window.served.asked.filter((a) => a.route === 'undo')");
    assert.deepEqual(undo, {
      method: "POST",
      route: "undo",
      query: { path: "runs/motor-step.pbr", edit: "2" },
      body: JSON.stringify({ app: "articula", app_version: "1.0" }),
      match: '"v1"',
    });
    assert.deepEqual(await ev("window.served.notices"), ["Undid “Set 11 values of motor.w”"]);

    // with a file compared, each edited one has its chip beside its name
    await open("compare");
    assert.equal(await ev("document.querySelectorAll('.pb-edited').length"), 1);
    assert.ok(await ev("!!document.querySelector('.pb-results-chip .pb-edited')"), "in the legend");

    // an app that doesn't say who it is offers no Undo
    await open("noapp");
    await press(".pb-edited");
    assert.ok(await c.until("document.querySelectorAll('.pb-edits li').length === 2"), "the marks");
    assert.equal(await ev("document.querySelectorAll('.pb-edits li button').length"), 0);
    assert.deepEqual(await ev("window.served.errors"), []);
  } finally {
    await c.close();
  }
});
