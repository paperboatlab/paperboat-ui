// The reader's lightbox in Chromium, on demo/lightbox.tsx (a page drawn from HTML, as Malachite reader draws a note;
// malachite#442): a click on a picture fills the window with it, a click or Esc closes it, and focus goes back to the
// picture; a picture in a link, an icon, a badge and a marked one do not open; the light and dark pair opens the one in
// view; Tab stays inside; a video's expand key opens it, still playing, and closing hands the time back; nothing is
// loaded from the network. LIGHTBOX_SHOTS=<dir> saves the screenshots, light and dark. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("lightbox", { width: 1000, height: 700 });
  url = await page.bundle(path.join(import.meta.dirname, "..", "demo", "lightbox.tsx"));
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
type Box = { x: number; y: number; w: number; h: number };
const box = (sel: string) =>
  ev<Box>(
    `(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const clickOn = async (sel: string) => {
  const b = await box(sel);
  await page.click(b.x + b.w / 2, b.y + b.h / 2);
  await page.settle();
};
const isOpen = () => ev<boolean>('!!document.querySelector(".pb-lightbox")');
const focused = () => ev<string>("document.activeElement?.id || document.activeElement?.className || ''");
const open = async (theme: "light" | "dark" = "light") => {
  await page.resize(1000, 700);
  await page.navigate(`${url}${theme === "dark" ? "?theme=dark" : ""}`);
  await page.until('document.querySelector("#shot")?.complete && document.querySelector("#shot").naturalWidth > 0');
  await page.until('document.querySelector("#shot").hasAttribute("data-pb-zoom")');
};

test(
  "a click on a picture fills the window with it, with its words under it; a click closes it, focus goes back",
  options,
  async () => {
    await open();
    assert.equal(await isOpen(), false);
    assert.equal(await ev<string>('getComputedStyle(document.querySelector("#shot")).cursor'), "zoom-in");
    await clickOn("#shot");
    assert.equal(await isOpen(), true);
    assert.equal(await ev<string>('document.querySelector(".pb-lightbox").getAttribute("role")'), "dialog");
    assert.equal(await ev<string>('document.querySelector(".pb-lightbox").getAttribute("aria-modal")'), "true");
    assert.equal(await ev<string>('document.querySelector(".pb-lightbox-caption").textContent'), "The rig running");
    // as large as fits: more than its 240 px on the page, inside the window
    const b = await box(".pb-lightbox-media");
    assert.ok(b.w > 600 && b.w <= 1000 && b.h <= 700, JSON.stringify(b));
    assert.equal(
      await ev<string>(
        'document.querySelector(".pb-lightbox-media").src === document.querySelector("#shot").currentSrc',
      ),
      true,
    );
    await page.save("LIGHTBOX_SHOTS", "lightbox-light", await page.shot());
    // a click closes it
    await page.click(500, 650);
    await page.settle();
    assert.equal(await isOpen(), false);
    assert.equal(await focused(), "shot", "focus back on the picture");
  },
);

test("a page that comes after the first render is followed: its pictures open too", options, async () => {
  await page.resize(1000, 700);
  await page.navigate(`${url}?late`);
  assert.equal(await ev<boolean>('!!document.querySelector("#shot")'), false, "no page at the first render");
  await page.until('document.querySelector("#shot")?.complete && document.querySelector("#shot").naturalWidth > 0');
  assert.ok(await page.until('document.querySelector("#shot").hasAttribute("data-pb-zoom")'), "it is marked to open");
  await clickOn("#shot");
  assert.equal(await isOpen(), true, "a click opens it");
  await page.key("Escape");
  await page.settle();
  assert.equal(await isOpen(), false);
});

test("Esc closes it, and Enter on the focused picture opens it", options, async () => {
  await open();
  await ev('document.querySelector("#shot").focus()');
  await page.key("Enter");
  await page.settle();
  assert.equal(await isOpen(), true, "Enter opens it");
  await page.key("Escape");
  await page.settle();
  assert.equal(await isOpen(), false, "Esc closes it");
  assert.equal(await focused(), "shot");
  // a click also, then Esc
  await clickOn("#shot");
  assert.equal(await isOpen(), true);
  await page.key("Escape");
  await page.settle();
  assert.equal(await isOpen(), false);
});

test("focus stays inside while it is open", options, async () => {
  await open();
  await clickOn("#shot");
  assert.equal(await focused(), "pb-lightbox-close", "on the close key");
  for (const shift of [0, 8]) {
    await page.key("Tab", shift);
    assert.equal(await ev<boolean>('!!document.activeElement.closest(".pb-lightbox")'), true, `Tab ${shift}`);
  }
  // the close key closes it
  await page.key("Enter");
  await page.settle();
  assert.equal(await isOpen(), false);
});

test("a picture in a link, an icon, a badge and a marked one stay as they are", options, async () => {
  await open();
  for (const id of ["linked", "icon", "badge", "nozoom"]) {
    assert.equal(await ev<boolean>(`document.querySelector("#${id}").hasAttribute("data-pb-zoom")`), false, id);
    assert.notEqual(await ev<string>(`getComputedStyle(document.querySelector("#${id}")).cursor`), "zoom-in", id);
  }
  await clickOn("#nozoom");
  assert.equal(await isOpen(), false);
  await clickOn("#badge");
  assert.equal(await isOpen(), false);
  await clickOn("#icon");
  assert.equal(await isOpen(), false);
});

for (const theme of ["light", "dark"] as const)
  test(`a light and dark pair opens the one in view (${theme})`, options, async () => {
    await open(theme);
    const id = theme === "dark" ? "#dark" : "#light";
    await clickOn(id);
    assert.equal(
      await ev<boolean>(
        `document.querySelector(".pb-lightbox-media").src === document.querySelector("${id}").currentSrc`,
      ),
      true,
    );
    assert.equal(
      await ev<string>('document.querySelector(".pb-lightbox-caption").textContent'),
      theme === "dark" ? "Wiring, dark" : "Wiring, light",
    );
    await page.save("LIGHTBOX_SHOTS", `lightbox-pair-${theme}`, await page.shot());
    await page.key("Escape");
    await page.settle();
  });

test("a video's expand key opens it in the lightbox, playing on; closing hands the time back", options, async () => {
  await open();
  assert.ok(await page.until('document.querySelector(".doc").dataset.ready === "true"', 100, 100), "the clip loaded");
  // a click on the video plays it (the page's own control); it doesn't open the lightbox
  await ev('document.querySelector("#vid").play()');
  assert.ok(await page.until('document.querySelector("#vid").currentTime > 0.2', 60, 100), "playing");
  await ev('document.querySelector("#clip").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }))');
  await page.until('document.querySelector(".pb-expand").getBoundingClientRect().width > 0');
  await ev('document.querySelector(".pb-expand").focus()');
  await clickOn(".pb-expand");
  assert.equal(await isOpen(), true);
  assert.equal(await ev<string>('document.querySelector(".pb-lightbox video") ? "video" : ""'), "video");
  assert.equal(await ev<boolean>('document.querySelector("#vid").paused'), true, "the page's own is still");
  const at = await ev<number>('document.querySelector(".pb-lightbox video").currentTime');
  assert.ok(at > 0.1, `it goes on from where it was (${at})`);
  assert.ok(
    await page.until('document.querySelector(".pb-lightbox video").currentTime > ' + at + " + 0.2", 60, 100),
    "playing",
  );
  await page.save("LIGHTBOX_SHOTS", "lightbox-video-light", await page.shot());
  // a click on the video itself (its own play and pause) leaves it open
  const v = await box(".pb-lightbox video");
  await page.click(v.x + v.w / 2, v.y + v.h / 2);
  await page.settle();
  assert.equal(await isOpen(), true, "a click on the video does not close it");
  assert.equal(await ev<boolean>('document.querySelector(".pb-lightbox video").paused'), true, "it paused");
  const stopped = await ev<number>('document.querySelector(".pb-lightbox video").currentTime');
  await page.key("Escape");
  await page.settle();
  assert.equal(await isOpen(), false);
  const back = await ev<number>('document.querySelector("#vid").currentTime');
  assert.ok(Math.abs(back - stopped) < 0.05, `the page's video is at ${stopped}, not ${back}`);
  assert.equal(await focused(), "pb-expand", "focus back on the expand key");
});

test("nothing comes from the network, and the page has no errors", options, async () => {
  await open();
  await clickOn("#shot");
  await page.key("Escape");
  const urls = await ev<string[]>("performance.getEntriesByType('resource').map((r) => r.name)");
  assert.deepEqual(
    urls.filter((u) => /^https?:/.test(u)),
    [],
  );
  assert.equal(await ev<number>("window.__errors?.length ?? 0"), 0);
});
