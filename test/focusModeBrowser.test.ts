import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, SHIFT } from "./browser.ts";

// Focus mode in Chromium (focusMode.page.tsx, paperboat-ui#67): with the focus in the kit's real editor, in Standard,
// Vim (normal and insert) and Helix keys, and the app's own keys binding Ctrl Shift F, Ctrl Shift Enter, Ctrl Enter and
// Shift Enter, and its registry holding Find (Ctrl F) and a command on Ctrl Shift F, a real Ctrl Shift F collapses every
// panel (the rail and the bar stay) and reaches neither the editor, nor its keys, nor any command;
// the same key draws exactly the layout it left, every panel at the same place and size. FOCUS_SHOTS=<dir> also saves
// the light and dark screenshots, before and in focus mode. Skipped where no Chromium is installed (CHROME names one).

type Box = { name: string; cls: string; x: number; y: number; w: number; h: number };

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("focus-mode", { width: 1280, height: 760 });
  url = await page.bundle("test/focusMode.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
// a real key: Chromium's own keydown (and an Enter's text, which an editor would insert unless the key is stopped)
const key = (k: string, modifiers = 0) => page.key(k, modifiers);
const settle = () => page.settle(); // the panels' slide (--slide)
const boxes = () =>
  ev<Box[]>(`[...document.querySelectorAll(".rail, .bar, .panel, .split-pane, .bay")].map((e) => {
    const r = e.getBoundingClientRect();
    return { name: e.getAttribute("aria-label") ?? e.className, cls: e.className, x: r.x, y: r.y, w: r.width, h: r.height };
  })`);
const doc = () =>
  ev<string>('[...document.querySelectorAll(".cm-content .cm-line")].map((l) => l.textContent).join("\\n")');
const shot = async (name: string) => page.save("FOCUS_SHOTS", name, await page.shot());

test(
  "Ctrl Shift F in the editor: every panel collapses, and comes back to the pixel; the editor never gets it",
  options,
  async () => {
    const cases: [string, string, string[]][] = [
      ["standard", "light", []],
      ["vim", "dark", []],
      ["vim", "light", ["i"]],
      ["helix", "light", []],
    ];
    for (const [keys, theme, first] of cases) {
      const what = `${keys}${first.length ? " (insert mode)" : ""}`;
      await page.navigate(`${url}?keys=${keys}&theme=${theme}`);
      await page.until('document.querySelectorAll(".cm-content").length');
      await ev('document.querySelector(".cm-content").focus()');
      for (const k of first) await key(k);
      await settle();
      const text = await doc(),
        before = await boxes();
      if (keys === "standard") await shot(`before-${theme}`);

      await key("F", CTRL | SHIFT);
      await settle();
      assert.equal(await ev<boolean>("window.focusOn"), true, `${what}: on`);
      assert.deepEqual(
        await ev<string[]>("window.swallowed"),
        [],
        `${what}: neither the editor's keys nor any command got it`,
      );
      assert.equal(await doc(), text, `${what}: nothing typed`);
      assert.equal(
        await ev<number>('document.querySelectorAll(".cm-search, .cm-panel.cm-search").length'),
        0,
        `${what}: no search panel`,
      );
      assert.equal(
        await ev<boolean>('document.activeElement?.classList.contains("cm-content")'),
        true,
        `${what}: the focus stays in the editor`,
      );
      const on = await boxes();
      const at = (bs: Box[], n: string) => bs.find((b) => b.name === n)!;
      for (const n of ["Files", "Figure 1", "Workspace"])
        assert.ok(
          /\bhidden\b/.test(at(on, n).cls) && at(on, n).w <= 40,
          `${what}: ${n} collapsed to its slim bar (${at(on, n).w} px)`,
        );
      assert.ok(
        /\bhidden\b/.test(at(on, "Console").cls) && at(on, "Console").h < 60,
        `${what}: the Console collapsed to its head`,
      );
      assert.ok(
        at(on, "Pages").w > 0 && on.some((b) => /\bbar\b/.test(b.cls) && b.h > 0),
        `${what}: the rail and the bar stay`,
      );
      assert.ok(
        at(on, "Script").w > at(before, "Script").w + 400 && at(on, "Script").h > at(before, "Script").h + 80,
        `${what}: the script takes the room`,
      );
      if (keys === "standard") await shot(`focus-${theme}`);
      if (keys === "vim" && theme === "dark") {
        await shot("focus-dark");
      }

      await key("Escape");
      await settle();
      assert.equal(await ev<boolean>("window.focusOn"), true, `${what}: Esc doesn't leave`);
      await key("F", CTRL | SHIFT);
      await settle();
      assert.equal(await ev<boolean>("window.focusOn"), false, `${what}: off`);
      const after = await boxes();
      assert.deepEqual(
        after.map((b) => b.name),
        before.map((b) => b.name),
      );
      for (const [i, b] of before.entries())
        for (const k of ["x", "y", "w", "h"] as const)
          assert.ok(Math.abs(after[i][k] - b[k]) < 0.5, `${what}: ${b.name} ${k} ${b[k]} → ${after[i][k]}`);
      assert.deepEqual(
        after.map((b) => b.cls),
        before.map((b) => b.cls),
        `${what}: collapsed as before (the Workspace still)`,
      );
      assert.deepEqual(await ev<string[]>("window.swallowed"), [], what);
      if (keys === "vim" && theme === "dark") await shot("before-dark");
    }
  },
);

test("the editor's own keys still reach the app's bindings, and focus mode stays off", options, async () => {
  // the editor's own keys still work: Ctrl Shift Enter (Run all cells), Ctrl Enter and Shift Enter reach the app's
  // bindings, and focus mode stays off
  await key("Enter", CTRL | SHIFT);
  await key("Enter", CTRL);
  await key("Enter", SHIFT);
  assert.deepEqual(await ev<string[]>("window.swallowed"), ["Ctrl Shift Enter", "Ctrl Enter", "Shift Enter"]);
  assert.equal(await ev<boolean>("window.focusOn"), false);
});
