// Closing Screenshot and annotate with marks that aren't saved or copied asks first (#450), in Chromium
// (screenshotClose.page.tsx), whichever way out is taken: Esc, the close key, Close, New…, a press beside the window.
// SHOT_UI=<dir> saves the question, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

const WINDOW = `[aria-label="Screenshot and annotate"]`,
  QUESTION = `[aria-label="Discard the changes?"]`;

test("closing the screenshot's window with marks not saved or copied asks first", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const c = await openChromium("screenshot-close", {
    width: 1100,
    height: 760,
    args: ["--allow-file-access-from-files"],
  });
  try {
    const url = await c.bundle("test/screenshotClose.page.tsx", {
      body: "margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
    });
    const has = (sel: string) => c.ev<boolean>(`!!document.querySelector(${JSON.stringify(sel)})`);
    const button = (name: string, within = WINDOW) =>
      c.ev<{ x: number; y: number }>(
        `(() => { const b = [...document.querySelectorAll(${JSON.stringify(`${within} button`)})].find((b) => (b.getAttribute("aria-label") || b.textContent).startsWith(${JSON.stringify(name)})); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
      );
    const press = async (name: string, within?: string) => {
      const p = await button(name, within);
      await c.click(p.x, p.y);
      await sleep(200);
    };
    const key = async (k: string, modifiers = 0) => {
      await c.key(k, modifiers);
      await sleep(200);
    };
    /** The command, and the dialog's Enter: the window, open. */
    const shoot = async () => {
      await c.ev(`document.getElementById("shoot").click()`);
      await sleep(200);
      if (await has(`[aria-label="Screenshot"]`)) await key("Enter");
      assert.ok(await c.until(`!!document.querySelector(".shot-image svg image")`), "the window");
      await sleep(200);
    };
    /** A box dragged on the capture, then the tool back to Select. */
    const box = async (at: number) => {
      await press("Box");
      const r = await c.ev<{ x: number; y: number; w: number; h: number }>(
        `(() => { const r = document.querySelector(".shot-image").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      );
      const from = { x: r.x + r.w * at, y: r.y + r.h * 0.2 },
        to = { x: r.x + r.w * (at + 0.2), y: r.y + r.h * 0.5 };
      const mouse = (type: string, p: { x: number; y: number }) =>
        c.send("Input.dispatchMouseEvent", { type, ...p, button: "left", buttons: 1, clickCount: 1 });
      await mouse("mouseMoved", from);
      await mouse("mousePressed", from);
      await mouse("mouseMoved", to);
      await mouse("mouseReleased", to);
      await sleep(200);
      await key("Escape");
    };
    const closedAtOnce = async (why: string) => {
      await key("Escape");
      assert.ok(!(await has(QUESTION)) && !(await has(WINDOW)), `${why}: closed at once`);
    };
    const marks = () => c.ev<number>(`document.querySelectorAll(".shot-mark").length`);

    for (const theme of ["light", "dark"]) {
      await c.navigate(`${url}?theme=${theme}`);
      await shoot();
      await closedAtOnce("nothing drawn");

      await shoot();
      await box(0.1);
      assert.equal(await marks(), 1);
      const ways: [string, () => Promise<void>][] = [
        ["Esc", () => key("Escape")],
        ["the close key", () => press("Close", `${WINDOW} .dialog-head`)],
        ["Close", () => press("Close", `${WINDOW} .dialog-actions`)],
        ["New…", () => press("New…")],
        [
          "a press beside the window",
          async () => {
            await c.click(3, 3);
            await sleep(200);
          },
        ],
      ];
      for (const [way, go] of ways) {
        await go();
        assert.ok(await has(QUESTION), `${way}: asks`);
        assert.match(await c.ev<string>("document.activeElement.textContent"), /^Cancel/, `${way}: on Cancel`);
        if (way === "Esc") c.save("SHOT_UI", `discard-screenshot-${theme}`, await c.shot());
        await key("s", 2); // Ctrl S waits for the answer
        assert.ok(!(await has(`[aria-label="Save into the open folder"]`)), `${way}: no Save under the question`);
        await key("Enter");
        assert.ok(!(await has(QUESTION)), `${way}: answered`);
        assert.equal(await marks(), 1, `${way}: the mark is kept`);
      }

      await press("Copy");
      assert.ok(await c.until("window.copies > 0"), "copied");
      await sleep(200);
      await closedAtOnce("copied");

      await shoot();
      await box(0.4);
      await key("s", 2);
      await key("Enter"); // Save
      assert.ok(await c.until("window.saves > 0"), "saved");
      await sleep(200);
      await closedAtOnce("saved");

      await shoot();
      await box(0.4);
      await key("s", 2);
      await key("Enter");
      await sleep(300);
      await box(0.7); // drawn after the save
      await key("Escape");
      assert.ok(await has(QUESTION), "drawn since the save: asks");
      await press("Discard", QUESTION);
      assert.ok(!(await has(WINDOW)), "Discard closes it");
    }
  } finally {
    await c.close();
  }
});
