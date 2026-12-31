// A word being written with an input method (composing.page.tsx, paperboat-ui#907): the Enter, Escape and arrows that
// pick it, take it or give it up do nothing else, and the same keys do what they say once it is written. A real
// composition in Chromium; skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

test("the keys of a word being written are the input method's", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const c = await openChromium("composing", { width: 640, height: 480 });
  try {
    await c.navigate(await c.bundle("test/composing.page.tsx"));
    const show = async (what: string, field: string) => {
      await c.ev(`window.show(${JSON.stringify(what)})`);
      assert.ok(await c.until(`!!document.querySelector('[aria-label="${field}"]')`), what);
      await c.ev(`document.querySelector('[aria-label="${field}"]').focus()`);
    };
    const done = async () => {
      await sleep(50);
      return c.ev<string[]>("window.done.splice(0)");
    };
    const write = (text: string) =>
      c.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    const written = (text: string) => c.send("Input.insertText", { text });
    // a key the input method takes: the page is told of it with key code 229
    const its = async (key: string) => {
      await c.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: 229 });
      await c.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: 229 });
    };
    const value = (field: string) => c.ev<string>(`document.querySelector('[aria-label="${field}"]').value`);
    const selected = () => c.ev<string>(`document.querySelector('[role="option"][aria-selected="true"]').textContent`);

    await show("ask", "Name");
    await write("にほん");
    await its("Enter");
    await its("Escape");
    assert.deepEqual(await done(), [], "New note: neither made nor closed");
    assert.ok((await c.ev<boolean[]>("window.writing.splice(0)")).every(Boolean), "a composition was on");
    await written("日本");
    // Safari says the Enter that took the word after it, by its key code alone
    await its("Enter");
    assert.deepEqual(await done(), []);
    await c.key("Enter");
    assert.deepEqual(await done(), ["closed", "日本"]);

    await show("search", "Search");
    await written("日本");
    const first = await selected();
    await write("の");
    await its("ArrowDown");
    assert.equal(await selected(), first, "Ctrl K: the arrows pick a spelling, not a row");
    await its("Enter");
    await its("Escape");
    assert.deepEqual(await done(), [], "nothing run, the search still there");
    await written("の");
    await c.key("ArrowDown");
    assert.notEqual(await selected(), first);
    await c.key("Escape");
    assert.deepEqual(await done(), ["closed"]);

    await show("field", "name");
    await write("にほん");
    await its("Enter");
    await its("Escape");
    assert.deepEqual(await done(), [], "a field: the word not taken half written");
    await written("日本");
    assert.equal(await value("name"), "日本", "nor given up");
    await c.key("Enter");
    assert.deepEqual(await done(), ["took 日本"]);

    await show("list", "Find a signal");
    await write("にほん");
    await its("ArrowDown");
    const inField = () => c.ev<boolean>(`document.activeElement?.getAttribute("aria-label") === "Find a signal"`);
    assert.ok(await inField(), "a list under a search: the arrows pick a spelling, not a row");
    await written("日本");
    await its("ArrowDown"); // Safari says the key that took the word after it, by its key code alone
    assert.ok(await inField());
    await c.key("ArrowDown");
    assert.ok(!(await inField()), "and go into the list once it is written");
  } finally {
    await c.close();
  }
});
