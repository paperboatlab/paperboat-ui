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
