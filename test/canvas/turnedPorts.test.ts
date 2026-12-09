// A plate turned or flipped while wired, in Chromium (turnedPorts.page.tsx): its port squares go where rotateIcon puts
// them, at iconPortPoint, and its wires follow them, at all four rotations with and without a mirror. The plate keeps
// its size when it turns (a square one), so React Flow sees no resize and only CompactBlock can say its ports moved.
// Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";
import { rotateIcon } from "../../src/canvas/geometry.ts";
import { iconPortPoint } from "../../src/canvas/ports.ts";

/** Each wire's ends on screen and the point 4 px along from each; each port square's box and side. */
const MEASURE = `(() => {
  const pt = (p, at) => { const q = p.getPointAtLength(at).matrixTransform(p.getScreenCTM()); return { x: q.x, y: q.y }; };
  const wires = {};
  for (const g of document.querySelectorAll(".react-flow__edge")) {
    const p = g.querySelector("path.react-flow__edge-path"), n = p.getTotalLength();
    wires[g.dataset.id] = { from: pt(p, 0), fromNext: pt(p, 4), to: pt(p, n), toNext: pt(p, n - 4) };
  }
  const ports = {};
  for (const h of document.querySelectorAll(".react-flow__handle")) {
    const r = h.getBoundingClientRect(), node = h.closest(".react-flow__node");
    const plate = node.querySelector(".plate").getBoundingClientRect();
    const side = ["left", "right", "top", "bottom"].find((s) => h.classList.contains("react-flow__handle-" + s));
    (ports[node.dataset.id + "." + h.dataset.handleid] ??= []).push({
      x: r.x + r.width / 2, y: r.y + r.height / 2, hw: r.width / 2, hh: r.height / 2, side,
      onPlate: { x: r.x + r.width / 2 - plate.x, y: r.y + r.height / 2 - plate.y, w: plate.width, h: plate.height },
    });
  }
  return { wires, ports };
})()`;
const OUT = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] } as const;

test("a wired plate turned or flipped: its port squares go round with it and its wires end on them", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("turned-ports", { width: 1000, height: 700 });
  const { ev } = chrome;
  try {
    const url = await chrome.bundle("test/canvas/turnedPorts.page.tsx");
    const until = async (what: string, expression: string) =>
      assert.ok(await chrome.until(`!!(${expression})`), `waited for ${what}`);
    const base = {
      g: [],
      ports: [
        { id: "p", class: "Pin", side: "left" as const, at: 50 },
        { id: "n", class: "Pin", side: "right" as const, at: 50 },
      ],
    };
    await chrome.navigate(url);
    await until("the plates", `document.querySelectorAll(".react-flow__edge-path").length === 2`);
    for (const rotation of [0, 90, 180, 270] as const)
      for (const mirror of [false, true]) {
        const what = `${rotation}°${mirror ? " mirrored" : ""}`;
        await ev(`window.place(${rotation}, ${mirror})`);
        await sleep(200);
        type Port = {
          x: number;
          y: number;
          hw: number;
          hh: number;
          side: keyof typeof OUT;
          onPlate: { x: number; y: number; w: number; h: number };
        };
        type Pt = { x: number; y: number };
        const seen = await ev<{
          wires: Record<string, { from: Pt; fromNext: Pt; to: Pt; toNext: Pt }>;
          ports: Record<string, Port[]>;
        }>(MEASURE);
        for (const port of rotateIcon(base, { rotation, mirror }).ports!) {
          for (const h of seen.ports[`a.${port.id}`]) {
            assert.equal(h.side, port.side, `${what}: a.${port.id} on the ${port.side}`);
            const want = iconPortPoint({ w: h.onPlate.w - 2, h: h.onPlate.h - 2 }, port.side, port.at); // inside its border
            assert.ok(
              Math.abs(h.onPlate.x - want.x) <= 0.5 && Math.abs(h.onPlate.y - want.y) <= 0.5,
              `${what}: a.${port.id} drawn at ${JSON.stringify(h.onPlate)}, iconPortPoint says ${JSON.stringify(want)}`,
            );
          }
        }
        for (const [id, w] of Object.entries(seen.wires)) {
          const [s, t] = id.split("|");
          for (const [end, at, next] of [
            [s, w.from, w.fromNext],
            [t, w.to, w.toNext],
          ] as const) {
            const h = seen.ports[end][0];
            const off = Math.hypot(Math.max(0, Math.abs(at.x - h.x) - h.hw), Math.max(0, Math.abs(at.y - h.y) - h.hh));
            assert.ok(off <= 1, `${what}: ${id} ends ${off.toFixed(1)} px off ${end}'s square`);
            const [ox, oy] = OUT[h.side];
            assert.ok((next.x - at.x) * ox + (next.y - at.y) * oy > 2, `${what}: ${id} leaves ${end} outwards`);
          }
        }
      }
  } finally {
    await chrome.close();
  }
});
