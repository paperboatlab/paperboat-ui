// Arrange for a network without a direction (src/canvas/arrangeRoom.ts), on small made-up diagrams: cards of 64 by 56
// with a port on each side, some with a name beside or under them, wires with saved lines. What it answers is applied
// as an app applies it.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrangeRoom,
  type Room,
  type RoomBlock,
  type RoomDrawing,
  type RoomWire,
} from "../../src/canvas/arrangeRoom.ts";
import type { Point } from "../../src/canvas/wireRouting.ts";

/** A part with its card's top left at `at`; `name`: how far its name reaches beside the card, on each side. */
function part(id: string, at: [number, number], name = 0): RoomBlock {
  return {
    id,
    x: at[0] - name,
    y: at[1],
    width: 64 + 2 * name,
    height: 56 + 20,
    card: { x: name, width: 64, height: 56 },
    ports: [
      { id: "p", side: "left", x: name + 1, y: 28 },
      { id: "n", side: "right", x: name + 63, y: 28 },
      { id: "t", side: "top", x: name + 32, y: 1 },
      { id: "b", side: "bottom", x: name + 32, y: 55 },
    ],
  };
}

const portAt = (blocks: readonly RoomBlock[], end: string): Point => {
  const [id, port] = end.split(".");
  const b = blocks.find((b) => b.id === id)!;
  const p = b.ports.find((p) => p.id === port)!;
  return [b.x + p.x, b.y + p.y];
};

/** A wire between two ports, its saved line running through `corners`. */
function wire(blocks: readonly RoomBlock[], from: string, to: string, ...corners: Point[]): RoomWire {
  const [[source, sourceHandle], [target, targetHandle]] = [from.split("."), to.split(".")];
  const points = [portAt(blocks, from), ...corners, portAt(blocks, to)];
  return { id: `${from}>${to}`, source, sourceHandle, target, targetHandle, points };
}

/** The drawing as an app has it after writing the answer. */
const apply = (drawing: RoomDrawing, room: Room): RoomDrawing => ({
  blocks: drawing.blocks.map((b) => ({ ...b, ...room.blocks.get(b.id) })),
  wires: drawing.wires.map((w) => ({ ...w, ...(room.wires.has(w.id) && { points: room.wires.get(w.id) }) })),
  marks: drawing.marks?.map((m) => ({ ...m, points: room.marks.get(m.id)! })),
});

const on = (a: RoomBlock, b: RoomBlock) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
const overlaps = (blocks: readonly RoomBlock[]) =>
  blocks.reduce((n, a, i) => n + blocks.slice(i + 1).filter((b) => on(a, b)).length, 0);

/** Room made and applied: nothing on anything, nothing changed sides, and a second press finds nothing to do. */
function arranged(drawing: RoomDrawing): { room: Room; after: RoomDrawing } {
  const room = arrangeRoom(drawing);
  assert.ok(room, "parts stand on one another");
  const after = apply(drawing, room);
  assert.equal(overlaps(after.blocks), 0, "no part on another");
  for (const [i, a] of drawing.blocks.entries())
    for (const [j, b] of drawing.blocks.entries())
      for (const key of ["x", "y"] as const)
        if (a[key] < b[key]) assert.ok(after.blocks[i][key] <= after.blocks[j][key], `${a.id} stays before ${b.id}`);
  assert.equal(arrangeRoom(after), null, "a second press changes nothing");
  return { room, after };
}

const line = (drawing: RoomDrawing, id: string) => drawing.wires.find((w) => w.id === id)!.points!;
const at = (drawing: RoomDrawing, id: string) => drawing.blocks.find((b) => b.id === id)!;
const square = (points: readonly Point[]) =>
  points.every((p, i) => !i || Math.abs(p[0] - points[i - 1][0]) < 1.5 || Math.abs(p[1] - points[i - 1][1]) < 1.5);

/** Three columns too near for their names, two rows, with straight wires both ways and one the long way round. */
function crowded(): RoomDrawing {
  const blocks = [
    part("source", [0, 0], 30),
    part("resistor", [100, 0], 30),
    part("coil", [200, 0], 30),
    part("ground", [0, 160], 30),
    part("meter", [200, 160], 30),
  ];
  return {
    blocks,
    wires: [
      wire(blocks, "source.n", "resistor.p"),
      wire(blocks, "resistor.n", "coil.p"),
      wire(blocks, "source.b", "ground.t"),
      wire(blocks, "coil.b", "meter.t"),
      wire(blocks, "ground.p", "coil.n", [-60, 188], [-60, -40], [300, -40], [300, 28]),
    ],
  };
}

test("a drawing where nothing stands on anything is left as it is", () => {
  const blocks = [part("a", [0, 0]), part("b", [100, 0]), part("c", [0, 100])];
  assert.equal(arrangeRoom({ blocks, wires: [wire(blocks, "a.n", "b.p"), wire(blocks, "a.b", "c.t")] }), null);
  assert.equal(arrangeRoom({ blocks: [], wires: [] }), null);
});

test("room is made, straight wires stay straight and a corner a person drew goes with the drawing", () => {
  const drawing = crowded();
  const { after } = arranged(drawing);
  for (const w of after.wires.slice(0, 4)) {
    const [a, b] = [portAt(after.blocks, `${w.source}.${w.sourceHandle}`), w.points!.at(-1)!];
    assert.ok(Math.abs(a[0] - b[0]) < 1.5 || Math.abs(a[1] - b[1]) < 1.5, `${w.id} is straight`);
    assert.deepEqual(w.points, [a, portAt(after.blocks, `${w.target}.${w.targetHandle}`)]);
  }
  const round = line(after, "ground.p>coil.n");
  assert.equal(round.length, 6, "its four corners are there");
  assert.ok(square(round));
  assert.ok(round[1][0] < at(after, "ground").x + 30, "still out to the left of the ground");
  assert.ok(round[2][1] < at(after, "source").y, "still over the top row");
  assert.ok(round[3][0] > at(after, "coil").x + 30 + 64, "still down on the right of the coil");
  // the part in the middle of the drawing has not moved
  assert.deepEqual([at(after, "resistor").x, at(after, "resistor").y], [at(drawing, "resistor").x, 0]);
});

test("a wire branching off another still branches off it", () => {
  const blocks = [part("a", [0, 0], 30), part("b", [100, 100], 30), part("c", [200, 100], 30)];
  const fork: Point = [80, 28];
  const { after } = arranged({
    blocks,
    wires: [wire(blocks, "a.n", "b.t", fork, [132, 28]), wire(blocks, "a.n", "c.t", fork, [80, 60], [232, 60])],
  });
  const [one, two] = after.wires.map((w) => w.points!);
  assert.ok(square(one) && square(two));
  assert.ok(two.length > 2, "their corners are there");
  assert.deepEqual(one.slice(0, 2), two.slice(0, 2), "they run together as far as the corner they part at");
});

test("a saved line that would go through a part keeps only its ends", () => {
  const blocks = [part("a", [0, 0], 30), part("b", [100, 0], 30), part("low", [100, 80])];
  // drawn through `low`: whatever the router makes of it, it isn't kept
  const through = wire(blocks, "a.b", "b.n", [32, 108], [220, 108], [220, 28]);
  const { room } = arranged({ blocks, wires: [through] });
  assert.equal(room.wires.get(through.id)!.length, 2);
});

test("what else is drawn goes with the parts it is drawn around", () => {
  const drawing = crowded();
  const frame: Point[] = [
    [-80, -60],
    [320, 260],
  ];
  const { room, after } = arranged({ ...drawing, marks: [{ id: "frame", points: frame }] });
  const [[left, top], [right, bottom]] = room.marks.get("frame")!;
  for (const b of after.blocks) {
    assert.ok(b.x >= left && b.x + b.width <= right && b.y >= top && b.y + b.height <= bottom, `${b.id} inside`);
  }
});

test("what is small in a drawing keeps its form: a label's box its size, an arrow's head its shape", () => {
  const drawing = crowded();
  // both lie over a line between two columns, where the stretching jumps
  const label: Point[] = [
    [66, 90],
    [98, 106],
  ];
  // a shaft across the columns, then its head and back to the tip
  const arrow: Point[] = [
    [20, 130],
    [186, 130],
    [178, 126],
    [178, 134],
    [186, 130],
  ];
  const marks = [
    { id: "label", points: label },
    { id: "arrow", points: arrow },
  ];
  const { room } = arranged({ ...drawing, marks });
  const [from, to] = room.marks.get("label")!;
  assert.deepEqual([to[0] - from[0], to[1] - from[1]], [32, 16]);
  const drawn = room.marks.get("arrow")!;
  assert.deepEqual(
    drawn.slice(1).map(([x, y]) => [x - drawn[1][0], y - drawn[1][1]]),
    [
      [0, 0],
      [-8, -4],
      [-8, 4],
      [0, 0],
    ],
  );
  assert.ok(drawn[1][0] - drawn[0][0] > 166, "the shaft reaches as far as what it runs across");
});

test("a drawn point that is no number stops nothing", () => {
  const points: Point[] = [
    [Number.NaN, 0],
    [10, 10],
  ];
  assert.ok(arrangeRoom({ ...crowded(), marks: [{ id: "broken", points }] }));
});

test("parts all on one point are spread out", () => {
  const blocks = ["a", "b", "c", "d", "e"].map((id) => part(id, [200, 120], 20));
  const { after } = arranged({ blocks, wires: [] });
  assert.equal(new Set(after.blocks.map((b) => `${b.x} ${b.y}`)).size, 5);
});

test("a diagram of hundreds of parts has room made for them all", () => {
  const blocks = Array.from({ length: 300 }, (_, i) => part(`p${i}`, [(i % 18) * 100, Math.floor(i / 18) * 70], 30));
  const wires = blocks.flatMap((b, i) => (i % 18 ? [wire(blocks, `p${i - 1}.n`, `${b.id}.p`)] : []));
  const { after } = arranged({ blocks, wires });
  for (const w of after.wires) assert.equal(w.points![0][1], w.points!.at(-1)![1], `${w.id} level`);
});

/**
 * The B6 bridge of the Modelica Standard Library's rectifier, what is drawn between its wires included: an arrow on the
 * wire of phase 1 (iAC), one between two phases (uAC), a long one across the DC side (uDC), each with its label.
 */
function rectifier(): RoomDrawing {
  const on = (id: string, x: number, y: number) => part(id, [x - 32, y - 28]);
  const blocks = [
    ...[-40, 0, 40].flatMap((y, i) => [on(`V${i + 1}`, -160, y), on(`L${i + 1}`, -100, y)]),
    ...[-40, 0, 40].flatMap((x, i) => [on(`D${i + 1}`, x, -80), on(`D${i + 4}`, x, 80)]),
    on("C1", 80, -80),
    on("C2", 80, 80),
    on("ground", 100, 140),
    on("load", 120, 0),
    on("constant", 180, 0),
  ];
  const w = (from: string, to: string, ...corners: Point[]) => wire(blocks, from, to, ...corners);
  const wires = [
    w("V1.p", "V2.p"),
    w("V2.p", "V3.p"),
    w("V1.n", "L1.p"),
    w("V2.n", "L2.p"),
    w("V3.n", "L3.p"),
    w("D1.b", "D4.t"),
    w("D2.b", "D5.t"),
    w("D3.b", "D6.t"),
    w("D1.t", "D2.t"),
    w("D2.t", "D3.t"),
    w("D4.b", "D5.b"),
    w("D5.b", "D6.b"),
    w("C2.b", "D6.b"),
    w("D3.t", "C1.t"),
    w("C1.b", "C2.t"),
    w("C2.t", "ground.t", [80, 0], [100, 0]),
    w("C1.t", "load.t", [120, -100]),
    w("load.b", "C2.b", [120, 100]),
    w("constant.p", "load.n"),
    w("L1.n", "D1.b", [-40, -40]),
    w("L2.n", "D2.b", [0, 0]),
    w("L3.n", "D3.b", [40, 40]),
  ];
  const marks = [
    {
      id: "iAC arrow",
      points: [
        [-60, -44],
        [-52, -40],
        [-60, -36],
        [-60, -44],
      ] as Point[],
    },
    {
      id: "uAC arrow",
      points: [
        [-32, -36],
        [-32, -4],
        [-36, -12],
        [-28, -12],
        [-32, -4],
      ] as Point[],
    },
    {
      id: "uDC arrow",
      points: [
        [64, -60],
        [64, 60],
        [60, 52],
        [68, 52],
        [64, 60],
      ] as Point[],
    },
    {
      id: "iAC",
      text: true,
      points: [
        [-76, -32],
        [-44, -16],
      ] as Point[],
    },
    {
      id: "uAC",
      text: true,
      points: [
        [-28, -16],
        [4, 0],
      ] as Point[],
    },
    {
      id: "uDC",
      text: true,
      points: [
        [44, 32],
        [76, 48],
      ] as Point[],
    },
    {
      id: "title",
      text: true,
      points: [
        [-160, -180],
        [160, -140],
      ] as Point[],
    },
  ];
  return { blocks, wires, marks };
}

test("the rectifier's current arrow stays on its wire, and each label by its arrow", () => {
  const before = rectifier();
  const { room, after } = arranged(before);
  const was = (id: string) => before.marks!.find((m) => m.id === id)!.points;
  const is = (id: string) => room.marks.get(id)!;
  const beside = (label: readonly Point[], arrow: readonly Point[]) => [
    label[0][0] - arrow[0][0],
    label[0][1] - arrow[0][1],
  ];
  assert.equal(is("iAC arrow")[1][1], portAt(after.blocks, "L1.n")[1], "the tip is at the height of the wire");
  for (const label of ["iAC", "uAC"])
    assert.deepEqual(beside(is(label), is(`${label} arrow`)), beside(was(label), was(`${label} arrow`)), label);
  // beside the long arrow, which is stretched: the label stays as far along it, and as far off it
  const along = (label: readonly Point[], arrow: readonly Point[]) =>
    ((label[0][1] + label[1][1]) / 2 - arrow[0][1]) / (arrow[1][1] - arrow[0][1]);
  assert.ok(Math.abs(along(is("uDC"), is("uDC arrow")) - along(was("uDC"), was("uDC arrow"))) < 0.02);
  assert.equal(beside(is("uDC"), is("uDC arrow"))[0], beside(was("uDC"), was("uDC arrow"))[0]);
  for (const id of ["iAC", "uAC", "uDC"])
    assert.deepEqual(beside([is(id)[1]], [is(id)[0]]), beside([was(id)[1]], [was(id)[0]]), `${id} keeps its size`);
});

test("a title stands by no shape, and a text inside a frame by none outside it", () => {
  // a shape left of the line between two columns, where the stretching jumps
  const shape: Point[] = [
    [70, 90],
    [78, 104],
  ];
  const where = (points: Point[], others: Point[][], text: boolean) =>
    arranged({
      ...crowded(),
      marks: [{ id: "text", text, points }, ...[shape, ...others].map((p, i) => ({ id: `${i}`, points: p }))],
    }).room.marks.get("text")!;
  const word: Point[] = [
    [88, 90],
    [120, 106],
  ];
  const title: Point[] = [
    [-30, 108],
    [190, 124],
  ];
  const frame: Point[] = [
    [84, -20],
    [240, 200],
  ];
  assert.notDeepEqual(where(word, [], true), where(word, [], false), "a label goes with the shape it stands by");
  assert.deepEqual(where(title, [], true), where(title, [], false));
  assert.deepEqual(where(word, [frame], true), where(word, [frame], false));
});
