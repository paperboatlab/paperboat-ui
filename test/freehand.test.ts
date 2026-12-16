// The annotate editor's two modes (editor.ts): a screenshot's parts, as before, and a picture's freehand, where every tool
// is there and each mark is placed by hand; the pen in both; marks kept on the same spot of a picture turned and cropped.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowSvg, marksSvg, penSvg, penWidth } from "../src/annotate/marksModel.ts";
import {
  PEN_SIZE,
  TOOLS,
  canMove,
  commit,
  emptyNote,
  history,
  hitMark,
  hoversParts,
  markScaleFor,
  markWhere,
  moveMark,
  place,
  placeMark,
  setCrop,
  toolForKey,
  toolHint,
  undo,
  type Gesture,
  type Pen,
  type Tool,
} from "../src/annotate/editor.ts";
import { simplify, strokePoints } from "../src/annotate/pen.ts";
import type { Point, Suggestion } from "../src/annotate/anchor.ts";
import { placeMarks } from "../src/annotate/resolve.ts";
import { parseScene, sceneFromText, sceneToml, type Mark } from "../src/annotate/scene.ts";
import { shotScene, shotSceneToml } from "../src/annotate/screenshotModel.ts";
import { turnBox, turnMark, turnPoint } from "../src/annotate/turn.ts";

const PEN: Pen = { color: "#4e62d9", size: PEN_SIZE };
const parts: Suggestion[] = [{ anchor: { label: "Files" }, rect: [0, 56, 250, 830], tag: "section" }];
const g = (o: Partial<Gesture> = {}): Gesture => ({
  parts: [],
  arrowFrom: null,
  pen: PEN,
  px: 1,
  size: [1000, 800],
  ...o,
});
const line = (a: Point, b: Point, n = 40): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
const click = (p: Point): Point[] => [p];

test("the tool strip has the pen on a free letter, and every tool a hint for each mode", () => {
  assert.deepEqual(
    TOOLS.map((t) => t.key),
    ["V", "F", "N", "L", "A", "B", "T", "R", "C", "P"],
  );
  assert.equal(toolForKey("p"), "pen");
  assert.equal(new Set(TOOLS.map((t) => t.key)).size, TOOLS.length);
});

test("no hint or empty text of a picture speaks of parts; a screenshot's still do", () => {
  for (const t of TOOLS) assert.doesNotMatch(toolHint("freehand", t.id), /part|screenshot/i, t.id);
  assert.doesNotMatch(emptyNote("freehand"), /part|screenshot/i);
  assert.match(emptyNote("parts"), /part of the screenshot/);
  assert.match(toolHint("parts", "box"), /Click a part/);
});

test("a picture looks up no part for any tool; a screenshot does for the tools that mark a part, not the pen", () => {
  for (const t of TOOLS) assert.equal(hoversParts("freehand", t.id), false, t.id);
  assert.deepEqual(
    TOOLS.filter((t) => hoversParts("parts", t.id)).map((t) => t.id),
    ["focus", "number", "letter", "arrow", "box", "text", "redact", "crop"],
  );
});

test("freehand: a click puts a number, a letter or a text where the pointer is, on pixels", () => {
  let r = place("freehand", [], "number", click([120, 80]), g());
  r = place("freehand", r.marks, "number", click([300, 90]), g());
  r = place("freehand", r.marks, "letter", click([400, 100]), g());
  r = place("freehand", r.marks, "text", click([500, 200]), g());
  assert.deepEqual(r.marks, [
    { kind: "number", n: 1, at: [120, 80] },
    { kind: "number", n: 2, at: [300, 90] },
    { kind: "letter", n: "A", at: [400, 100] },
    { kind: "text", at: [500, 200], text: "Callout" },
  ]);
  assert.equal(r.select, 3);
});

test("freehand: a drag draws a box, a redact and a focus area; more drags add to the focus; a click says so", () => {
  let r = place("freehand", [], "box", line([100, 100], [300, 220]), g());
  assert.deepEqual(r.marks, [{ kind: "box", rect: [100, 100, 200, 120] }]);
  r = place("freehand", r.marks, "redact", line([300, 300], [200, 250]), g());
  assert.deepEqual(r.marks[1], { kind: "redact", rect: [200, 250, 100, 50] });
  r = place("freehand", r.marks, "focus", line([10, 10], [60, 60]), g());
  r = place("freehand", r.marks, "focus", line([400, 400], [450, 470]), g());
  assert.deepEqual(r.marks[2], {
    kind: "focus",
    regions: [
      [10, 10, 50, 50],
      [400, 400, 50, 70],
    ],
  });
  const none = place("freehand", r.marks, "box", click([5, 5]), g());
  assert.equal(none.marks.length, 3);
  assert.match(none.note ?? "", /Drag/);
  assert.doesNotMatch(none.note ?? "", /part/);
});

test("freehand: a drag draws the crop, inside the picture; a second drag replaces it", () => {
  let r = place("freehand", [], "crop", line([-50, 100], [300, 900]), g());
  assert.deepEqual(r.marks, [{ kind: "crop", rect: [0, 100, 300, 700] }]);
  r = place("freehand", [...r.marks, { kind: "box", rect: [1, 2, 3, 4] }], "crop", line([10, 10], [110, 60]), g());
  assert.deepEqual(r.marks, [
    { kind: "crop", rect: [10, 10, 100, 50] },
    { kind: "box", rect: [1, 2, 3, 4] },
  ]);
  assert.equal(r.select, 0);
  assert.deepEqual(setCrop(r.marks, null, [1000, 800]), [{ kind: "box", rect: [1, 2, 3, 4] }]);
  assert.deepEqual(
    setCrop(r.marks, [0, 0, 1000, 800], [1000, 800]),
    [{ kind: "box", rect: [1, 2, 3, 4] }],
    "the whole picture is no crop",
  );
});

test("freehand: an arrow follows the drag, smoothed; a straight drag is a straight arrow", () => {
  const wobble = line([100, 100], [500, 300], 60).map((p, i) => [p[0], p[1] + (i % 2 ? 1.5 : -1.5)] as Point);
  const straight = place("freehand", [], "arrow", wobble, g());
  assert.equal(straight.marks[0].points?.length, 2, "a straight drag, two points");
  assert.equal(straight.marks[0].smooth, true, "drawn by hand: the pen's curve through the points");
  const bend = [...line([100, 100], [300, 100], 30), ...line([300, 100], [300, 400], 30)];
  const turn = place("freehand", [], "arrow", bend, g());
  assert.equal(turn.marks[0].points?.length, 3, "a corner is kept");
  assert.deepEqual(turn.marks[0].points?.[1], [300, 100]);
  assert.match(place("freehand", [], "arrow", click([5, 5]), g()).note ?? "", /Drag to draw an arrow/);
});

test("a screenshot's parts mode places marks as before, through the same call", () => {
  const same = (tool: Tool, a: Point, b: Point) => {
    const old = placeMark([], tool, a, b, parts);
    const now = place("parts", [], tool, [a, b], g({ parts }));
    assert.deepEqual(now, old, tool);
  };
  same("number", [245, 60], [245, 60]);
  same("letter", [1000, 800], [1000, 800]);
  same("text", [10, 100], [10, 100]);
  same("box", [10, 100], [10, 100]);
  same("box", [700, 300], [900, 400]);
  same("focus", [20, 500], [20, 500]);
  same("crop", [700, 300], [900, 400]);
  const first = place("parts", [], "arrow", [[1000, 800]], g({ parts }));
  assert.deepEqual(first.arrowFrom, [1000, 800], "an arrow still takes two clicks");
  assert.equal(canMove("parts"), false);
  assert.equal(canMove("parts", "box"), false, "a screenshot's marks stay on their parts");
  assert.equal(canMove("parts", "pen"), true, "but a pen stroke is dragged");
  assert.equal(canMove("freehand"), true);
});

test("the pen: one stroke is one mark, smoothed to a few points, with its colour and its size when not the medium", () => {
  const long = Array.from({ length: 600 }, (_, i): Point => [i, 100 + 20 * Math.sin(i / 40) + (i % 2 ? 0.3 : -0.3)]);
  const r = place("freehand", [], "pen", long, g());
  assert.equal(r.marks.length, 1);
  assert.equal(r.marks[0].kind, "pen");
  assert.ok((r.marks[0].points?.length ?? 99) < 40, `a long stroke stays small: ${r.marks[0].points?.length} points`);
  assert.equal(r.select, -1, "a new stroke is not selected: the pen's colour and size are for the next one");
  assert.equal(r.marks[0].color, PEN.color, "the colour as picked is written");
  assert.ok(!("size" in r.marks[0]), "the medium is the default");
  const red = place("parts", r.marks, "pen", long.slice(0, 50), g({ pen: { color: "#d92d20", size: "large" } }));
  assert.equal(red.marks[1].color, "#d92d20");
  assert.equal(red.marks[1].size, "large");
  const dot = place("freehand", [], "pen", click([40, 40]), g());
  assert.deepEqual(dot.marks[0].points, [[40, 40]]);
  assert.equal(markWhere(r.marks[0]), "#4e62d9, medium");
  assert.equal(markWhere(red.marks[1]), "#d92d20, large");
});

test("the pen's points: a straight line is two, a corner stays, the ends are kept", () => {
  assert.deepEqual(simplify(line([0, 0], [100, 0]), 1), [
    [0, 0],
    [100, 0],
  ]);
  assert.equal(simplify([...line([0, 0], [50, 0]), ...line([50, 0], [50, 50])], 1).length, 3);
  assert.deepEqual(
    strokePoints(
      [
        [1.04, 2.06],
        [1.1, 2.1],
      ],
      1,
    ),
    [[1, 2.1]],
  );
  assert.deepEqual(strokePoints([[3.26, 4]], 1), [[3.3, 4]]);
});

test("the pen's curve: a dot, a line, curves through the midpoints; a hand-drawn arrow takes the same curve", () => {
  const d = (svg: string) => /d="([^"]*)"/.exec(svg)?.[1];
  assert.equal(d(penSvg([[5, 5]])), "M5 5L5 5");
  assert.equal(
    d(
      penSvg([
        [0, 0],
        [10, 0],
      ]),
    ),
    "M0 0L10 0",
  );
  assert.equal(
    d(
      penSvg(
        [
          [0, 0],
          [10, 10],
          [20, 0],
        ],
        { size: "large", scale: 1 },
      ),
    ),
    "M0 0Q10 10 15 5L20 0",
  );
  assert.match(penSvg([[0, 0]], { size: "large", scale: 1 }), /class="mark-pen"[^>]* stroke-width="8"/);
  assert.equal(penWidth("small", 2), 4);
  const svg = marksSvg(
    [100, 100],
    [
      {
        kind: "pen",
        points: [
          [1, 1],
          [50, 50],
        ],
        color: "#d92d20",
        size: "small",
      },
    ],
  );
  assert.match(
    svg,
    /<path class="mark-pen" data-tone="mid" style="stroke:#d92d20" d="M1 1L50 50" stroke-width="2.5"\/>/,
  );
  assert.match(svg, /<path class="mark-pen-edge" d="M1 1L50 50" stroke-width="6"\/>/, "2.5 and 1.75 each side");
  assert.doesNotMatch(marksSvg([100, 100], [{ kind: "pen", points: [[1, 1]] }], { edge: false }), /mark-pen-edge/);
  // the arrow's smooth line is the curve, stopping at its head's base, the head along the last part of the path
  const pts: [number, number][] = [
    [0, 0],
    [50, 40],
    [100, 40],
  ];
  const hand = arrowSvg(pts, { smooth: true, scale: 1 });
  assert.match(hand, /d="M0 0Q50 40 70\.75 40L91\.5 40"/);
  assert.match(hand, /<polygon class="mark-head" points="[^"]*"/);
  assert.match(arrowSvg(pts, { scale: 1 }), /d="M 0,0 L 42,32 Q/, "a step wire keeps its own rounded bends");
});

test("undo takes a whole stroke away", () => {
  let h = history<Mark[]>([]);
  h = commit(h, place("freehand", h.now, "pen", line([0, 0], [100, 100]), g()).marks);
  h = commit(h, place("freehand", h.now, "pen", line([0, 50], [100, 50]), g()).marks);
  assert.equal(h.now.length, 2);
  h = undo(h);
  assert.equal(h.now.length, 1);
  assert.equal(undo(undo(h)).now.length, 0);
});

test("a pen mark goes through the scene file and back, and old scenes read and write the same", () => {
  const marks: Mark[] = [
    {
      kind: "pen",
      points: [
        [1, 2],
        [30.5, 40],
        [60, 5],
      ],
      color: "#2a9d8f",
      size: "large",
    },
    { kind: "pen", points: [[7, 7]] },
    { kind: "number", n: 1, at: [5, 5] },
  ];
  const scene = shotScene({ app: "malachite", name: "p", size: [200, 100], themes: ["light"], marks });
  const text = shotSceneToml(scene);
  assert.match(text, /kind = "pen"\npoints = \[\[1, 2\], \[30.5, 40\], \[60, 5\]\]\ncolor = "#2a9d8f"\nsize = "large"/);
  assert.deepEqual(JSON.parse(JSON.stringify(sceneFromText(text, "p.scene.toml").marks)), marks);
  assert.equal(sceneToml(sceneFromText(text)), sceneToml(scene), "written the same again");
  const drawn = placeMarks(scene, new Map());
  assert.deepEqual(drawn[0].drawn, {
    kind: "pen",
    points: [
      [1, 2],
      [30.5, 40],
      [60, 5],
    ],
    color: "#2a9d8f",
    size: "large",
  });
  assert.deepEqual(drawn[1].drawn, { kind: "pen", points: [[7, 7]] });
  // a scene without a pen writes no pen keys
  const old = parseScene({ name: "a", raw: "a-{theme}.webp", marks: [{ kind: "box", rect: [1, 2, 3, 4] }] });
  assert.doesNotMatch(sceneToml(old), /color|size/);
  for (const bad of [
    { kind: "pen" },
    { kind: "pen", points: [] },
    { kind: "pen", points: [[1, 2]], color: "pink" },
    { kind: "pen", points: [[1, 2]], color: "red" },
    { kind: "pen", points: [[1, 2]], color: "#12345" },
    { kind: "pen", points: [[1, 2]], color: "#12345g" },
    { kind: "pen", points: [[1, 2]], color: "4e62d9" },
    { kind: "pen", points: [[1, 2]], size: "huge" },
  ])
    assert.throws(() => parseScene({ name: "a", raw: "a-{theme}.webp", marks: [bad] }), /mark 1 \(pen\)/);
});

test("select moves a mark of any kind, text callouts included, and finds it under the pointer", () => {
  const marks: Mark[] = [
    { kind: "box", rect: [100, 100, 200, 100] },
    { kind: "number", n: 1, at: [500, 500] },
    {
      kind: "pen",
      points: [
        [600, 100],
        [700, 160],
      ],
    },
    { kind: "text", at: [300, 600], text: "Look here" },
    {
      kind: "arrow",
      points: [
        [10, 700],
        [200, 700],
      ],
    },
    { kind: "redact", rect: [800, 300, 50, 50] },
    { kind: "focus", regions: [[400, 300, 80, 80]] },
  ];
  const drawn = placeMarks(parseScene({ name: "a", raw: "a-{theme}.webp", marks }), new Map()).map((p) => p.drawn);
  const hit = (x: number, y: number, box?: (i: number) => [number, number, number, number] | null) =>
    hitMark(drawn, [x, y], 6, 1.25, box);
  assert.equal(hit(100, 150), 0, "a box by its outline");
  assert.equal(hit(200, 150), -1, "not by its inside");
  assert.equal(hit(505, 505), 1);
  assert.equal(hit(650, 130), 2, "a stroke");
  assert.equal(hit(100, 700), 4, "an arrow");
  assert.equal(hit(820, 320), 5, "a redaction by its inside");
  assert.equal(hit(440, 300), 6, "a focus by its outline");
  assert.equal(
    hit(330, 600, (i) => (i === 3 ? [290, 580, 200, 40] : null)),
    3,
    "a text where the browser laid it",
  );
  assert.equal(hit(900, 900), -1);
  const moved = marks.map((m) => moveMark(m, 10, -5));
  assert.deepEqual(moved[0].rect, [110, 95, 200, 100]);
  assert.deepEqual(moved[1].at, [510, 495]);
  assert.deepEqual(moved[2].points, [
    [610, 95],
    [710, 155],
  ]);
  assert.deepEqual(moved[3].at, [310, 595]);
  assert.deepEqual(moved[6].regions, [[410, 295, 80, 80]]);
  assert.deepEqual(marks[0].rect, [100, 100, 200, 100], "the old marks are as they were");
});

test("marks turn with the picture: four turns come back, a turn and its undo too", () => {
  const W = 400,
    H = 300;
  const marks: Mark[] = [
    { kind: "number", n: 1, at: [100, 50] },
    { kind: "box", rect: [10, 20, 60, 40] },
    {
      kind: "pen",
      points: [
        [5, 5],
        [60, 90],
      ],
    },
    {
      kind: "arrow",
      points: [
        [1, 2],
        [300, 200],
      ],
    },
    { kind: "focus", regions: [[100, 100, 20, 30]] },
    { kind: "text", at: [250, 120], text: "x" },
    { kind: "crop", rect: [40, 30, 200, 150] },
  ];
  let m = marks,
    w = W,
    h = H;
  for (let i = 0; i < 4; i++) {
    m = m.map((x) => turnMark(x, 90, w, h));
    [w, h] = [h, w];
  }
  assert.deepEqual(m, marks);
  const right = marks.map((x) => turnMark(x, 90, W, H));
  assert.deepEqual(
    right.map((x) => turnMark(x, -90, H, W)),
    marks,
  );
  assert.deepEqual(turnPoint([100, 50], 90, W, H), [250, 100]);
  assert.deepEqual(turnBox([10, 20, 60, 40], -90, W, H), [20, 330, 40, 60]);
  // a mark on a part has no pixels to turn: it is as it was
  assert.deepEqual(turnMark({ kind: "box", on: { label: "Files" } }, 90, W, H), {
    kind: "box",
    on: { label: "Files" },
  });
});

test("a picture's marks keep their size against it", () => {
  assert.equal(markScaleFor("parts", [3000, 2000]), 1.25);
  assert.equal(markScaleFor("freehand", [800, 600]), 1.25);
  assert.equal(markScaleFor("freehand", [2000, 1000]), 2.5);
});
