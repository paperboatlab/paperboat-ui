// A plate turned or flipped while wired, in Chromium (turnedPorts.page.tsx): its port squares go where rotateIcon puts
// them, at iconPortPoint, and its wires end on them, in their middle, at all four rotations with and without a mirror, whether
// the class draws its port as a square or as a diamond, and each is painted as what it is. The plate keeps
// its size when it turns (a square one), so React Flow sees no resize and only CompactBlock can say its ports moved. A
// diamond as drawn has its middle on the plate's edge, on each side.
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
/** Whether a port's side, turned by 45°, and its corner are painted in ink, in each of its four quarters: from a PNG of
 *  the 16 px square round the port, four times as large, and half the port's width. Both are half a px inside its edge. */
const painted = (png: string, half: number) => `(async () => {
  const b = await createImageBitmap(await (await fetch("data:image/png;base64,${png}")).blob());
  const g = new OffscreenCanvas(b.width, b.height).getContext("2d");
  g.drawImage(b, 0, 0);
  const ink = getComputedStyle(document.querySelector(".react-flow__handle")).borderTopColor.match(/\\d+/g).map(Number);
  const [side, corner] = [${(half - 0.5) / Math.SQRT2}, ${half - 0.5}].map((off) =>
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => {
      const px = g.getImageData(Math.floor((8 + x * off) * 4), Math.floor((8 + y * off) * 4), 1, 1).data;
      return ink.every((c, i) => Math.abs(c - px[i]) < 60);
    }));
  return { side, corner };
})()`;
/** The middle of all that is painted in the port's ink, in px from the corner of a PNG four times as large. */
const inkMiddle = (png: string) => `(async () => {
  const b = await createImageBitmap(await (await fetch("data:image/png;base64,${png}")).blob());
  const g = new OffscreenCanvas(b.width, b.height).getContext("2d");
  g.drawImage(b, 0, 0);
  const ink = getComputedStyle(document.querySelector(".react-flow__handle")).borderTopColor.match(/\\d+/g).map(Number);
  const { data } = g.getImageData(0, 0, b.width, b.height);
  const xs = [], ys = [];
  for (let i = 0; i < data.length; i += 4)
    if (ink.every((c, k) => Math.abs(c - data[i + k]) < 60)) {
      xs.push((i / 4) % b.width);
      ys.push(Math.floor(i / 4 / b.width));
    }
  return [xs, ys].map((all) => (Math.min(...all) + Math.max(...all) + 1) / 2 / 4);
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
    for (const [handle, rotation] of (["square", "diamond"] as const).flatMap((h) =>
      ([0, 90, 180, 270] as const).map((r) => [h, r] as const),
    ))
      for (const mirror of [false, true]) {
        const what = `${handle}, ${rotation}°${mirror ? " mirrored" : ""}`;
        await ev(`window.place(${rotation}, ${mirror}, "${handle}")`);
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
        // a square is painted in its corners, a diamond isn't, but along a slanted side in each quarter
        for (const [id, [h]] of Object.entries(seen.ports)) {
          const clip = { x: h.x - 8, y: h.y - 8, width: 16, height: 16, scale: 4 };
          const { data } = await chrome.send("Page.captureScreenshot", { format: "png", clip });
          const { side, corner } = await ev<Record<"side" | "corner", boolean[]>>(painted(data, h.hw));
          const diamond = handle === "diamond";
          assert.ok(
            side.every((ink) => ink === diamond) && corner.every((ink) => ink !== diamond),
            `${what}: ${id} isn't painted as a ${handle} (ink on its slanted sides: ${side}, in its corners: ${corner})`,
          );
        }
        if (handle === "diamond")
          for (const [id, [h]] of Object.entries(seen.ports)) {
            // a wider look than the port's own box: a diamond that stands beside its edge is still seen whole
            const clip = { x: h.x - 16, y: h.y - 16, width: 32, height: 32, scale: 4 };
            const { data } = await chrome.send("Page.captureScreenshot", { format: "png", clip });
            const [x, y] = await ev<[number, number]>(inkMiddle(data));
            const [ox, oy] = OUT[h.side];
            const plate = { x: h.x - h.onPlate.x, y: h.y - h.onPlate.y };
            // how far out of the plate the drawn middle stands, from the edge on the port's side
            const out = ox
              ? (clip.x + x - plate.x - (ox > 0 ? h.onPlate.w : 0)) * ox
              : (clip.y + y - plate.y - (oy > 0 ? h.onPlate.h : 0)) * oy;
            assert.ok(Math.abs(out) <= 1, `${what}: ${id}'s diamond stands ${out.toFixed(1)} px out of its edge`);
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
            const aside = Math.abs((at.x - h.x) * oy + (at.y - h.y) * ox);
            assert.ok(aside <= 0.5, `${what}: ${id} ends ${aside.toFixed(1)} px beside the middle of ${end}`);
            assert.ok((next.x - at.x) * ox + (next.y - at.y) * oy > 2, `${what}: ${id} leaves ${end} outwards`);
          }
        }
      }
  } finally {
    await chrome.close();
  }
});
