import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// A resizable side panel's edge (Panel `onWidth`, panelResize.page.tsx), in Chromium with a long list: the handle lies
// beside the body's scroll bar, not over it, so the scroll bar can still be dragged and the last key of a row clicked;
// dragging the edge sizes the panel. Fitted to the window (usePanelFit), the edge stops where the other panel would
// fold. PANEL_SHOTS=<dir> saves the screenshots. Skipped where no Chromium is installed.
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("panel-resize", { width: 1000, height: 560 });
  url = await page.bundle("test/panelResize.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());
type Rect = { x: number; y: number; w: number; h: number; r: number };
const rect = (sel: string) =>
  page.ev<Rect>(
    `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right }; })()`,
  );
const mouse = (type: string, x: number, y: number) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    button: "left",
    buttons: type === "mouseReleased" ? 0 : 1,
    clickCount: 1,
  });
const open = async (theme: string, width = 260, more = "") => {
  await page.navigate(`${url}?theme=${theme}&w=${width}${more}`);
  await page.ev("localStorage.clear()"); // the width the last test kept
  await page.navigate(`${url}?theme=${theme}&w=${width}${more}`);
  await page.until('!!document.querySelector(".panel-handle")');
  await page.ev("document.fonts.ready.then(() => true)");
  await page.settle(500);
};

for (const theme of ["light", "dark"])
  test(
    `long list, ${theme}: the scroll bar can be dragged, the last key of a row clicked, and the edge sized`,
    options,
    async () => {
      await open(theme);
      const body = await rect(".panel[data-side=left] .files-tree");
      const handle = await rect(".panel[data-side=left] .panel-handle");
      const bodyBox = await rect(".panel[data-side=left] .panel-body");
      assert.ok(handle.x >= bodyBox.r - 0.5, `the handle (${handle.x}) starts where the body (${bodyBox.r}) ends`);
      // the scroll bar: press on its thumb (the right edge of the tree), drag down
      assert.ok(
        await page.ev<boolean>(
          `(() => { const t = document.querySelector(".panel[data-side=left] .files-tree"); return t.scrollHeight > t.clientHeight; })()`,
        ),
        "a long list",
      );
      const sx = body.r - 5;
      // Chromium turns a scroll bar's drag into a scroll of its own, which can land a frame after the release has been
      // answered: the position is read once the browser says the scroll is over
      await page.ev(
        `window.scrollEnded = false; document.querySelector(".panel[data-side=left] .files-tree").addEventListener("scrollend", () => (window.scrollEnded = true), { once: true })`,
      );
      await mouse("mousePressed", sx, body.y + 20);
      await mouse("mouseMoved", sx, body.y + 200);
      await mouse("mouseReleased", sx, body.y + 200);
      await page.until("window.scrollEnded");
      const scrolled = await page.ev<number>(`document.querySelector(".panel[data-side=left] .files-tree").scrollTop`);
      assert.ok(scrolled > 100, `the scroll bar was dragged: ${scrolled}`);
      // the last key of a row: its centre, clicked
      const k =
        await page.ev<Rect>(`(() => { const t = document.querySelector(".panel[data-side=left] .files-tree").getBoundingClientRect();
      const b = [...document.querySelectorAll("button[id^=k-]")].map((e) => e.getBoundingClientRect()).find((r) => r.top > t.top + 4 && r.bottom < t.bottom - 4);
      return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right }; })()`);
      await mouse("mousePressed", k.x + k.w / 2, k.y + k.h / 2);
      await mouse("mouseReleased", k.x + k.w / 2, k.y + k.h / 2);
      assert.equal((await page.ev<string[]>("window.clicks")).length, 1, "the row's key was clicked");
      page.save("PANEL_SHOTS", `panel-long-list-${theme}`, await page.shot());
      // the edge: drag it 120 px right
      const hx = handle.x + handle.w / 2,
        hy = handle.y + handle.h / 2;
      await mouse("mousePressed", hx, hy);
      await mouse("mouseMoved", hx + 60, hy);
      await mouse("mouseMoved", hx + 120, hy);
      await mouse("mouseReleased", hx + 120, hy);
      await page.settle(500);
      const panel = await rect(".panel[data-side=left]");
      assert.ok(Math.abs(panel.w - 380) <= 2, `the panel is ${panel.w} px wide`);
      page.save("PANEL_SHOTS", `panel-wider-${theme}`, await page.shot());
    },
  );

for (const theme of ["light", "dark"])
  test(
    `fitted, ${theme}: an edge stops where the other panel would fold: a drag, End, a double click`,
    options,
    async () => {
      await page.resize(1000, 560);
      await open(theme, 260, "&fit=1");
      const widths = async () => [
        Math.round((await rect(".panel[data-side=left]")).w),
        Math.round((await rect(".bay")).w),
        Math.round((await rect(".panel[data-side=right]")).w),
      ];
      const drag = async (by: number) => {
        const h = await rect(".panel[data-side=left] .panel-handle");
        const x = h.x + h.w / 2,
          y = h.y + h.h / 2;
        await mouse("mousePressed", x, y);
        await mouse("mouseMoved", x + by / 2, y);
        await mouse("mouseMoved", x + by, y);
        await mouse("mouseReleased", x + by, y);
        await page.settle(500);
      };
      // 1000 px less the frame's 56, the bay's 320 and the Workspace's 300
      assert.deepEqual(await widths(), [260, 384, 300]);
      await drag(200);
      page.save("PANEL_SHOTS", `panel-fit-drag-${theme}`, await page.shot());
      assert.deepEqual(await widths(), [324, 320, 300], "the drag stops, the Workspace stays");
      await page.ev(`document.querySelector(".panel[data-side=left] .panel-handle").focus()`);
      await page.key("Home");
      await page.key("End");
      await page.settle(500);
      assert.deepEqual(await widths(), [324, 320, 300], "End");
      await page.key("Home");
      await page.settle(500);
      const h = await rect(".panel[data-side=left] .panel-handle");
      for (const clickCount of [1, 2])
        for (const type of ["mousePressed", "mouseReleased"])
          await page.send("Input.dispatchMouseEvent", {
            type,
            x: h.x + h.w / 2,
            y: h.y + h.h / 2,
            button: "left",
            clickCount,
          });
      await page.settle(500);
      assert.deepEqual(await widths(), [324, 320, 300], "a double click, its default 600");
      // narrower, the Workspace is folded: it counts as its slim bar
      await page.resize(760, 560);
      await page.settle(500);
      assert.equal((await widths())[2], 38);
      await drag(200);
      assert.deepEqual(await widths(), [760 - 56 - 320 - 38, 320, 38]);
    },
  );
