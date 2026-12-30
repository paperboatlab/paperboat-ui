// The numbers of Arrange (src/canvas/arrangeFlow.ts, arrangeRoom.ts).
//   node scripts/arrange-report.ts            the time it takes on made flows and on made networks of 300 and 1,000
//   node scripts/arrange-report.ts <folder>   every drawing in it (an ArrangeDrawing as JSON): what is wrong with all of
//                                             them as they are and arranged, the slowest, and whether a second
//                                             Arrange finds anything left to do
import fs from "node:fs";
import path from "node:path";
import {
  type ArrangeBlock,
  type ArrangeDrawing,
  arrangeApplied,
  arrangeFlow,
  arrangeScore,
  type ArrangeScore,
  type ArrangeWire,
} from "../src/canvas/arrangeFlow.ts";
import { arrangeRoom, type RoomBlock, type RoomWire } from "../src/canvas/arrangeRoom.ts";

/** Chains with branches and ways back, the same every time: a sum of two inputs every fifth block. */
function made(count: number): ArrangeDrawing {
  let seed = 7;
  const random = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const port = (id: string, dir: "in" | "out", y: number) =>
    ({ id, dir, side: dir === "in" ? "left" : "right", x: dir === "in" ? 1 : 63, y }) as const;
  const blocks: ArrangeBlock[] = [];
  const wires: ArrangeWire[] = [];
  const wire = (from: number, to: number, targetHandle: string) =>
    wires.push({ source: `b${from}`, sourceHandle: "y", target: `b${to}`, targetHandle });
  for (let i = 0; i < count; i++) {
    const sum = i % 5 === 0;
    const inputs = sum ? [port("a", "in", 20), port("b", "in", 36)] : [port("u", "in", 28)];
    blocks.push({
      id: `b${i}`,
      x: random(3000),
      y: random(2000),
      width: 64,
      height: 77,
      ports: [...inputs, port("y", "out", 28)],
      plate: { width: 64, height: 56, least: 56 },
      turns: true,
      ...(sum && { sum: true, movable: ["a", "b"] }),
    });
    if (!i) continue;
    wire(Math.max(0, i - 1 - random(3)), i, sum ? "a" : "u");
    if (sum) wire(Math.min(count - 1, i + random(10)), i, "b");
  }
  return { blocks, wires };
}

/** Rows of parts too near for their names, each wired along with a saved line. */
function network(count: number) {
  const columns = Math.ceil(Math.sqrt(count));
  const ports = [
    { id: "p", side: "left", x: 34, y: 28 },
    { id: "n", side: "right", x: 96, y: 28 },
  ] as const;
  const card = { x: 33, width: 64, height: 56 };
  const blocks: RoomBlock[] = Array.from({ length: count }, (_, i) => {
    const [x, y] = [(i % columns) * 100, Math.floor(i / columns) * 100];
    return { id: `p${i}`, x, y, width: 130, height: 76, card, ports };
  });
  const wires: RoomWire[] = blocks.flatMap((b, i) => {
    if (i % columns === 0) return [];
    const a = blocks[i - 1];
    const points: [number, number][] = [
      [a.x + 96, a.y + 28],
      [b.x + 34, b.y + 28],
    ];
    return [{ id: b.id, source: a.id, sourceHandle: "n", target: b.id, targetHandle: "p", points }];
  });
  return { blocks, wires };
}

const folder = process.argv[2];
if (!folder) {
  console.log("blocks  wires  sums  milliseconds  crossings before -> after");
  arrangeFlow(made(50)); // warm
  // 95 is about the most with a sum in every fifth block where each sum's ports are still tried on their own
  for (const count of [95, 100, 300, 1000]) {
    const drawing = made(count);
    const start = performance.now();
    const answer = arrangeFlow(drawing)!;
    const took = performance.now() - start;
    const [was, is] = [arrangeScore(drawing), arrangeScore(arrangeApplied(drawing, answer))];
    const sums = drawing.blocks.filter((b) => b.sum).length;
    console.log(
      `${count}\t${drawing.wires.length}\t${sums}\t${Math.round(took)}\t\t${was.crossings} -> ${is.crossings}`,
    );
  }
  console.log("parts   wires        milliseconds  (a network given room)");
  for (const count of [300, 1000]) {
    const drawing = network(count);
    const start = performance.now();
    arrangeRoom(drawing);
    console.log(`${count}\t${drawing.wires.length}\t\t${Math.round(performance.now() - start)}`);
  }
} else {
  const keys = ["overlaps", "insideBlocks", "crossings", "bends"] as const;
  const total = { before: {} as Record<string, number>, after: {} as Record<string, number> };
  const add = (to: Record<string, number>, s: ArrangeScore) => {
    for (const k of keys) to[k] = (to[k] ?? 0) + s[k];
  };
  let slowest = 0;
  const [changed, again, worse]: string[][] = [[], [], []];
  const names = fs.readdirSync(folder).filter((f) => f.endsWith(".json"));
  for (const name of names.sort()) {
    const drawing: ArrangeDrawing = JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"));
    const start = performance.now();
    const answer = arrangeFlow(drawing);
    slowest = Math.max(slowest, performance.now() - start);
    const after = answer ? arrangeApplied(drawing, answer) : drawing;
    const [was, is] = [arrangeScore(drawing), arrangeScore(after)];
    add(total.before, was);
    add(total.after, is);
    if (answer) changed.push(name);
    if (answer && arrangeFlow(after)) again.push(name);
    const first = keys.find((k) => is[k] !== was[k]);
    if (first && is[first] > was[first]) worse.push(name);
  }
  console.log(`${names.length} drawings, ${changed.length} changed, slowest ${Math.round(slowest)} ms`);
  console.log("as they are", total.before);
  console.log("arranged   ", total.after);
  console.log("worse arranged:", worse.length, worse.join(" "));
  console.log("a second press changes:", again.length, again.join(" "));
}
