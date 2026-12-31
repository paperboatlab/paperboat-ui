// Arrange for a flow with a direction (src/canvas/arrangeFlow.ts), on small made-up flows: blocks as the canvas
// draws a plate, wires between their ports. What it answers is applied as an app applies it and judged on the wires as
// the canvas routes them.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import * as esbuild from "esbuild";
import {
  type ArrangeBlock,
  type Arranged,
  type ArrangeDrawing,
  arrangeFlow,
  arrangeScore,
  type ArrangeWire,
} from "../../src/canvas/arrangeFlow.ts";
import { arrangeOff } from "../../src/canvas/arrangeOff.ts";
import { arrangeWorker } from "../../src/canvas/build.js";
import { PLATE_BORDER, portOffset, sideLength } from "../../src/canvas/ports.ts";
import type { Side } from "../../src/canvas/wireRouting.ts";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

const WIDTH = 64;
const NAME = 21;
const SIDES = ["left", "right", "top", "bottom"] as const;

/** A block as CompactBlock draws it with these ports on each side, its name under the plate. */
function plate(
  id: string,
  at: [number, number],
  sides: Partial<Record<Side, string[]>>,
  inputs: readonly string[],
  more: Partial<ArrangeBlock> = {},
): ArrangeBlock {
  const height = sideLength(Math.max(sides.left?.length ?? 0, sides.right?.length ?? 0), 54) + 2;
  const ports = SIDES.flatMap((side) =>
    (sides[side] ?? []).map((port, i) => {
      const sideways = side === "left" || side === "right";
      const along = PLATE_BORDER + portOffset(sides[side]!.length, i, (sideways ? height : WIDTH) - 2 * PLATE_BORDER);
      return {
        id: port,
        dir: inputs.includes(port) ? ("in" as const) : ("out" as const),
        side,
        x: sideways ? (side === "left" ? PLATE_BORDER : WIDTH - PLATE_BORDER) : along,
        y: sideways ? along : side === "top" ? PLATE_BORDER : height - PLATE_BORDER,
      };
    }),
  );
  return {
    id,
    x: at[0],
    y: at[1],
    width: WIDTH,
    height: height + NAME,
    ports,
    plate: { width: WIDTH, height, least: 56 },
    turns: true,
    ...more,
  };
}
const block = (
  id: string,
  at: [number, number],
  inputs: string[],
  outputs: string[],
  more: Partial<ArrangeBlock> = {},
) => plate(id, at, { ...(inputs.length && { left: inputs }), ...(outputs.length && { right: outputs }) }, inputs, more);
const sum = (id: string, at: [number, number], inputs: string[]) =>
  block(id, at, inputs, ["y"], { sum: true, movable: inputs });
/** A note: text with no port, standing by the flow. */
const note = (id: string, at: [number, number], width = 100, height = 40): ArrangeBlock => ({
  id,
  x: at[0],
  y: at[1],
  width,
  height,
  ports: [],
  note: true,
});

const wires = (...list: string[]): ArrangeWire[] =>
  list.map((w) => {
    const [[source, sourceHandle], [target, targetHandle]] = w.split(">").map((end) => end.split("."));
    return { source, sourceHandle, target, targetHandle };
  });

/** The drawing as an app has it after saving and drawing the answer. */
function apply(drawing: ArrangeDrawing, answer: Arranged): ArrangeDrawing {
  return {
    wires: drawing.wires,
    blocks: drawing.blocks.map((b) => {
      const q = answer.blocks.get(b.id);
      if (!q) return b;
      if (!q.sides) return { ...b, x: q.x, y: q.y };
      const inputs = b.ports.filter((p) => p.dir === "in").map((p) => p.id);
      const { id, sum: isSum, movable } = b;
      return { ...plate(id, [q.x, q.y], q.sides, inputs, { sum: isSum }), turned: q.turned, movable };
    }),
    ...(drawing.frames && {
      frames: drawing.frames.map((f) => ({ ...f, ...answer.frames.get(f.id) })),
    }),
  };
}

/** Arranged and applied; a second press finds nothing to do, and nothing lies on anything. */
function arranged(drawing: ArrangeDrawing): { answer: Arranged; after: ArrangeDrawing } {
  const answer = arrangeFlow(drawing);
  assert.ok(answer, "something is better arranged");
  const after = apply(drawing, answer);
  assert.equal(arrangeFlow(after), null, "a second press changes nothing");
  const score = arrangeScore(after);
  assert.equal(score.overlaps, 0, "no block on another");
  assert.equal(score.insideBlocks, 0, "no wire through a block");
  return { answer, after };
}
const at = (drawing: ArrangeDrawing, id: string) => drawing.blocks.find((b) => b.id === id)!;
const middle = (drawing: ArrangeDrawing, id: string) => at(drawing, id).y + at(drawing, id).plate!.height / 2;
const on = (a: ArrangeBlock, b: ArrangeBlock) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

/** A control loop with what it measures fed back, drawn by someone in no order. */
const loop: ArrangeDrawing = {
  blocks: [
    block("set", [400, 260], [], ["y"]),
    sum("error", [40, 0], ["a", "b"]),
    block("control", [640, 80], ["u"], ["y"]),
    block("motor", [40, 300], ["u"], ["y"]),
    block("scope", [200, 40], ["in"], []),
    block("sensor", [700, 340], ["u"], ["y"]),
  ],
  wires: wires(
    "set.y>error.a",
    "error.y>control.u",
    "control.y>motor.u",
    "motor.y>scope.in",
    "motor.y>sensor.u",
    "sensor.y>error.b",
  ),
};

test("a loop reads from left to right on one line, its way back underneath and turned", () => {
  const { answer, after } = arranged(loop);
  const path = ["set", "error", "control", "motor", "scope"];
  for (const id of path) assert.ok(Math.abs(middle(after, id) - middle(after, "set")) <= 1, `${id} on the line`);
  for (const [i, id] of path.entries())
    if (i) assert.ok(at(after, id).x > at(after, path[i - 1]).x, `${id} to the right`);
  assert.equal(answer.blocks.get("sensor")!.turned, true);
  assert.ok(at(after, "sensor").y > at(after, "motor").y, "the way back is underneath");
  assert.equal(arrangeScore(after).crossings, 0);
  // the fed back wire enters its sum from below, the set value stays on the left
  assert.deepEqual(answer.blocks.get("error")!.sides, { left: ["a"], right: ["y"], bottom: ["b"] });
});

test("a disturbance comes into the path from above", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      block("set", [0, 200], [], ["y"]),
      block("load", [0, 0], [], ["y"]),
      block("control", [300, 120], ["u"], ["y"]),
      sum("in", [150, 320], ["a", "b"]),
      block("plant", [450, 0], ["u"], ["y"]),
      block("scope", [20, 360], ["in"], []),
    ],
    wires: wires("set.y>control.u", "control.y>in.a", "load.y>in.b", "in.y>plant.u", "plant.y>scope.in"),
  };
  const { answer, after } = arranged(drawing);
  assert.deepEqual(answer.blocks.get("in")!.sides, { left: ["a"], right: ["y"], top: ["b"] });
  assert.ok(at(after, "load").y < at(after, "control").y, "what comes from above stands above");
});

test("a port that may not move stays", () => {
  const still: ArrangeDrawing = {
    ...loop,
    blocks: loop.blocks.map((b) => (b.id === "error" ? { ...b, movable: [] } : b)),
  };
  const answer = arrangeFlow(still)!;
  assert.equal(answer.blocks.get("error")!.sides, undefined);
});

test("two wires that cross by hand no longer do", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      block("a", [0, 0], [], ["y"]),
      block("b", [0, 200], [], ["y"]),
      sum("join", [480, 100], ["a", "b"]),
      block("p", [240, 200], ["u"], ["y"]),
      block("q", [240, 0], ["u"], ["y"]),
    ],
    wires: wires("a.y>p.u", "b.y>q.u", "p.y>join.a", "q.y>join.b"),
  };
  assert.ok(arrangeScore(drawing).crossings > 0);
  const { after } = arranged(drawing);
  assert.equal(arrangeScore(after).crossings, 0);
});

test("a drawing that already stands well is left alone", () => {
  const drawing: ArrangeDrawing = {
    blocks: [block("a", [0, 0], [], ["y"]), block("b", [200, 0], ["u"], ["y"]), block("c", [400, 0], ["in"], [])],
    wires: wires("a.y>b.u", "b.y>c.in"),
  };
  assert.equal(arrangeFlow(drawing), null);
});

test("graphs that share no wire keep their places, and a block no wire touches stays by its block", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      block("a", [0, 0], [], ["y"]),
      block("b", [200, 120], ["u"], []),
      block("c", [0, 400], [], ["y"]),
      block("d", [200, 520], ["u"], []),
      { id: "note", x: 0, y: 490, width: 100, height: 40, ports: [] },
    ],
    wires: wires("a.y>b.u", "c.y>d.u"),
  };
  const { after } = arranged(drawing);
  assert.ok(at(after, "a").y < at(after, "c").y, "the upper graph stays above");
  assert.equal(middle(after, "a"), middle(after, "b"));
  const note = after.blocks.find((n) => n.id === "note")!;
  const [dx, dy] = [note.x - at(after, "c").x, note.y - at(after, "c").y];
  assert.deepEqual([dx, dy], [0, 90], "where it stood beside its block");
});

test("a note keeps its side of the flow, at the room of the blocks among themselves", () => {
  // drawn in no order, each note ten pixels from its block
  const drawing: ArrangeDrawing = {
    blocks: [
      block("a", [0, 0], [], ["y"]),
      block("b", [200, 300], ["u"], ["y"]),
      block("c", [400, 120], ["in"], []),
      note("up", [0, -50]),
      note("left", [-110, 0]),
      note("right", [474, 140]),
      note("down", [400, 207]),
    ],
    wires: wires("a.y>b.u", "b.y>c.in"),
  };
  const { after } = arranged(drawing);
  const [a, c] = [at(after, "a"), at(after, "c")];
  const [up, down, left, right] = (["up", "down", "left", "right"] as const).map((id) => at(after, id));
  assert.equal(up.y + up.height, a.y - 32, "above: a row gap over the first block");
  assert.equal(down.y, c.y + c.height + 32, "below: a row gap under the last block");
  assert.equal(left.x + left.width, a.x - 64, "left: a column gap from the first block");
  assert.equal(right.x, c.x + c.width + 64, "right: a column gap from the last block");
});

test("a wide note over the first block of a loop stays over the flow", () => {
  // the Arduino Blink example: a loop with its way back, and a note as wide as two blocks
  const drawing: ArrangeDrawing = {
    blocks: [
      note("note", [0, -240], 226, 222),
      block("speed", [0, 0], [], ["y"]),
      block("turns", [128, 8], ["u", "reset"], ["y"]),
      block("full", [140, 110], ["u"], ["y"]),
      block("half", [280, 8], ["u"], ["y"]),
      block("led", [430, 8], ["u"], []),
      block("light", [430, 110], ["in"], []),
      block("rate", [140, 200], ["in"], []),
    ],
    wires: wires(
      "speed.y>turns.u",
      "speed.y>rate.in",
      "turns.y>full.u",
      "full.y>turns.reset",
      "turns.y>half.u",
      "half.y>led.u",
      "half.y>light.in",
    ),
  };
  const { after } = arranged(drawing);
  const n = at(after, "note");
  const top = Math.min(...after.blocks.filter((b) => b.id !== "note").map((b) => b.y));
  assert.equal(n.y + n.height, top - 32, "a row gap over the topmost block");
  assert.equal(n.x, at(after, "speed").x, "still over the block it stood over");
});

test("a note that lay on a block, or on a wire, goes to the nearest free place", () => {
  const onBlock: ArrangeDrawing = {
    blocks: [block("a", [0, 0], [], ["y"]), block("b", [200, 300], ["u"], []), note("note", [20, 10])],
    wires: wires("a.y>b.u"),
  };
  const laid = arranged(onBlock).after;
  const n = at(laid, "note");
  assert.ok(
    laid.blocks.every((b) => b.id === "note" || !on(n, b)),
    "on no block",
  );
  assert.ok(Math.hypot(n.x - 20, n.y - 10) <= 200, "as near to where it lay as it can be");

  // in the way of the wire that leaves the first block
  const onWire: ArrangeDrawing = {
    blocks: [block("a", [0, 0], [], ["y"]), block("b", [200, 300], ["u"], []), note("note", [70, 20])],
    wires: wires("a.y>b.u"),
  };
  const { after } = arranged(onWire);
  const [w, line] = [at(after, "note"), middle(after, "a")];
  assert.ok(w.y + w.height <= line - 32 || w.y >= line + 32, "a row gap from the wire");
  assert.ok(arrangeScore(after).bends < arrangeScore(onWire).bends, "and the wire runs as it would without it");
});

test("notes one over another keep their order, and one drawn far off comes beside the flow", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      note("title", [0, -400]),
      note("line", [0, -90]),
      block("a", [0, 0], [], ["y"]),
      block("b", [200, 300], ["u"], []),
      note("foot", [0, 700]),
    ],
    wires: wires("a.y>b.u"),
  };
  const { after } = arranged(drawing);
  const [a, title, line, foot] = ["a", "title", "line", "foot"].map((id) => at(after, id));
  assert.equal(line.y + line.height, a.y - 32, "a row gap over the flow");
  assert.equal(title.y + title.height, line.y - 32, "the title over the line under it");
  assert.equal(foot.y, a.y + a.height + 32);
});

test("notes over graphs that share no wire stay each over its own", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      note("first", [0, -80]),
      block("a", [0, 0], [], ["y"]),
      block("b", [200, 40], ["u"], []),
      note("second", [0, 200]),
      block("c", [0, 280], [], ["y"]),
      block("d", [200, 320], ["u"], []),
    ],
    wires: wires("a.y>b.u", "c.y>d.u"),
  };
  const { after } = arranged(drawing);
  const [a, c, first, second] = ["a", "c", "first", "second"].map((id) => at(after, id));
  assert.equal(first.y + first.height, a.y - 32);
  assert.equal(second.y + second.height, c.y - 32);
  assert.ok(second.y >= a.y + a.height + 32, "with room between the two graphs");
});

test("a note inside the flow with no room on its side goes round to the other side of its block", () => {
  // the loop arranged, its way back then dragged far down with a note just over it, and a block of the path too
  const tidy = apply(loop, arrangeFlow(loop)!);
  const drawing: ArrangeDrawing = {
    ...tidy,
    blocks: [
      ...tidy.blocks.map((q) => (q.id === "sensor" ? { ...q, y: 500 } : q.id === "motor" ? { ...q, y: q.y + 80 } : q)),
      note("why", [at(tidy, "sensor").x, 420]),
    ],
  };
  const { after } = arranged(drawing);
  const [n, sensor] = [at(after, "why"), at(after, "sensor")];
  assert.equal(n.y, sensor.y + sensor.height + 32, "under the block it stood over, with no room left above it");
});

test("a note in a frame keeps its side of the frame's blocks, and the frame grows for it", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      block("set", [0, 0], [], ["y"]),
      block("p", [500, 200], ["u"], ["y"]),
      block("q", [300, 60], ["u"], ["y"]),
      note("why", [300, 147]),
      block("scope", [40, 300], ["in"], []),
    ],
    wires: wires("set.y>q.u", "q.y>p.u", "p.y>scope.in"),
    frames: [{ id: "f", nodes: ["p", "q", "why"], x: 280, y: 0, width: 320, height: 300, minWidth: 272 }],
  };
  const { answer, after } = arranged(drawing);
  const frame = answer.frames.get("f")!;
  const [n, q] = [at(after, "why"), at(after, "q")];
  assert.equal(n.y, q.y + q.height + 32, "a row gap under the block it stood under");
  assert.ok(
    n.x >= frame.x + 24 && n.x + n.width <= frame.x + frame.width - 24 && n.y + n.height <= frame.y + frame.height - 24,
    "inside the frame",
  );
});

test("a frame is arranged inside first, holds its blocks under its head and keeps room for its name", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      block("set", [0, 0], [], ["y"]),
      block("p", [500, 200], ["u"], ["y"]),
      block("q", [300, 60], ["u"], ["y"]),
      block("scope", [40, 300], ["in"], []),
    ],
    wires: wires("set.y>q.u", "q.y>p.u", "p.y>scope.in"),
    frames: [{ id: "f", nodes: ["p", "q"], x: 280, y: 0, width: 320, height: 300, minWidth: 272 }],
  };
  const { answer, after } = arranged(drawing);
  const frame = answer.frames.get("f")!;
  assert.ok(frame.width >= 272);
  for (const id of ["p", "q"]) {
    const b = at(after, id);
    assert.ok(b.x >= frame.x + 24 && b.x + b.width <= frame.x + frame.width - 24, `${id} inside`);
    assert.ok(b.y >= frame.y + 34 && b.y + b.height <= frame.y + frame.height - 24, `${id} under the head`);
  }
});

test("a subsystem's In stands in the first column and its Out in the last", () => {
  const drawing: ArrangeDrawing = {
    blocks: [
      block("out", [0, 0], ["in"], [], { pin: "last" }),
      block("gain", [200, 100], ["u"], ["y"]),
      block("in", [400, 0], [], ["y"], { pin: "first" }),
      block("watch", [100, 250], ["in"], []),
    ],
    wires: wires("in.y>gain.u", "gain.y>out.in", "in.y>watch.in"),
  };
  const { after } = arranged(drawing);
  const xs = after.blocks.map((b) => b.x);
  assert.equal(at(after, "in").x, Math.min(...xs));
  assert.equal(at(after, "out").x, Math.max(...xs));
});

/** Chains with branches and ways back, the same every time: a sum every fifth block. */
function large(count: number): ArrangeDrawing {
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const blocks: ArrangeBlock[] = [];
  const list: string[] = [];
  for (let i = 0; i < count; i++) {
    const place: [number, number] = [random(3000), random(2000)];
    blocks.push(i % 5 ? block(`b${i}`, place, ["u"], ["y"]) : sum(`b${i}`, place, ["a", "b"]));
    if (!i) continue;
    list.push(`b${Math.max(0, i - 1 - random(3))}.y>b${i}.${i % 5 ? "u" : "a"}`);
    if (i % 5 === 0) list.push(`b${Math.min(count - 1, i + random(10))}.y>b${i}.b`);
  }
  return { blocks, wires: wires(...list) };
}

test("in a flow of some 80 blocks the Sums' ports are still moved", () => {
  const { answer } = arranged(large(80));
  assert.ok([...answer.blocks.values()].some((b) => b.sides?.top || b.sides?.bottom));
});

test("a flow of hundreds of blocks is arranged, nothing on anything, and stays so", () => {
  const drawing = large(300);
  const { after } = arranged(drawing);
  assert.ok(arrangeScore(after).crossings < arrangeScore(drawing).crossings / 4);
});

test("arrangeOff answers as arrangeFlow does, in the page where no worker starts", async () => {
  const expected = arrangeFlow(loop);
  const refused = () => {
    throw new Error("no worker here");
  };
  assert.deepEqual(await arrangeOff(loop, {}, { worker: refused }), expected);
  // a page without arrange-worker.js beside it: the worker fails after it was made
  const absent = () => {
    const worker = { onerror: null as ((e: unknown) => void) | null, onmessage: null, terminate() {} };
    return Object.assign(worker, {
      postMessage: () => queueMicrotask(() => worker.onerror?.({})),
    }) as unknown as Worker;
  };
  assert.deepEqual(await arrangeOff(loop, {}, { worker: absent }), expected);
});

test("arrange-worker.js, as an app's build makes it, arranges off the page", { skip: NO_CHROMIUM }, async () => {
  const chrome = await openChromium("arrange-off", { args: ["--allow-file-access-from-files"] });
  try {
    await arrangeWorker({ esbuild, outfile: join(chrome.dir, "arrange-worker.js") });
    await chrome.navigate(await chrome.bundle("test/canvas/arrangeOff.page.ts"));
    const drawing = large(300);
    const expected = arrangeFlow(drawing)!;
    assert.deepEqual(await chrome.ev(`window.arrange(${JSON.stringify(drawing)})`), {
      blocks: [...expected.blocks],
      frames: [],
      byWorker: 1,
    });
  } finally {
    await chrome.close();
  }
});
