import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The Files tree in a host's own order, in Chromium (fileTreeOrder.page.tsx): ghost rows (FileEntry.ghost, a line that
// names no file) are dashed, never dragged, and a press or Enter opens the host's menu for them instead of opening;
// with onReorder a drop on a row's edge is a line between rows (drawn, then told as before or after the row), a
// folder's middle still takes the file into it (onMove). FILES_SHOTS=<dir> saves the screenshots, light and dark.
// Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("file-tree-order", { width: 600, height: 900 });
  url = await page.bundle("test/fileTreeOrder.page.tsx");
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (theme = "light") => {
  await page.navigate(`${url}?theme=${theme}`);
  await page.until('document.querySelectorAll("[role=treeitem]").length');
  await ev("document.fonts.ready.then(() => true)");
  await sleep(200);
};
const told = () => ev<string[]>("window.told.splice(0)");
const row = (p: string) => `document.querySelector('[role=treeitem][data-path="${p}"]')`;
// a drag of `from` over `to` at `frac` of its height (0 its top, 1 its bottom), dropped there unless `hold`
const drag = async (from: string, to: string, frac: number, hold = false) => {
  await ev(`(() => {
    const a = ${row(from)}, b = ${row(to)}, r = b.getBoundingClientRect(), dt = new DataTransfer();
    const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 60, clientY: r.top + r.height * ${frac} };
    window.dt = dt;
    a.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
    b.dispatchEvent(new DragEvent("dragenter", at));
    b.dispatchEvent(new DragEvent("dragover", at));
    window.dropAt = () => { b.dispatchEvent(new DragEvent("drop", at)); a.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt })); };
    return true;
  })()`);
  await sleep(80);
  if (!hold) await drop();
};
const drop = async () => {
  await ev("(window.dropAt(), true)");
  await sleep(80);
};
const line = () =>
  ev<{ side: string; row: string } | null>(`(() => {
    const l = document.querySelector(".file-drop-line");
    return l && { side: l.classList.contains("before") ? "before" : "after", row: l.closest("[role=treeitem]").dataset.path };
  })()`);

test(
  "a ghost row is dashed and never dragged; a press or Enter opens the host's menu, not the file",
  options,
  async () => {
    await open();
    const look = await ev<{ ghost: boolean; drag: string; dash: string; plain: string }>(`(() => {
    const g = ${row("stations/calibration")}, f = ${row("stations/placing-blocks.md")};
    return { ghost: g.classList.contains("ghost"), drag: g.getAttribute("draggable") + "/" + f.getAttribute("draggable"),
      dash: getComputedStyle(g.querySelector(".nm")).textDecorationStyle, plain: getComputedStyle(f.querySelector(".nm")).textDecorationLine };
  })()`);
    assert.deepEqual(look, { ghost: true, drag: "false/true", dash: "dashed", plain: "none" });
    await ev(`(${row("stations/calibration")}.click(), true)`);
    await sleep(100);
    assert.equal(
      await ev(`document.querySelector(".file-menu.own .menu-note")?.textContent`),
      "[[calibration]] in stations/index.md names no note",
    );
    const shot = await page.shot();
    page.save("FILES_SHOTS", "ghost-menu-light", shot);
    await ev(
      `([...document.querySelectorAll(".file-menu.own .menu-item")].find((b) => b.textContent.includes("Remove the line")).click(), true)`,
    );
    await sleep(100);
    assert.deepEqual(await told(), ["remove stations/calibration"], "the menu's item ran, nothing was opened");
    // Enter on a ghost: its menu; Delete and F2 do nothing to it
    await ev(`(${row("stations/wiring")}.focus(), true)`);
    await page.key("Delete");
    await page.key("F2");
    await page.key("Enter");
    await sleep(100);
    assert.ok(await ev(`!!document.querySelector(".file-menu.own .menu-note")`), "Enter opened its menu");
    assert.deepEqual(await told(), []);
    await page.key("Escape");
    // a real row still opens on a press
    await ev(`(${row("stations/placing-blocks.md")}.click(), true)`);
    assert.deepEqual(await told(), ["open stations/placing-blocks.md"]);
  },
);

test(
  "a drop on a row's edge is a line between rows, told before or after it; a folder's middle takes the file",
  options,
  async () => {
    await open();
    await drag("stations/placing-blocks.md", "stations/what-a-station-is.md", 0.2, true);
    assert.deepEqual(await line(), { side: "before", row: "stations/what-a-station-is.md" });
    assert.ok(
      await ev(`${row("stations/placing-blocks.md")}.classList.contains("dragged")`),
      "the dragged row is faint",
    );
    page.save("FILES_SHOTS", "drop-between-light", await page.shot());
    await drop();
    assert.equal(await line(), null, "the line goes with the drop");
    assert.deepEqual(await told(), ["reorder stations/placing-blocks.md before stations/what-a-station-is.md"]);
    // the lower half of a ghost: after it (a ghost is a place in the host's list)
    await drag("stations/wiring-a-station.md", "stations/wiring", 0.8);
    assert.deepEqual(await told(), ["reorder stations/wiring-a-station.md after stations/wiring"]);
    // a folder: its top quarter before it, its middle into it
    await drag("todo.md", "reference", 0.1);
    await drag("todo.md", "reference", 0.5);
    assert.deepEqual(await told(), ["reorder todo.md before reference", "move todo.md into reference"]);
    // a folder never lands beside what it holds, nor in it
    await drag("stations", "stations/index.md", 0.2, true);
    assert.equal(await line(), null);
    await drop();
    assert.deepEqual(await told(), []);
  },
);

test("the screenshots, dark", options, async () => {
  await open("dark");
  await ev(`(${row("stations/calibration")}.click(), true)`);
  await sleep(150);
  page.save("FILES_SHOTS", "ghost-menu-dark", await page.shot());
  await page.key("Escape");
  await drag("stations/placing-blocks.md", "stations/what-a-station-is.md", 0.2, true);
  page.save("FILES_SHOTS", "drop-between-dark", await page.shot());
  await drop();
});
