import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, MOD, NO_CHROMIUM, openChromium, SHIFT } from "./browser.ts";

// A window that closes, with Esc, Cancel or its ×, gives the focus back to the control that opened it; when that has
// gone, to what had it before, else to the main view, never to the page's body (simplicial#574). Every window of the kit
// goes one of these ways (focusBack.page.tsx): from a key, with the mouse and the keyboard, from the bar's menus, a key's
// menu, a right-click, Ctrl K, another window, a key that its answer takes away. FOCUS_BACK_SHOTS=<dir> saves pictures.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("focus-back", { width: 1000, height: 700 });
  url = await page.bundle("test/focusBack.page.tsx");
});
after(() => page?.close());

const open = async (query = "") => {
  await page.navigate(`${url}${query}`);
  await page.until("!!window.nameOf");
  await page.settle();
};
/** The name of what has the focus. */
const at = () =>
  page.ev<string>('((a) => (!a || a === document.body ? "nothing" : window.nameOf(a)))(document.activeElement)');
const named = (name: string) =>
  `[...document.querySelectorAll("button, img, input, [role=textbox]")].filter((e) => window.nameOf(e) === ${JSON.stringify(name)}).pop()`;
const press = async (name: string) => {
  await page.click(...(await page.middle(named(name), 3000)));
  await page.settle();
};
const rightClick = async (name: string) => {
  const [x, y] = await page.middle(named(name), 3000);
  for (const type of ["mousePressed", "mouseReleased"])
    await page.send("Input.dispatchMouseEvent", { type, x, y, button: "right", clickCount: 1, pointerType: "mouse" });
  await page.settle();
};
const key = async (k: string, modifiers = 0) => {
  await page.key(k, modifiers);
  await page.settle();
};
const enterOn = async (name: string) => {
  await page.ev(`${named(name)}.focus()`);
  await key("Enter");
};
const FLOATS = '[role="dialog"], [role="menu"], .popover';
const shown = () => page.ev<number>(`document.querySelectorAll('${FLOATS}').length`);
const opened = async (what: string) =>
  assert.ok(await page.until(`!!document.querySelector('${FLOATS}')`, 40, 50), `${what} is open`);
const closed = async (what: string) => {
  await page.until(`!document.querySelector('${FLOATS}')`, 40, 50);
  await page.settle();
  assert.equal(await shown(), 0, `${what} is closed`);
};
/** Opens the bar's File menu's `row`: with the mouse, or the keyboard. */
const file = async (row: string, how: "mouse" | "keys") => {
  if (how === "mouse") {
    await press("File");
    await press(row);
  } else {
    await enterOn("File");
    await enterOn(row);
  }
};

test("from a key: back to it, after Esc, Cancel and ×, with the mouse and the keyboard", options, async () => {
  await open();
  for (const start of [press, enterOn])
    for (const [name, ends] of [
      ["Rename", ["Escape", "Cancel", "Close"]],
      ["Console", ["Escape", "Close the Console (Esc)"]],
      ["Colour #5a8fc7", ["Escape"]],
      ["Notifications", ["Escape"]],
      ["Panels: show or hide", ["Escape"]],
      ["Theme: Light", ["Escape"]],
      ["The rig", ["Escape"]],
      ["More", ["Escape"]],
    ] as const)
      for (const end of ends) {
        await start(name);
        await opened(name);
        // the focus goes into it, as Tab takes it there
        await page.ev(`(() => { const f = [...document.querySelectorAll('${FLOATS}')].pop();
          if (!f.contains(document.activeElement)) f.querySelector("button, input, [tabindex]")?.focus(); })()`);
        if (end === "Escape") await key(end);
        else await press(end);
        await closed(name);
        assert.equal(await at(), name, `${name}, ${end}`);
      }
});

test("from the bar's menus and a key's menu: back to where the focus was before the menu", options, async () => {
  for (const how of ["mouse", "keys"] as const)
    for (const [row, end] of [
      ["Rename…", "Escape"],
      ["Rename…", "Cancel"],
      ["Open folder…", "Escape"], // opens later, once the server has answered
    ] as const) {
      await open();
      await press("Note");
      await file(row, how);
      await opened(row);
      if (end === "Escape") await key(end);
      else await press(end);
      await closed(row);
      assert.equal(await at(), "Note", `${row}, ${how}, ${end}`);
    }
  // typing goes on in the note
  await page.send("Input.insertText", { text: "Then " });
  assert.match(await page.ev<string>(`${named("Note")}.textContent`), /Then /);
  await press("More");
  await press("Rename…");
  await opened("Rename…");
  await key("Escape");
  assert.equal(await at(), "More");
});

test("nothing had the focus before the menu, or its key has gone: the main view takes it", options, async () => {
  for (const [query, view] of [
    ["", "Note"],
    ["?note=0", "Main view"],
  ]) {
    await open(query);
    await file("Rename…", "mouse");
    await opened("Rename…");
    await key("Escape");
    await closed("Rename…");
    assert.equal(await at(), view, "from a menu");
    await press("Delete");
    await opened("Delete run-1.pbr?");
    await press("Cancel");
    assert.equal(await at(), "Delete");
    await enterOn("Delete");
    await opened("Delete run-1.pbr?");
    await key("Tab", SHIFT);
    await key("Enter");
    await closed("Delete run-1.pbr?");
    assert.equal(await at(), view, "the key went with its row");
  }
  // no ring round the whole view
  assert.equal(await page.ev("getComputedStyle(document.activeElement).outlineStyle"), "none");
});

test("from Ctrl K: back behind the search", options, async () => {
  await open();
  await press("swing-up.psf");
  await key("k", MOD);
  await opened("the search");
  await key("Escape");
  await closed("the search");
  assert.equal(await at(), "swing-up.psf");
  await key("k", MOD);
  await page.send("Input.insertText", { text: "rename" });
  await page.settle();
  await key("Enter");
  assert.ok(await page.until('!!document.querySelector(".dialog input")'), "the command's window is open");
  await key("Escape");
  await closed("Rename");
  assert.equal(await at(), "swing-up.psf");
});

test(
  "from a right-click: back to what was clicked, from the menu, its window and the icon picker",
  options,
  async () => {
    await open();
    await rightClick("swing-up.psf");
    await key("Escape");
    assert.equal(await at(), "swing-up.psf", "the menu");
    await rightClick("swing-up.psf");
    await press("Rename…");
    await opened("Rename swing-up.psf");
    await press("Cancel");
    await closed("Rename swing-up.psf");
    assert.equal(await at(), "swing-up.psf", "its window");
    await rightClick("models");
    await press("Set icon…");
    assert.ok(await page.until('!!document.querySelector(".pb-emoji-picker")'), "the picker is open");
    await key("Escape");
    await closed("the picker");
    assert.equal(await at(), "models", "the icon picker");
    // the kit's menu at the pointer, over the note
    await press("Note");
    await rightClick("Note");
    await opened("the menu");
    await key("Escape");
    await closed("the menu");
    assert.equal(await at(), "Note", "a menu at the pointer");
  },
);

test("a question that comes after a window: back to where the first was opened from", options, async () => {
  await open();
  await press("Note");
  await file("Save results…", "keys");
  await opened("Save results");
  await press("Save");
  await opened("Replace balance.pbr?");
  assert.equal(await at(), "Cancel", "the safe answer has the focus");
  await key("Enter");
  await closed("Replace balance.pbr?");
  assert.equal(await at(), "Note");
});

test("a picture drawn anew while it is shown large: the main view takes the focus", options, async () => {
  await open();
  await press("The rig");
  assert.ok(await page.until('!!document.querySelector(".pb-lightbox")'), "the lightbox is open");
  await page.ev("window.redraw()");
  await key("Escape");
  await closed("the lightbox");
  assert.equal(await at(), "Note");
});

test("nothing had the focus as the search opened: nothing has it after", options, async () => {
  await open();
  await key("k", MOD);
  await opened("the search");
  await key("Escape");
  await closed("the search");
  assert.equal(await at(), "nothing");
  // a press beside the note leaves it: it is no place to go back to
  await press("Note");
  await page.click(700, 600);
  await key("k", MOD);
  await opened("the search");
  await key("Escape");
  await closed("the search");
  assert.equal(await at(), "nothing");
});

test("pictures: where the focus is after File › Rename… and Cancel", options, async () => {
  if (!process.env.FOCUS_BACK_SHOTS) return;
  for (const theme of ["light", "dark"]) {
    await open(`?theme=${theme}`);
    await enterOn("swing-up.psf").catch(() => {});
    await page.ev(`${named("swing-up.psf")}.focus()`);
    await file("Rename…", "keys");
    await opened("Rename…");
    await key("Escape");
    await closed("Rename…");
    page.save("FOCUS_BACK_SHOTS", `from-a-menu-${theme}`, await page.shot());
  }
});
