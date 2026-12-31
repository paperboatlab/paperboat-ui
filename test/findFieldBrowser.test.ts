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
