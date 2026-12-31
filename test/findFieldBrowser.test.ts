// The field that filters a list (findField.page.tsx, paperboat-ui#1036), in Chromium: the kit's × while there are words,
// no spelling marks, and an Escape that takes the words out before it closes what the field stands in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

test("a find field: Escape and × take its words out", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const c = await openChromium("findField", { width: 640, height: 480 });
  try {
    await c.navigate(await c.bundle("test/findField.page.tsx"));
    const field = "document.querySelector('input[aria-label=\"Find a signal\"]')";
    assert.ok(await c.until(`!!${field}`));
    await c.ev(`${field}.focus()`);
    const done = async () => {
      await sleep(50);
      return c.ev<string[]>("window.done.splice(0)");
    };
    const type = (text: string) => c.send("Input.insertText", { text });
    const state = () =>
      c.ev<{ words: string | null; cross: boolean; here: boolean }>(`(() => {
        const f = ${field};
        return { words: f?.value ?? null, cross: !!document.querySelector('[aria-label="Clear search"]'),
          here: document.activeElement === f };
      })()`);

    assert.equal(await c.ev(`${field}.spellcheck`), false, "a name is no misspelling");
    assert.deepEqual(await state(), { words: "", cross: false, here: true });

    await type("omega");
    await c.key("Enter");
    assert.deepEqual(await done(), ["enter"]);
    assert.deepEqual(await state(), { words: "omega", cross: true, here: true });

    await c.key("Escape");
    assert.deepEqual(await done(), [], "the words only: the dialog stays");
    assert.deepEqual(await state(), { words: "", cross: false, here: true });

    await type("omega");
    await c.ev(`document.querySelector('[aria-label="Clear search"]').click()`);
    assert.deepEqual(await state(), { words: "", cross: false, here: true }, "× empties it and stays in it");

    await c.key("ArrowDown");
    assert.deepEqual(await done(), ["key ArrowDown"], "the other keys are the list's");
    await c.key("Escape");
    assert.deepEqual(await done(), ["closed"], "an Escape in the empty field closes the dialog");
  } finally {
    await c.close();
  }
});

test("words a find field opened with are not typed: one Escape closes, as before", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const c = await openChromium("findFieldOpened", { width: 900, height: 600 });
  try {
    const url = await c.bundle("test/findField.page.tsx");
    const field = (label: string) => `document.querySelector('input[aria-label="${label}"]')`;
    const done = async () => {
      await sleep(50);
      return c.ev<string[]>("window.done.splice(0)");
    };
    const open = async (query: string, label: string) => {
      await c.navigate(`${url}?${query}`);
      const f = field(label);
      assert.ok(await c.until(`!!${f}`));
      await c.ev(`${f}.focus(), ${f}.setSelectionRange(${f}.value.length, ${f}.value.length)`);
    };
    const words = () => c.ev<string>(`${field("Find a signal")}.value`);

    await open("words=Tank.Valve", "Find a signal");
    assert.ok(await c.ev(`!!document.querySelector('[aria-label="Clear search"]')`), "the × is there for them");
    await c.key("Escape");
    assert.deepEqual(await done(), ["closed"], "nobody typed them");

    // typed into, they are the person's, also when they read as they opened
    await open("words=Tank.Valve&again", "Find a signal");
    await c.send("Input.insertText", { text: "s" });
    await c.key("Backspace");
    assert.equal(await words(), "Tank.Valve");
    await done(); // the Backspace went to the list's keys too
    await c.key("Escape");
    assert.deepEqual(await done(), [], "the words only: the dialog stays");
    assert.equal(await words(), "");
    await c.key("Escape");
    assert.deepEqual(await done(), ["closed"]);

    // Help on a part (F1): the part's name is in its field
    await open("help&words=Tank.Valve", "Search help");
    assert.ok(await c.until(`!!document.querySelector(".help-page h2")`));
    assert.equal(await c.ev(`${field("Search help")}.value`), "Tank.Valve");
    await c.key("Escape");
    assert.deepEqual(await done(), ["closed"], "Help is gone with one Escape");
  } finally {
    await c.close();
  }
});
