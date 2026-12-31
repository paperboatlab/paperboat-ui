// A figure with a legend on a Board in Chromium (boardFigure.page.tsx), while Arrange is on: its line keys and the card's
// sizes are both in sight and both take a press, on every size of a card, also one of its own that is one cell wide.
// BOARD_FIGURE_SHOTS=<dir> saves the page, light and dark. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

const cell = (name: string) =>
  `[...document.querySelectorAll(".board-cell")].find((c) => c.querySelector("figcaption b").innerText === "Figure ${name}")`;
/** The keys of `name`'s card that are in sight under `inside`, by their words, and which of them something lies over. */
const keys = (name: string, inside: string) => `(() => {
  const card = ${cell(name)}, at = card.getBoundingClientRect();
  const seen = [...card.querySelectorAll(${JSON.stringify(inside)})].filter((k) => k.checkVisibility({ visibilityProperty: true }));
  return {
    all: seen.map((k) => k.innerText.trim()),
    bad: seen.filter((k) => {
      const r = k.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return !k.contains(top) || r.left < at.left || r.right > at.right;
    }).map((k) => k.innerText.trim()),
  };
})()`;
const LINES = ".pb-plothead button";
const SIZES = ".board-cell-tools button"; // and the card's × after them
type Keys = { all: string[]; bad: string[] };

test("Arrange: a figure's line keys and the card's sizes both show and both take a press", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("board-figure", { width: 1000, height: 900 });
  const { send, ev, until } = chrome;
  try {
    const page = await chrome.bundle("test/boardFigure.page.tsx");
    const open = async (theme: string) => {
      await chrome.navigate(`${page}?theme=${theme}`);
      assert.ok(await until(`document.querySelectorAll(".board-cell canvas").length >= 6`, 100, 100), "the figures");
      await sleep(500);
    };
    /** A real press in the middle of `element`, brought into view first. */
    const click = async (element: string) => {
      await ev(`(${element}).scrollIntoView({ block: "nearest" })`);
      await chrome.settle();
      const [x, y] = await chrome.middle(element);
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      await chrome.settle();
    };
    const key = (name: string, inside: string, words: string) =>
      `[...${cell(name)}.querySelectorAll(${JSON.stringify(inside)})].find((k) => k.innerText.trim() === ${JSON.stringify(words)})`;
    /** Every line key in sight and every size of the card is free. */
    const free = async (name: string, when: string) => {
      await ev(`${cell(name)}.scrollIntoView({ block: "nearest" })`);
      await chrome.settle();
      const lines = await ev<Keys>(keys(name, LINES)),
        sizes = await ev<Keys>(keys(name, SIZES));
      assert.deepEqual([lines.bad, sizes.bad], [[], []], `${when}: keys something lies over`);
      assert.deepEqual(sizes.all.slice(0, 4), ["S", "M", "L", "XL"], when);
      return lines.all;
    };

    await open("light");
    if (process.env.BOARD_FIGURE_SHOTS) {
      for (const theme of ["light", "dark"]) {
        await open(theme);
        const shot = await send("Page.captureScreenshot", { format: "png" });
        writeFileSync(`${process.env.BOARD_FIGURE_SHOTS}/board-${theme}.png`, Buffer.from(shot.data, "base64"));
      }
      await open("light");
    }

    for (const name of ["S", "M", "L", "XL", "narrow", "tall"]) await free(name, `the ${name} card as it opens`);

    // a line's key, on the cards tall enough to have them: a press hides its line, another shows it
    for (const name of ["XL", "tall"]) {
      assert.ok((await free(name, name)).includes("lines"), `${name} has its line keys`);
      const pressed = () => ev<string>(`${key(name, LINES, "lines")}.getAttribute("aria-pressed")`);
      assert.equal(await pressed(), "true");
      await click(key(name, LINES, "lines"));
      assert.equal(await pressed(), "false", `${name}: hidden`);
      await click(key(name, LINES, "lines"));
      assert.equal(await pressed(), "true", `${name}: shown again`);
    }
    // the lines there is no room for are behind "N more", whose list takes a press too
    await click(
      `[...${cell("tall")}.querySelectorAll(".pb-plothead button")].find((k) => /more$/.test(k.innerText.trim()))`,
    );
    const listed = `[...document.querySelectorAll("button")].find((k) => k.innerText.trim() === "segments" && k.checkVisibility({ visibilityProperty: true }))`;
    assert.ok(await until(`!!(${listed})`), "the list");
    await click(listed);
    assert.equal(await ev(`(${listed}).getAttribute("aria-pressed")`), "false", "a line hidden from the list");
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await chrome.settle();

    // each size, pressed on each card: the card takes it, and its keys are free at it
    for (const name of ["S", "M", "L", "XL", "narrow", "tall"])
      for (const [words, size] of [
        ["S", "compact"],
        ["M", "normal"],
        ["L", "large"],
        ["XL", "xlarge"],
      ] as const) {
        await click(key(name, SIZES, words));
        assert.ok(await until(`${cell(name)}.classList.contains("size-${size}")`), `${name}: ${words} takes`);
        await sleep(300);
        await free(name, `the ${name} card at ${words}`);
      }
  } finally {
    await chrome.close?.();
  }
});
