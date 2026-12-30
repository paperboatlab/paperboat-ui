// A plot in Chromium takes its colours from the theme where it stands (placeTheme.page.tsx): a light box in a dark
// window is drawn light, and a theme put on a box later redraws its plots. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Inks = { paper: string; numbers: string[]; lines: string[] }[];
type Theme = { paper: string; muted: string; series: string };

/** Both plots of box `id` are drawn as `theme` draws: the Plot2D's paper, the numbers' ink and the first curve's. */
async function drawnAs(c: Chromium, id: string, theme: "theme-light" | "theme-dark", why: string) {
  const want = await c.ev<Theme>(`window.theme("${theme}")`);
  const other = await c.ev<Theme>(`window.theme("${theme === "theme-light" ? "theme-dark" : "theme-light"}")`);
  await sleep(200);
  const [figure, results] = await c.ev<Inks>(`window.inks("${id}")`);
  assert.equal(figure.paper, want.paper, `${why}: the figure's paper`);
  for (const [name, plot] of [
    ["figure", figure],
    ["results plot", results],
  ] as const) {
    assert.ok(plot.numbers.length, `${why}: the ${name} has numbers`);
    assert.ok(!plot.numbers.includes(other.muted), `${why}: the ${name}'s numbers in ${plot.numbers}`);
    assert.ok(plot.lines.includes(want.series), `${why}: the ${name}'s curve ${want.series} among ${plot.lines}`);
    assert.ok(!plot.lines.includes(other.series), `${why}: no curve of the other theme in the ${name}`);
  }
  assert.ok(figure.numbers.includes(want.muted), `${why}: the figure's numbers ${want.muted} among ${figure.numbers}`);
}

test("a plot is drawn in the theme of the place it stands in", { skip: NO_CHROMIUM, timeout: 90_000 }, async () => {
  const c = await openChromium("place-theme", { width: 560, height: 900 });
  try {
    await c.navigate(await c.bundle("test/plot/placeTheme.page.tsx"));
    assert.ok(await c.until(`document.querySelectorAll(".uplot canvas").length === 4`), "the plots");
    await drawnAs(c, "one", "theme-light", "a light box in a dark window, from the start");
    await drawnAs(c, "two", "theme-dark", "a box with no theme of its own");

    await c.ev(`window.scope("two", "theme-light")`);
    await drawnAs(c, "two", "theme-light", "light put on a box later");
    await c.ev(`window.scope("one", "theme-dark")`);
    await drawnAs(c, "one", "theme-dark", "dark put on a box later");

    // the window's theme changes under a box with its own, which then loses it
    await c.ev(`document.documentElement.dataset.theme = "light"`);
    await drawnAs(c, "one", "theme-dark", "a dark box in a light window");
    await c.ev(`window.scope("one", "")`);
    await drawnAs(c, "one", "theme-light", "its theme taken off: the window's");
  } finally {
    await c.close();
  }
});
