// TextField (textField.page.tsx): a text is taken on Enter, on leaving the field and as the field goes, once, and not at
// every key; Escape gives it up. ParamRow's text that waits is the same field. In a browser; skipped where no Chromium
// is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

test("TextField takes a finished text and Escape gives it up", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const c = await openChromium("text-field", { width: 420, height: 320 });
  try {
    await c.navigate(await c.bundle("test/textField.page.tsx"));
    assert.ok(await c.until(`!!document.querySelector("input")`), "the fields");
    const field = (label: string) => `document.querySelector('[aria-label="${label}"]')`;
    const value = (label: string) => c.ev<string>(`${field(label)}.value`);
    const type = async (label: string, text: string) => {
      await c.ev(`(() => { const f = ${field(label)}; f.focus(); f.select(); })()`);
      if (text) await c.send("Input.insertText", { text });
      else await c.key("Delete");
      await sleep(30);
    };
    const press = async (key: string, modifiers?: number) => {
      await c.key(key, modifiers);
      await sleep(30);
    };
    const leave = async () => {
      await c.ev(`document.querySelector("button").focus()`);
      await sleep(30);
    };
    const change = async (v: Record<string, string>) => {
      await c.ev(`window.at.change(${JSON.stringify(v)})`);
      await sleep(30);
    };
    const sets = () => c.ev<[string, string][]>("window.sets.splice(0)");

    await type("name", "stiffness");
    assert.deepEqual(await sets(), [], "not at every key");
    await press("Enter");
    assert.deepEqual(await sets(), [["name", "stiffness"]], "Enter takes it");
    await type("name", "mass");
    await leave();
    assert.deepEqual(await sets(), [["name", "mass"]], "leaving takes it, once");
    await type("name", "typo");
    await press("Escape");
    assert.equal(await value("name"), "mass", "Escape shows the value again");
    await leave();
    assert.deepEqual(await sets(), [], "and nothing is taken");
    // entered and left, or typed back to what it was
    await c.ev(`${field("name")}.focus()`);
    await leave();
    await type("name", "mass");
    await leave();
    assert.deepEqual(await sets(), []);
    // required: left empty, the text before shows again
    await type("name", "");
    assert.equal(await value("name"), "");
    await leave();
    assert.equal(await value("name"), "mass");
    assert.deepEqual(await sets(), []);
    // a value changed from elsewhere shows, also under the focus; what is typed stays typed
    await c.ev(`${field("name")}.focus()`);
    await change({ name: "theirs" });
    assert.equal(await value("name"), "theirs");
    await type("name", "mine");
    await change({ name: "theirs again" });
    assert.equal(await value("name"), "mine");
    await leave();
    assert.deepEqual(await sets(), [["name", "mine"]]);

    // a save on its way: the text taken stays until the value changes
    await type("slow", "two");
    await leave();
    assert.deepEqual(await sets(), [["slow", "two"]]);
    assert.equal(await value("slow"), "two");
    await c.ev(`${field("slow")}.focus()`);
    await leave();
    assert.deepEqual(await sets(), [], "not taken twice");
    // it failed, say: Enter takes it again, Escape shows the value
    await c.ev(`${field("slow")}.focus()`);
    await press("Enter");
    assert.deepEqual(await sets(), [["slow", "two"]]);
    await c.ev(`${field("slow")}.focus()`);
    await press("Escape");
    assert.equal(await value("slow"), "one");
    await c.ev(`${field("slow")}.focus()`);
    await press("Enter");
    assert.deepEqual(await sets(), [], "nothing left to take");
    await type("slow", "two");
    await press("Enter");
    assert.deepEqual(await sets(), [["slow", "two"]], "taken once, by Enter");
    // typed back while the first is on its way: taken too, or the first would be the last word
    await type("slow", "one");
    await leave();
    assert.deepEqual(await sets(), [["slow", "one"]]);
    await change({ slow: "two" });
    assert.equal(await value("slow"), "two");
    await change({ slow: "one" });
    assert.equal(await value("slow"), "one", "an old taken text doesn't come back");

    // what the field calls invalid isn't taken, and the value shows again
    await type("count", "3 or so");
    await leave();
    assert.equal(await value("count"), "3");
    assert.deepEqual(await sets(), []);
    await type("count", "12");
    await leave();
    assert.deepEqual(await sets(), [["count", "12"]]);

    // a date field, its date typed by its parts
    await c.ev(`${field("date")}.focus()`);
    for (const key of ["0", "3"]) await press(key);
    assert.deepEqual(await sets(), []);
    await press("Escape");
    assert.equal(await value("date"), "2026-12-01");
    await leave();
    assert.deepEqual(await sets(), []);
    await c.ev(`${field("date")}.focus()`);
    for (const key of ["0", "3"]) await press(key);
    await press("Enter");
    const date = await sets();
    assert.equal(date.length, 1);
    assert.match(date[0][1], /^2026-/);
    assert.notEqual(date[0][1], "2026-12-01");
    // half a date is none: with one part taken out, the date before shows again
    const whole = await value("date");
    await c.ev(`${field("date")}.focus()`);
    await press("Delete");
    assert.equal(await value("date"), "");
    await leave();
    assert.equal(await value("date"), whole);
    assert.deepEqual(await sets(), []);

    // several lines: Enter takes it, Shift+Enter begins a line
    await type("lines", "u1");
    await press("Enter", 8);
    await c.send("Input.insertText", { text: "u2" });
    assert.deepEqual(await sets(), []);
    await press("Enter");
    assert.deepEqual(await sets(), [["lines", "u1\nu2"]]);

    // the field goes with an edit in it
    await type("gone", "on the way out");
    await c.ev("window.at.show(false)");
    await sleep(30);
    assert.deepEqual(await sets(), [["gone", "on the way out"]]);
  } finally {
    await c.close();
  }
});
