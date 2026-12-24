import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, MOD, NO_CHROMIUM, openChromium, SHIFT, sleep } from "../browser.ts";

// Ctrl Shift and a letter in the editor with Caps Lock on, in Chromium (capsLock.page.tsx). Caps Lock and Shift together
// type a small letter, so the key arrives as `z` with Shift held: it is still Ctrl Shift Z, not Ctrl Z. Skipped where no
// Chromium is installed (CHROME names one).

let page: Chromium;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("caps-lock", { width: 600, height: 600 });
  await page.navigate(await page.bundle("test/editor/capsLock.page.tsx"));
  await page.until("Object.values(window.views).filter(Boolean).length === 3");
});
after(() => page?.close());

const text = (id: string) => page.ev<string>(`window.views["${id}"].state.doc.toString()`);
const press = async (key: string, modifiers = 0) => {
  await page.key(key, modifiers);
  await sleep(40);
};
/** The editor with the focus and "one" typed in it; Vim and Helix in their insert mode. */
const typed = async (id: string) => {
  await page.ev(`window.views["${id}"].focus()`);
  await page.until(`document.activeElement === window.views["${id}"].contentDOM`);
  if (id !== "standard") await press("i");
  for (const letter of "one") await press(letter);
  assert.equal(await text(id), "one");
};

test("Ctrl Shift Z does again what Ctrl Z took back, and never undoes, with Caps Lock on or off", options, async () => {
  await typed("standard");
  await press("Home"); // the caret moved: what comes next is a step of its own
  await press("a");
  for (const [name, z] of [
    ["Caps Lock off", "Z"],
    ["Caps Lock on", "z"],
  ]) {
    await press("z", MOD);
    assert.equal(await text("standard"), "one", `${name}: Ctrl Z took the last step back`);
    await press(z, MOD | SHIFT);
    assert.equal(await text("standard"), "aone", `${name}: Ctrl Shift Z has it again`);
    await press(z, MOD | SHIFT);
    assert.equal(await text("standard"), "aone", `${name}: once more, with nothing left to do again`);
  }
});

test(
  "an app's own Ctrl Shift key runs with Caps Lock on, not its Ctrl key, whichever keys the editor has",
  options,
  async () => {
    for (const id of ["standard", "vim", "helix"]) {
      await page.ev(`(window.ran = [], window.views["${id}"].focus())`);
      await press("S", MOD | SHIFT);
      await press("s", MOD | SHIFT);
      await press("s", MOD);
      await press("S", MOD); // Caps Lock on, Shift not held
      assert.deepEqual(await page.ev("window.ran"), ["save as", "save as", "save", "save"], id);
    }
  },
);

test("a letter typed with Caps Lock and Shift stays the letter that was typed", options, async () => {
  await page.ev(`window.views.vim.dispatch({ changes: { from: 0, to: window.views.vim.state.doc.length } })`);
  await typed("vim");
  await press("a", SHIFT);
  assert.equal(await text("vim"), "onea");
});
