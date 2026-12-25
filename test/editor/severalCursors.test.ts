import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ALT, type Chromium, CTRL, MOD, NO_CHROMIUM, openChromium, SHIFT, sleep } from "../browser.ts";

// Several cursors in the editor, in Chromium (severalCursors.page.tsx): the keys and the mouse that make them, what
// acts on all of them, the way back to one, and another's place in a shared file. Skipped where no Chromium is
// installed (CHROME names one).

const TEXT = "alpha = 1\nbeta = alpha + 1\ngamma = alpha * 2\nalpha";
/** `TEXT` with `edit` made of its first three lines, where Ctrl Alt ↓ twice from its start puts the cursors. */
const threeLines = (edit: (line: string) => string) =>
  TEXT.split("\n")
    .map((line, i) => (i < 3 ? edit(line) : line))
    .join("\n");

let page: Chromium;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("several-cursors", { width: 560, height: 580 });
  // a headless window has no focus of its own, and only a focused editor draws its cursors
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.navigate(await page.bundle("test/editor/severalCursors.page.tsx"));
  await page.until("Object.values(window.views).filter(Boolean).length === 3");
});
after(() => page?.close());

const view = (id: string) => `window.views["${id}"]`;
const text = (id: string) => page.ev<string>(`${view(id)}.state.doc.toString()`);
/** Each selection as [from, to], in the text's order. */
const ranges = (id: string) =>
  page.ev<[number, number][]>(`${view(id)}.state.selection.ranges.map((r) => [r.from, r.to])`);
const press = async (key: string, modifiers = 0) => {
  await page.key(key, modifiers);
  await sleep(40);
};
/** The editor with the focus, `TEXT` in it and one caret at `at`. */
const fresh = async (id: string, at = 0) => {
  await page.ev(`(() => {
    const v = ${view(id)};
    v.focus();
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: ${JSON.stringify(TEXT)} },
      selection: { anchor: ${at} },
    });
  })()`);
  await page.until(`document.activeElement === ${view(id)}.contentDOM`);
  await sleep(60);
};
/** Copy and paste as the keys do them: Chromium's own clipboard commands. */
const clipboard = async (key: "c" | "v", command: "copy" | "paste") => {
  const event = {
    key,
    code: `Key${key.toUpperCase()}`,
    modifiers: MOD,
    windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
  };
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event, commands: [command] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  await sleep(60);
};
const drawn = (id: string, what: string) => page.ev<number>(`${view(id)}.dom.querySelectorAll(".${what}").length`);

test(
  "Ctrl Alt ↓ adds a cursor below, all are drawn, and typing, Backspace, Delete and Undo act on all",
  options,
  async () => {
    await fresh("standard");
    await press("ArrowDown", CTRL | ALT);
    await press("ArrowDown", CTRL | ALT);
    assert.deepEqual(await ranges("standard"), [
      [0, 0],
      [10, 10],
      [27, 27],
    ]);
    assert.ok(await page.until(`${view("standard")}.dom.querySelectorAll(".cm-cursor").length === 3`), "three drawn");
    assert.equal(await drawn("standard", "cm-cursor-secondary"), 2);
    await press("x");
    assert.equal(
      await text("standard"),
      threeLines((l) => `x${l}`),
    );
    await press("Backspace");
    assert.equal(await text("standard"), TEXT);
    await press("Delete");
    assert.equal(
      await text("standard"),
      threeLines((l) => l.slice(1)),
    );
    await press("z", MOD);
    assert.equal(await text("standard"), TEXT, "one Ctrl Z, all three lines");
    assert.equal((await ranges("standard")).length, 3, "and the cursors with them");
    await press("Escape");
    assert.equal((await ranges("standard")).length, 1, "Escape goes back to one");
    assert.ok(await page.until(`${view("standard")}.dom.querySelectorAll(".cm-cursor").length === 1`));
  },
);

test("Ctrl D takes the next match as well each time, and Ctrl Shift L all of them", options, async () => {
  await fresh("standard", 2);
  await press("d", MOD);
  await press("d", MOD);
  await press("d", MOD);
  assert.deepEqual(await ranges("standard"), [
    [0, 5],
    [17, 22],
    [35, 40],
  ]);
  assert.ok(
    await page.until(`${view("standard")}.dom.querySelectorAll(".cm-selectionBackground").length === 3`),
    "three selections drawn",
  );
  await press("n");
  assert.equal(await text("standard"), "n = 1\nbeta = n + 1\ngamma = n * 2\nalpha");

  await fresh("standard", 2);
  await press("d", MOD);
  await press("L", MOD | SHIFT);
  assert.equal((await ranges("standard")).length, 4);
  await press("n");
  assert.equal(await text("standard"), "n = 1\nbeta = n + 1\ngamma = n * 2\nn");
});

test("what is pasted goes in at every cursor", options, async () => {
  await fresh("standard", 10);
  await press("d", MOD); // "beta"
  await clipboard("c", "copy");
  await press("Escape");
  await page.ev(`${view("standard")}.dispatch({ selection: { anchor: 0 } })`);
  await press("ArrowDown", CTRL | ALT);
  await press("ArrowDown", CTRL | ALT);
  await clipboard("v", "paste");
  assert.equal(
    await text("standard"),
    threeLines((l) => `beta${l}`),
  );
});

test("Ctrl click adds a cursor, and an Alt drag makes a column of them", options, async () => {
  await fresh("standard");
  const point = (pos: number) =>
    page.ev<{ x: number; y: number }>(
      `(() => { const c = ${view("standard")}.coordsAtPos(${pos}); return { x: c.left + 1, y: (c.top + c.bottom) / 2 }; })()`,
    );
  const mouse = (type: string, at: { x: number; y: number }, modifiers: number) =>
    page.send("Input.dispatchMouseEvent", { type, ...at, button: "left", buttons: 1, clickCount: 1, modifiers });
  const there = await point(12);
  await mouse("mousePressed", there, MOD);
  await mouse("mouseReleased", there, MOD);
  await sleep(60);
  assert.deepEqual(await ranges("standard"), [
    [0, 0],
    [12, 12],
  ]);

  await fresh("standard");
  await sleep(600); // past a double click's time, or this press counts as the second of one
  const [from, to] = [await point(1), await point(29)];
  await mouse("mousePressed", from, ALT);
  await mouse("mouseMoved", to, ALT);
  await mouse("mouseReleased", to, ALT);
  await sleep(60);
  assert.deepEqual(await ranges("standard"), [
    [1, 2],
    [11, 12],
    [28, 29],
  ]);
});

test("Vim's block selection (Ctrl V) takes the lines under it", options, async () => {
  await fresh("vim");
  await press("v", CTRL);
  await press("j");
  await press("j");
  await press("I", SHIFT);
  await press("x");
  await press("Escape");
  assert.equal(
    await text("vim"),
    threeLines((l) => `x${l}`),
  );
  assert.equal((await ranges("vim")).length, 1);
});

test("another's caret in a shared file stands right after typing at several cursors", options, async () => {
  await fresh("standard");
  // between the second and the third cursor: at the end of line two, before "1"
  const theirs = TEXT.indexOf("+ 1") + 2;
  await page.ev(`window.peer("standard", ${theirs}, ${theirs})`);
  const caret = `${view("standard")}.dom.querySelector(".pb-text-peer-caret")`;
  assert.ok(await page.until(`!!${caret}`));
  await press("ArrowDown", CTRL | ALT);
  await press("ArrowDown", CTRL | ALT);
  await press("x");
  await press("y");
  // two cursors stand before it (lines one and two), each with two letters; the third is after it
  const now = theirs + 4;
  assert.equal((await text("standard")).slice(now, now + 1), "1");
  assert.ok(
    await page.until(`(() => {
      const r = ${caret}?.getBoundingClientRect(), at = ${view("standard")}.coordsAtPos(${now});
      return !!r && Math.abs(r.left - at.left) < 3 && Math.abs(r.top - at.top) < 4;
    })()`),
    "beside the same 1",
  );
});
