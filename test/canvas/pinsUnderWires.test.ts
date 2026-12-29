// A board drawn as a part (pinsUnderWires.page.tsx) lies under the wires: its pins stay free to press, a wire over it
// is picked before it, and it stays under while it is selected. `PINS_SHOTS=<folder>` keeps a picture, light and dark.
// Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Point = [number, number];

test("a board lies under the wires, and its pins still take a press and a new wire", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("pins-under-wires", { width: 620, height: 380 });
  const { ev, send } = chrome;
  try {
    const page = await chrome.bundle("test/canvas/pinsUnderWires.page.tsx", {
      head: "<style>*, *::before, *::after { box-sizing: border-box }</style>",
      body: "margin:0;background:var(--surface-panel)",
      root: "width:100vw;height:100vh",
    });
    await chrome.resize(640, 400);
    const open = async (url: string) => {
      await chrome.navigate(url);
      await chrome.until(`document.querySelectorAll(".react-flow__edge-path").length === 3`);
      await chrome.settle();
      await sleep(150); // ports measured, wires routed round the parts
    };
    await open(page);

    /** The middle of a pin's pad. */
    const pad = (pin: string) =>
      ev<Point>(`(() => {
        const g = [...document.querySelectorAll(".pb-pinout-pin")].find((p) => p.textContent === "${pin}");
        const r = g.querySelector("rect").getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
    /** What a press at a point reaches: a port, a wire by its id, or a part by its id. */
    const under = ([x, y]: Point) =>
      ev<string>(`(() => {
        const e = document.elementFromPoint(${x}, ${y});
        if (e.closest(".react-flow__handle")) return "port";
        const edge = e.closest(".react-flow__edge");
        return edge ? "wire " + edge.dataset.id : "part " + e.closest(".react-flow__node")?.dataset.id;
      })()`);
    const layer = () => ev<string>(`getComputedStyle(document.querySelector('[data-id="board"]')).zIndex`);

    for (const pin of ["D9", "D2", "GND"]) assert.equal(await under(await pad(pin)), "port", pin);

    // each wire is drawn from its pin's edge, half the port's 8px out from the pad's middle
    for (const [id, pin] of [
      ["d9", "D9"],
      ["gnd", "GND"],
      ["over", "D2"],
    ]) {
      const start = await ev<Point>(`(() => {
        const path = document.querySelector('.react-flow__edge[data-id="${id}"] .react-flow__edge-path');
        const at = path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
        return [at.x, at.y];
      })()`);
      const [x, y] = await pad(pin);
      assert.ok(Math.abs(Math.hypot(start[0] - x, start[1] - y) - 4) < 1, `${id} starts ${start} at ${[x, y]}`);
    }

    // half way along its run over the board, the wire is what a press reaches; beside it, the board
    assert.equal(await under([250, 215]), "wire over");
    assert.equal(await under([250, 195]), "part board");
    assert.equal(await layer(), "-1");

    const mouse = (type: string, [x, y]: Point, buttons: number) =>
      send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1, pointerType: "mouse" });
    await chrome.click(250, 195);
    await chrome.until(`!!document.querySelector('.react-flow__node.selected')`);
    assert.equal(await layer(), "-1", "also while it is selected");

    // a press on a pin that has a wire pulls a new one, and leaves that one where it is
    const from = await pad("D9");
    const to = await ev<Point>(`(() => {
      const r = document.querySelector('[data-id="motor"] .react-flow__handle[data-handleid="n"]').getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
    await mouse("mouseMoved", from, 0);
    await mouse("mousePressed", from, 1);
    for (let i = 1; i <= 8; i++)
      await mouse("mouseMoved", [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8], 1);
    await mouse("mouseReleased", to, 0);
    await chrome.until("!!window.made || !!window.moved");
    assert.deepEqual(await ev("[window.made?.source, window.made?.sourceHandle, window.moved ?? null]"), [
      "board",
      "D9",
      null,
    ]);

    for (const theme of ["light", "dark"]) {
      await open(theme === "light" ? page : `${page}?dark`);
      chrome.save("PINS_SHOTS", `pins-${theme}`, await chrome.shot());
    }
  } finally {
    await chrome.close();
  }
});
