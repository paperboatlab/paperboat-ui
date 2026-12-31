// Plots as a note holds them, in Chromium (resultsNote.page.tsx): x–y with one signal says so in the plot's place, a
// signal named as its id is named once, x–y's first signal is named at its axis and is no entry of the legend, a
// matrix's element is written as its name wherever it is read, and a wheel that takes Ctrl says so and leaves the page
// its plain wheel.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a plot in a note: an empty x–y says why, a name is said once and as written, the wheel takes Ctrl", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const c = await openChromium("results-note", { width: 700, height: 1150 });
  try {
    await c.navigate(await c.bundle("test/plot/resultsNote.page.tsx"));
    assert.ok(
      await c.until(
        "window.ready && [...document.querySelectorAll('.pb-results-note')].filter((e) => !e.textContent.startsWith('Reading')).length === 2",
      ),
      "the plots",
    );
    const texts = (selector: string) =>
      c.ev<string[]>(`[...document.querySelectorAll('${selector}')].map((e) => e.textContent.trim())`);
    const canvases = (id: string) => c.ev<number>(`document.querySelectorAll('#${id} canvas').length`);

    assert.deepEqual(await texts("#two .pb-results-note"), ["x–y takes two signals: pick another with Add signal"]);
    assert.deepEqual(await texts("#one .pb-results-note"), ["x–y takes two signals"], "there is no other to pick");
    assert.equal(await canvases("two"), 0, "no empty plot under the sentence");
    assert.deepEqual(await texts("#two .pb-plothead .pb-plot-signame"), [], "the one signal is the x axis");

    // three signals in x–y: two curves, and the first signal is their axis
    const keys = "#three .pb-plothead .pb-plot-signame";
    assert.deepEqual(await texts(keys), ["Euler", "exact"]);
    const axisName = () => c.ev<boolean>(`window.words.includes("minutes (min)")`);
    assert.ok(await c.until(`window.words.includes("minutes (min)")`), "the x axis says what it is");
    assert.ok(await c.until(`window.words.includes("Position[1] (m)")`), "as does a vector's first element");
    await c.ev(`(window.words.length = 0, document.querySelector('${keys}').click())`);
    assert.ok(
      await c.until(`!!document.querySelector('#three .pb-plothead [aria-pressed=false]')`),
      "the curve hidden",
    );
    await sleep(200);
    assert.deepEqual(await texts(keys), ["Euler", "exact"]);
    assert.ok(await axisName(), "and the axis stays");
    assert.deepEqual(await texts("#four .pb-plothead .pb-plot-signame"), ["Position"], "its second element is a curve");

    // an element's id has round brackets; its button, tooltip, readout and cursors say its name
    assert.deepEqual(await texts("#five .pb-plothead .pb-plot-signame"), ["R[1,1]", "R[2,1]"]);
    assert.deepEqual(
      await c.ev(`[...document.querySelectorAll('#five .pb-plothead [data-tip^="Hide"]')].map((e) => e.dataset.tip)`),
      ["Hide R[1,1]", "Hide R[2,1]"],
    );
    const [px, py] = await c.ev<[number, number]>(
      `(() => { const e = document.querySelector('#five .u-over'); e.scrollIntoView({ block: "center" });
        const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
    await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
    assert.ok(await c.until("!!document.querySelector(\"#five [aria-label='Readout']\")"), "the readout");
    const names = async (box: string) =>
      (await texts(`#five [aria-label="${box}"] div`)).slice(1).map((line) => line.replace(/ \S+ m$/, ""));
    assert.deepEqual(await names("Readout"), ["R[1,1]", "R[2,1]"]);
    await c.ev(`document.querySelector('#five .pb-results').focus(), true`);
    await c.key("c");
    assert.ok(await c.until("!!document.querySelector(\"#five [aria-label='Cursors']\")"), "the cursors");
    assert.deepEqual(await names("Cursors"), ["Δ R[1,1]", "Δ R[2,1]"]);

    const move = (id: string) => c.ev<string>(`document.querySelector('#${id} button[data-tip^="Move"]').dataset.tip`);
    assert.match(await move("two"), /^Move: drag the plot along; (Ctrl|⌘) and the wheel zoom$/);
    assert.equal(await move("one"), "Move: drag the plot along; the wheel zooms");

    // picked with Add signal, the second one makes the plot
    await c.ev(`document.querySelector('#two .pb-plot-add').click()`);
    await c.until(`!!document.querySelector('.pb-results-picker')`);
    await c.ev(`document.querySelector('.pb-results-picker input[type="search"]').focus(), true`);
    await c.key("ArrowDown");
    assert.equal(await c.ev(`document.activeElement.type`), "checkbox", "↓ from the search goes into the list");
    await c.ev(
      `[...document.querySelectorAll('.pb-results-picker label')].find((l) => l.textContent.includes('Speed')).querySelector('input').click()`,
    );
    assert.ok(await c.until(`!document.querySelector('#two .pb-results-note')`), "the sentence goes");
    assert.equal(await canvases("two"), 1);
    assert.deepEqual(await texts("#two .pb-plothead .pb-plot-signame"), ["Speed"]);
    assert.deepEqual(await texts("#two .pb-plothead .pb-plot-unit"), ["rad"]);
    await c.key("Escape");

    const wheel = async (id: string, modifiers = 0) => {
      const [x, y] = await c.ev<[number, number]>(
        `(() => { const e = document.querySelector('#${id} .u-over'); e.scrollIntoView({ block: "center" });
          const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
      );
      await c.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: -240, modifiers });
      await sleep(200);
      return c.ev<number>(`window.views.${id}`);
    };
    assert.equal(await wheel("ctrl"), 0, "a plain wheel is the page's");
    assert.equal(await wheel("ctrl", 2), 1, "with Ctrl it zooms");
    assert.equal(await wheel("any"), 1);
    const note = async (id: string) => {
      await c.ev(`document.querySelector('#${id} .pb-plot-morekey').click()`);
      await sleep(200);
      const [words] = await texts(".pb-plot-pop .pb-plot-note");
      await c.key("Escape");
      await sleep(100);
      return words!;
    };
    assert.match(await note("ctrl"), /(Ctrl|⌘) and the wheel: zoom\./);
    assert.match(await note("any"), /The wheel: zoom\./);
  } finally {
    await c.close();
  }
});
