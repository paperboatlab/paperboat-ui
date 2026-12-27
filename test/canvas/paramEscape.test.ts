// Escape in a floating card's number, matrix or waiting text field leaves the param as it was (paramEscape.page.tsx): the card closes
// on the key before the field hears it, and sets what was typed as it goes. Enter and a press outside still take the
// edit, and a field only entered and left writes nothing, not even the param's default. In a browser; skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("Escape in a floating card's field sets nothing; Enter and a press outside set the edit", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("param-escape", { width: 820, height: 600 });
  try {
    await c.navigate(await c.bundle("test/canvas/paramEscape.page.tsx"));
    assert.ok(await c.until(`!!document.querySelector(".plate")`), "the plate");
    const open = async () => {
      await c.ev(`document.querySelector(".plate").dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))`);
      assert.ok(await c.until(`!!document.querySelector(".block-float")`), "the card");
      await sleep(100);
    };
    const closed = () => c.until(`!document.querySelector(".block-float")`);
    const outside = async () => {
      for (const type of ["mousePressed", "mouseReleased"])
        await c.send("Input.dispatchMouseEvent", { type, x: 760, y: 540, button: "left", clickCount: 1 });
    };
    /** Into a field of the card, its text replaced by `text` when one is given. */
    const into = async (label: string, text?: string) => {
      await c.ev(
        `(() => { const f = document.querySelector('.block-float input[aria-label="${label}"]'); f.focus(); f.select(); })()`,
      );
      if (text !== undefined) await c.send("Input.insertText", { text });
      await sleep(50);
    };
    const press = async (key: string) => {
      await c.key(key);
      await sleep(80);
    };
    const sets = () => c.ev<[string, unknown][]>("window.sets.splice(0)");

    for (const [label, text] of [
      ["k", "5"],
      ["m", "1 2; 3 4"],
      ["s", "++-"],
    ]) {
      await open();
      await into(label, text);
      await press("Escape");
      assert.ok(await closed(), `${label}: Escape closes the card`);
      assert.deepEqual(await sets(), [], `${label}: and sets nothing`);
    }
    // a field entered and left alone writes nothing either, not even the default
    await open();
    await into("k");
    await press("Escape");
    assert.ok(await closed());
    assert.deepEqual(await sets(), []);

    // the list of variables takes the first Escape; the second closes the card and drops the edit
    await open();
    await into("k", "k");
    assert.ok(await c.until(`!!document.querySelector(".param-hints")`), "the variables");
    const { first, last } = await c.opening(".param-hints");
    assert.deepEqual(first.box, last.box, "the list opens where it stands");
    await press("Escape");
    assert.ok(await c.ev(`!document.querySelector(".param-hints") && !!document.querySelector(".block-float")`));
    await press("Escape");
    assert.ok(await closed());
    assert.deepEqual(await sets(), []);

    await open();
    await into("k", "7");
    await press("Enter");
    assert.deepEqual(await sets(), [["k", 7]], "Enter sets");
    await into("k", "9");
    await outside();
    assert.ok(await closed(), "a press outside closes the card");
    assert.deepEqual(await sets(), [["k", 9]], "and sets");

    // the matrix has no value yet: entered and left by Enter, by another field, by a press outside
    await open();
    await into("m");
    await press("Enter");
    await into("m");
    await into("k");
    await into("m");
    await outside();
    assert.ok(await closed());
    assert.deepEqual(await sets(), [], "a field only entered writes nothing");

    // a text that waits: set once, when it is finished
    await open();
    await into("s", "+++");
    assert.deepEqual(await sets(), [], "not at every key");
    await press("Enter");
    assert.deepEqual(await sets(), [["s", "+++"]]);
    await into("s", "--");
    await outside();
    assert.ok(await closed());
    assert.deepEqual(await sets(), [["s", "--"]], "a press outside closes the card and sets");
  } finally {
    await c.close();
  }
});
