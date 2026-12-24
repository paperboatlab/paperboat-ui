// holdKeys (QA of Malachite 0.3.0, N1): keys typed while the app has nowhere right for them yet (a new note asked for
// and on its way, the old note's editor holding the focus meanwhile) are held, then given to what has the focus once
// the app says it's ready, never to what had it before. Driven in jsdom.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
const w = dom.window;
Object.assign(globalThis, {
  window: w,
  document: w.document,
  HTMLElement: w.HTMLElement,
  HTMLInputElement: w.HTMLInputElement,
  HTMLTextAreaElement: w.HTMLTextAreaElement,
  KeyboardEvent: w.KeyboardEvent,
  InputEvent: w.InputEvent,
  Node: w.Node,
});
const { holdKeys } = await import("../src/menus/holdKeys.ts");

const key = (at: EventTarget, k: string, init: Record<string, unknown> = {}) =>
  at.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init }));
function fields() {
  document.body.replaceChildren();
  const old = document.createElement("textarea"),
    made = document.createElement("textarea");
  old.value = "old note";
  document.body.append(old, made);
  const heard: string[] = [];
  old.addEventListener("keydown", (e) => heard.push(e.key));
  old.focus();
  return { old, made, heard };
}

test("held keys reach neither the old editor nor the page, then go, in order, to what has the focus", () => {
  const { old, made, heard } = fields();
  const page: string[] = [];
  const onPage = (e: Event) => page.push((e as KeyboardEvent).key);
  window.addEventListener("keydown", onPage);
  const release = holdKeys();
  for (const k of ["a", "b", "Backspace", "c", " ", "D"])
    assert.equal(key(old, k, k === "D" ? { shiftKey: true } : {}), false);
  key(old, "Shift"); // a modifier alone is nothing to hold
  assert.deepEqual(heard, ["Shift"]);
  assert.deepEqual(page, ["Shift"]);
  assert.equal(old.value, "old note");
  made.focus(); // the new note took the caret
  release();
  assert.equal(made.value, "ac D");
  assert.equal(old.value, "old note", "nothing in the old one");
  assert.deepEqual(heard, ["Shift"]);
  key(made, "x");
  assert.deepEqual(page.slice(-1), ["x"], "let go");
  window.removeEventListener("keydown", onPage);
});

test("release(false): what they were for didn't come, so they're dropped", () => {
  const { old, made } = fields();
  const release = holdKeys();
  key(old, "a");
  release(false);
  release(); // once only
  assert.equal(old.value, "old note");
  assert.equal(made.value, "");
});

test("a hold the app forgets ends by itself, dropping what it held", async () => {
  const { old } = fields();
  const release = holdKeys({ ms: 10 });
  key(old, "a");
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(key(old, "b"), true, "keys flow again");
  release();
  assert.equal(old.value, "old note");
});

/** What an input method does in a browser: its keys say nothing, its words go in where the focus is, and can't be
 *  stopped. */
function compose(words: string[]) {
  const at = () => document.activeElement as HTMLTextAreaElement;
  let was = "";
  for (const word of words) {
    key(at(), "Process", { keyCode: 229, isComposing: was !== "" });
    at().dispatchEvent(
      new w.InputEvent("beforeinput", { bubbles: true, data: word, inputType: "insertCompositionText" }),
    );
    at().value = at().value.slice(0, at().value.length - was.length) + word;
    was = word;
  }
}

test("an input method's words are held in their turn among the keys, and none go to the old editor", async () => {
  const { old, made, heard } = fields();
  const release = holdKeys();
  await new Promise((r) => setTimeout(r));
  key(document.activeElement!, "a");
  compose(["に", "にほ", "日本"]);
  key(document.activeElement!, " ");
  compose(["ご", "語"]);
  made.focus();
  release();
  assert.equal(made.value, "a日本 語");
  assert.equal(old.value, "old note");
  assert.deepEqual(heard, []);
  assert.equal(document.querySelectorAll("textarea").length, 2, "nothing of the hold is left");
});

test("an input method's first key right after the focus came back to the old editor writes nothing there", () => {
  const { old, made } = fields();
  const release = holdKeys();
  compose(["日本"]);
  made.focus();
  release();
  assert.deepEqual([old.value, made.value], ["old note", "日本"]);
});

test("words that come without a key (a list of emoji, dictation) are held", () => {
  const { old, made } = fields();
  const release = holdKeys();
  const e = new w.InputEvent("beforeinput", { bubbles: true, cancelable: true, data: "🚀", inputType: "insertText" });
  assert.equal(old.dispatchEvent(e), false);
  made.focus();
  release();
  assert.deepEqual([old.value, made.value], ["old note", "🚀"]);
});

test("what has the focus has it again after the hold, whether what was typed is given or dropped", async () => {
  for (const replay of [true, false]) {
    const { old } = fields();
    old.setSelectionRange(3, 3);
    const release = holdKeys();
    await new Promise((r) => setTimeout(r));
    assert.notEqual(document.activeElement, old);
    key(document.activeElement!, "x");
    release(replay);
    assert.equal(document.activeElement, old);
    assert.equal(old.value, replay ? "oldx note" : "old note");
  }
});
