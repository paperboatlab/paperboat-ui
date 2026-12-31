import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("another's caret, selection, pointer and name follow the text through wrapping, edits, scrolls and leaving", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("editor-peers", { width: 1200, height: 560 });
  try {
    await page.resize(1200, 560);
    // a headless window has no focus of its own, and only a focused editor publishes its selection
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.navigate(await page.bundle("test/editor/peers.page.ts"));
    await page.until("window.views?.length === 2");
    const seen = (kind: string) => `document.querySelector("#b .${kind}")`;
    // B shows A's caret where its own text has that place
    const caretAt = (pos: number) =>
      page.until(`(() => {
        const r = ${seen("pb-text-peer-caret")}?.getBoundingClientRect(), at = window.at(1, ${pos});
        return !!r && Math.abs(r.left - at.left) < 3 && Math.abs(r.top - at.top) < 4;
      })()`);
    const gone = (tries = 30) => page.until(`!${seen("pb-text-peer-caret")} && !${seen("peer-pointer")}`, tries);

    await page.ev(`(() => {
      const [a] = window.views;
      a.focus();
      a.dispatch({ selection: { anchor: window.start + 115, head: window.start + 113 } });
    })()`);
    assert.ok(await caretAt(113), "the caret, at the head of the selection");
    assert.ok(await page.until(`!!${seen("pb-text-peer-selection")}`), "the selection");

    // the canvas's marks (canvas.css) are in the same stylesheet: neither part's look reaches the other
    const look = (el: string) =>
      page.ev<string>(`(({ outlineStyle, borderRadius, backgroundColor, opacity }) =>
        [outlineStyle, borderRadius, backgroundColor === "rgba(0, 0, 0, 0)" ? "clear" : "filled", opacity].join(" "))(
        getComputedStyle(${el}))`);
    assert.equal(
      await look(seen("pb-text-peer-selection")),
      "none 0px filled 0.24",
      "a selection of text is filled only",
    );
    await page.ev(`document.body.insertAdjacentHTML("beforeend",
      '<div class="pb-peer" id="canvas-mark"><span class="pb-peer-selection" style="outline-width:2px"></span></div>')`);
    assert.match(
      await look(`document.querySelector("#canvas-mark .pb-peer-selection")`),
      /^solid [1-9][\d.]*px clear 1$/,
      "a selected block is outlined only",
    );
    await page.ev(`document.querySelector("#canvas-mark").remove()`);
    assert.equal(await page.ev(`${seen("pb-text-peer-caret")}.dataset.name`), "Rae");
    assert.equal(await page.ev(`window.people[1].map((p) => p.name).join()`), "Rae");

    // text they have marked has one name, at its caret: it stays there, and their pointer has none
    const name = `getComputedStyle(${seen("pb-text-peer-caret")}, "::after").visibility`;
    const written = `getComputedStyle(${seen("pb-pointer-name")}).display !== "none"`;
    const point = async (pos: number) => {
      const on = await page.ev<{ x: number; y: number }>(
        `(() => { const at = window.at(0, ${pos}); return { x: at.left + 1, y: (at.top + at.bottom) / 2 }; })()`,
      );
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...on, pointerType: "mouse" });
      assert.ok(
        await page.until(`(() => {
          const r = ${seen("peer-pointer")}?.getBoundingClientRect(), at = window.at(1, ${pos});
          return !!r && Math.abs(r.left + r.width / 2 - at.left) < 4 && Math.abs(r.top - at.bottom) < 3;
        })()`),
        "the pointer under the same character",
      );
    };
    await point(115); // the other end of the mark
    assert.equal(await page.ev(written), false, "no second name at the pointer");
    await page.ev("new Promise((r) => setTimeout(r, 3600))");
    assert.equal(await page.ev(name), "visible", "the name stays while the text is marked");

    // with a caret alone the name lies over the line above only for a while, and this pointer brings it back
    await page.ev("window.views[0].dispatch({ selection: { anchor: window.start + 113 } })");
    assert.ok(await page.until(`!${seen("pb-text-peer-selection")}`), "nothing marked");
    assert.ok(await page.until(`${name} === "hidden"`, 60), "gone once the caret stands");
    const on = await page.ev<{ x: number; y: number }>(
      `(() => { const r = ${seen("pb-text-peer-caret")}.getBoundingClientRect(); return { x: r.left + 1, y: r.top + r.height / 2 }; })()`,
    );
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...on, pointerType: "mouse" });
    assert.ok(await page.until(`${name} === "visible"`), "back under the pointer");
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 500, pointerType: "mouse" });
    assert.ok(await page.until(`${name} === "hidden"`), "and gone as the pointer leaves");

    await point(115);
    assert.equal(await page.ev(written), true, "with nothing marked the pointer says whose it is");
    assert.equal(await page.ev(`${seen("peer-pointer")}.dataset.name`), "Rae");

    // this window's own typing above moves what it shows, before anything new arrives
    await page.ev("window.relay.quiet = true");
    await page.ev(`window.views[1].dispatch({ changes: { from: 0, insert: "more\\n" } })`);
    assert.ok(
      await page.until(`(() => {
        const r = ${seen("pb-text-peer-caret")}?.getBoundingClientRect(), at = window.views[1].coordsAtPos(window.start + 118);
        return !!r && Math.abs(r.left - at.left) < 3 && Math.abs(r.top - at.top) < 4;
      })()`),
      "moved with the text",
    );
    await page.ev(`window.views[1].dispatch({ changes: { from: 0, to: 5 } })`);
    await page.ev("window.scroll(1, 60)");
    assert.ok(await caretAt(113), "follows a scroll");

    assert.ok(await gone(120), "a peer not heard from is taken away");
    await page.ev("window.relay.quiet = false");
    assert.ok(await caretAt(113), "and shown again when heard");

    await page.ev("window.drop(1)");
    assert.ok(await gone(), "a lost connection clears them");
    assert.ok(await caretAt(113), "until they are heard again");

    await page.ev("window.views[0].destroy()");
    assert.ok(await gone(), "leaving the file says so");
    assert.equal(await page.ev("window.people[1].length"), 0);
    assert.equal(await page.ev(`document.querySelectorAll("#a .pb-text-peer-layer").length`), 0);
  } finally {
    await page.close();
  }
});
