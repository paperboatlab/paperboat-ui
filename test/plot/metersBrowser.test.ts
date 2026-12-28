// The Board's Gauge and Level (meters.page.tsx), in Chromium: what a reader hears, where the needle and the bar stand,
// outside their ranges too, and what a small card leaves out. METER_SHOTS=<dir> saves the page. Skipped where no
// Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

/** Each card's meter as it is read out. */
const METERS = `Object.fromEntries([...document.querySelectorAll("[id] [role=meter]")].map((m) => [m.closest("[id]").id,
  ["aria-label", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"].map((a) => m.getAttribute(a)).join("|")]))`;
/** Each gauge's needle: the angle it points at, degrees clockwise from the top; null without one. */
const NEEDLES = `Object.fromEntries([...document.querySelectorAll(".gauge-instrument")].map((g) => {
  const n = g.querySelector("line.dial-needle");
  return [g.closest("[id]").id, n && Math.round(Math.atan2(n.x2.baseVal.value, -n.y2.baseVal.value) * 180 / Math.PI)];
}))`;
/** Each level's bar: its start and end as parts of the scale, and whether it has the danger colour. */
const BARS = `Object.fromEntries([...document.querySelectorAll(".level-instrument")].map((l) => {
  const track = l.querySelector(".dial-track").getBoundingClientRect(), bar = l.querySelector(".dial-bar");
  if (!bar) return [l.closest("[id]").id, null];
  const r = bar.getBoundingClientRect(), probe = bar.appendChild(document.createElement("i"));
  probe.style.color = "var(--danger-on-screen)";
  const danger = getComputedStyle(bar).backgroundColor === getComputedStyle(probe).color;
  probe.remove();
  return [l.closest("[id]").id, [(r.left - track.left) / track.width, (r.right - track.left) / track.width]
    .map((v) => Math.round(v * 100) / 100).concat(danger ? "danger" : "accent").join(" ")];
}))`;
/** The levels whose track is outlined in the danger colour. */
const OUTLINED = `[...document.querySelectorAll(".level-instrument")].filter((l) => {
  const track = l.querySelector(".dial-track"), probe = track.appendChild(document.createElement("i"));
  probe.style.color = "var(--danger-on-screen)";
  const outlined = getComputedStyle(track).boxShadow.startsWith(getComputedStyle(probe).color);
  probe.remove();
  return outlined;
}).map((l) => l.closest("[id]").id)`;
/** What of a gauge a card shows: its labels along the arc, the two at its ends, the number on the screen. */
const SHOWN = `(id) => [".dial-every", ".dial-end", ".dial-number"].map((s) => {
  const e = document.querySelector("#" + id + " " + s);
  return !!e && getComputedStyle(e).display !== "none";
})`;

test("a Gauge and a Level read out the true value, inside their ranges and out", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("meters", { width: 760, height: 1200 });
  try {
    await c.resize(760, 1200);
    const url = await c.bundle("test/plot/meters.page.tsx", { head: `<meta charset="utf-8">` });
    for (const theme of ["dark", "light"]) {
      await c.navigate(`${url}?theme=${theme}`);
      assert.ok(await c.until(`document.querySelectorAll(".instrument").length === 12`), "twelve cards");
      await c.ev(`document.fonts.ready.then(() => 0)`);
      await c.settle();
      c.save("METER_SHOTS", `meters-${theme}`, await c.shot());
    }

    const meters = await c.ev<Record<string, string>>(METERS);
    assert.equal(meters.gauge, "speed|0|12|8.4|8.4 rad/s");
    assert.equal(meters.past, "speed|0|12|12|15 rad/s", "the number is the true one");
    assert.equal(meters.heading, "heading|-180|180|49|49°");
    assert.equal(meters.over, "voltage|-12|12|-12|−15.25 V");
    assert.equal(meters.still, "speed|0|12|0|no reading yet");
    assert.equal(meters.empty, "voltage|-12|12|-12|no reading yet");

    assert.deepEqual(await c.ev(NEEDLES), {
      gauge: 48,
      heading: 49,
      small: 48,
      past: 120,
      still: null,
      huge: 48,
    });
    assert.deepEqual(await c.ev(BARS), {
      level: "0.5 0.93 accent",
      over: "0 0.5 danger",
      under: null,
      brim: "0 1 danger",
      empty: null,
      tall: "0.5 0.93 accent",
    });

    assert.deepEqual(await c.ev(OUTLINED), ["under"], "below an empty tank is not full");
    assert.deepEqual(await c.ev(`[...document.querySelectorAll("#level .dial-label")].map((e) => e.textContent)`), [
      "−12",
      "0",
      "12",
    ]);

    const shown = (id: string) => c.ev<boolean[]>(`(${SHOWN})("${id}")`);
    assert.deepEqual(await shown("gauge"), [true, false, true], "a high card names its ticks and says the number");
    assert.deepEqual(await shown("huge"), [true, false, true]);
    assert.deepEqual(await shown("small"), [false, true, false], "a low one its ends only");
    assert.deepEqual(await shown("past"), [false, true, false]);
    assert.deepEqual(await c.ev(`[...document.querySelectorAll("#heading text")].map((t) => t.textContent)`), [
      "−90°",
      "0°",
      "90°",
      "±180°",
    ]);
  } finally {
    await c.close();
  }
});
