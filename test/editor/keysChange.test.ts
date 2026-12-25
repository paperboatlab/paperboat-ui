import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, SHIFT, sleep } from "../browser.ts";

// A change of the editor's keys to and from Helix's (keysChange.page.tsx), whose cursor is a selection of one letter:
// what is typed next takes no letter away, a selection stays, and another person's editor is not touched
// (paperboat-ui#766). Skipped where no Chromium is installed.

const TEXT = "abc = 1\ndef = 22\n";

test("the keys change to and from Helix: the caret stays a caret, a selection stays", {
  skip: NO_CHROMIUM,
}, async () => {
  const c = await openChromium("keys-change", { width: 600, height: 420 });
  try {
    const url = await c.bundle("test/editor/keysChange.page.tsx");
    const open = async (keys = "standard") => {
      await c.navigate(`${url}?keys=${keys}`);
      assert.ok(await c.until("!!window.mine && !!window.theirs"));
      await sleep(50); // Helix's cursor comes on the next tick
      await c.ev("window.mine.focus()");
    };
    const change = async (keys: string, wait = 50) => {
      await c.ev(`window.keys("${keys}")`);
      if (wait) await sleep(wait);
      await c.ev("window.mine.focus()");
    };
    /** The selection as anchor and head, the text, and the second person's: their text and caret, what reached them. */
    const seen = () =>
      c.ev<{ sel: [number, number]; text: string; theirs: string; caret: number; sent: number }>(`(() => {
        const s = window.mine.state.selection.main, t = window.theirs.state;
        return { sel: [s.anchor, s.head], text: window.mine.state.doc.toString(), theirs: t.doc.toString(),
          caret: t.selection.main.head, sent: window.sent };
      })()`);
    const select = (anchor: number, head = anchor) =>
      c.ev(`window.mine.dispatch({ selection: { anchor: ${anchor}, head: ${head} } }), true`);
    const press = async (...keys: string[]) => {
      for (const k of keys) await c.key(k);
    };

    // from Helix, at once and after a while: what is typed goes in before the letter Helix's caret was on
    for (const wait of [0, 200]) {
      await open("helix");
      await press("l", "l", "l", "l");
      assert.deepEqual((await seen()).sel, [5, 4], "Helix's caret, a letter");
      await change("standard", wait);
      assert.deepEqual((await seen()).sel, [4, 4], `${wait} ms: a caret`);
      await press("Q");
      assert.equal((await seen()).text, "abc Q= 1\ndef = 22\n", `${wait} ms`);
    }

    // at a line's end Helix's caret is on the line's end: the lines stay two
    await open("helix");
    await select(8, 7);
    await change("standard");
    await press("Q");
    assert.equal((await seen()).text, "abc = 1Q\ndef = 22\n");

    // from Helix with letters selected: they stay selected
    await open("helix");
    await press("v", "l", "l");
    const selected = (await seen()).sel;
    assert.equal(Math.abs(selected[1] - selected[0]), 3, `${selected}`);
    await change("standard");
    assert.deepEqual((await seen()).sel, selected);

    // to Helix from a caret, and back: it stays where it was
    await open();
    await select(4);
    await change("helix");
    assert.deepEqual((await seen()).sel, [5, 4], "Helix's caret on the letter after it");
    await change("standard");
    assert.deepEqual((await seen()).sel, [4, 4]);
    await press("Q");
    assert.equal((await seen()).text, "abc Q= 1\ndef = 22\n");

    // to Helix with a selection, and back: it stays
    await open();
    await select(8);
    for (let i = 0; i < 3; i++) await c.key("ArrowRight", SHIFT);
    await change("helix");
    assert.deepEqual((await seen()).sel, [8, 11]);
    await change("standard");
    assert.deepEqual((await seen()).sel, [8, 11]);

    // a tab left under Helix's keys and opened again: under Standard a caret, under Helix its cursor where it was
    for (const [keys, sel] of [
      ["standard", [4, 4]],
      ["helix", [5, 4]],
    ] as const) {
      await open("helix");
      await press("l", "l", "l", "l");
      await c.ev("window.show(false)");
      assert.ok(await c.until("!window.mine"));
      await c.ev(`window.keys("${keys}")`);
      await c.ev("window.show(true)");
      assert.ok(await c.until("!!window.mine"));
      await sleep(50);
      assert.deepEqual((await seen()).sel, sel, `opened again under ${keys}`);
    }

    // Vim's keys take a caret from Helix's too
    await open("helix");
    await press("l", "l");
    await change("vim");
    assert.deepEqual((await seen()).sel, [2, 2]);

    // the second person: a change of my keys sends them nothing and moves nothing of theirs; what I then type reaches them
    await open();
    await c.ev("window.theirs.dispatch({ selection: { anchor: 12 } }), true");
    await select(4);
    for (const keys of ["helix", "standard", "helix", "standard"]) await change(keys);
    const before = await seen();
    assert.deepEqual([before.theirs, before.caret, before.sent], [TEXT, 12, 0]);
    await press("Q");
    const after = await seen();
    assert.deepEqual([after.theirs, after.caret, after.sent], ["abc Q= 1\ndef = 22\n", 13, 1]);
  } finally {
    await c.close();
  }
});
