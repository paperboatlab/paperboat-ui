// One way to place a mark (editor.ts), over a screenshot and on a picture: every tool places by hand; with a part (the key
// held) the tools that take an area take that part; Select moves and resizes what was placed; Retake leaves a mark by hand
// where it was and moves one on a part with its part; the scene file keeps all of it; marks turn with a picture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowSvg, marksSvg, penSvg, penWidth } from "../src/annotate/marksModel.ts";
import {
  PEN_SIZE,
  TOOLS,
  arrowHandles,
  byHand,
  calloutGrip,
  calloutWidth,
  commit,
  handleBoxes,
  history,
  hitMark,
  markWhere,
  moveMark,
  pictureScale,
  placeMark,
  reshapeArrow,
  resizeMark,
  setCrop,
  snap45,
  takesParts,
  toolForKey,
  toolHint,
  undo,
  type Gesture,
  type Pen,
  type Tool,
} from "../src/annotate/editor.ts";
import { simplify, strokePoints } from "../src/annotate/pen.ts";
import { anchorKey, type Point, type Rect, type Suggestion } from "../src/annotate/anchor.ts";
import { placeMarks, type Drawn } from "../src/annotate/resolve.ts";
import { parseScene, sceneFromText, sceneToml, type Mark, type Scene } from "../src/annotate/scene.ts";
import { shotScene, shotSceneToml } from "../src/annotate/screenshotModel.ts";
import { turnBox, turnMark, turnPoint } from "../src/annotate/turn.ts";

const PEN: Pen = { color: "#4e62d9", size: PEN_SIZE };
const part: Suggestion = { anchor: { label: "Files" }, rect: [0, 56, 250, 830], tag: "section" };
const g = (o: Partial<Gesture> = {}): Gesture => ({ pen: PEN, px: 1, size: [1000, 800], ...o });
const line = (a: Point, b: Point, n = 40): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
const click = (p: Point): Point[] => [p];
/** Where the marks are drawn, the parts being at `boxes` (as the editor places them: a scene of the marks alone). */
const drawnIn = (marks: Mark[], boxes: [Suggestion["anchor"], Rect][] = []) =>
  placeMarks({ marks } as Scene, new Map(boxes.map(([a, rect]) => [anchorKey(a), rect]))).map((p) => p.drawn);
const filesAt = (rect: Rect): [Suggestion["anchor"], Rect][] => [[{ label: "Files" }, rect]];

test("the tool strip has the pen on a free letter; only the tools that take an area take a part", () => {
  assert.deepEqual(
    TOOLS.map((t) => t.key),
    ["V", "F", "N", "L", "A", "B", "T", "R", "C", "P"],
  );
  assert.equal(toolForKey("p"), "pen");
  assert.equal(new Set(TOOLS.map((t) => t.key)).size, TOOLS.length);
  for (const t of TOOLS) assert.doesNotMatch(toolHint(t.id), /part|screenshot|picture/i, t.id);
  assert.equal(toolHint("arrow"), "Drag to draw an arrow · Shift keeps to 45° steps");
  assert.deepEqual(
    TOOLS.filter((t) => takesParts(t.id)).map((t) => t.id),
    ["focus", "box", "redact", "crop"],
  );
});

test("a click puts a number, a letter or a text where the pointer is, on pixels, over a part too", () => {
  let r = placeMark([], "number", click([120, 80]), g());
  r = placeMark(r.marks, "number", click([300, 90]), g());
  r = placeMark(r.marks, "letter", click([400, 100]), g());
  r = placeMark(r.marks, "text", click([100, 200]), g());
  assert.deepEqual(r.marks, [
    { kind: "number", n: 1, at: [120, 80] },
    { kind: "number", n: 2, at: [300, 90] },
    { kind: "letter", n: "A", at: [400, 100] },
    { kind: "text", at: [100, 200], text: "Callout" },
  ]);
  assert.equal(r.select, 3);
});

test("the key does nothing with the small marks: a part given to them changes nothing", () => {
  const paths: Record<string, Point[]> = {
    number: click([120, 80]),
    letter: click([120, 80]),
    text: click([120, 80]),
    arrow: line([120, 80], [200, 400]),
    pen: line([120, 80], [200, 400]),
  };
  for (const [tool, path] of Object.entries(paths))
    assert.deepEqual(
      placeMark([], tool as Tool, path, g({ part })),
      placeMark([], tool as Tool, path, g()),
      `${tool}: by hand only`,
    );
  assert.equal(placeMark([], "arrow", click([120, 80]), g({ part })).marks.length, 0);
});

test("a drag draws a box, a redaction and a focus area; more drags add to the focus; a click draws none", () => {
  let r = placeMark([], "box", line([100, 100], [300, 220]), g());
  assert.deepEqual(r.marks, [{ kind: "box", rect: [100, 100, 200, 120] }]);
  r = placeMark(r.marks, "redact", line([300, 300], [200, 250]), g());
  assert.deepEqual(r.marks[1], { kind: "redact", rect: [200, 250, 100, 50] });
  r = placeMark(r.marks, "focus", line([10, 10], [60, 60]), g());
  r = placeMark(r.marks, "focus", line([400, 400], [450, 470]), g());
  assert.deepEqual(r.marks[2], {
    kind: "focus",
    regions: [
      [10, 10, 50, 50],
      [400, 400, 50, 70],
    ],
  });
  for (const tool of ["box", "redact", "focus", "crop"] as const) {
    const none = placeMark(r.marks, tool, click([5, 5]), g());
    assert.equal(none.marks, r.marks, `${tool}: the marks as they were`);
    assert.match(none.note ?? "", /Drag/);
  }
});

test("with a part (the key held) a click takes it with Box, Focus, Redact and Crop; a drag still draws by hand", () => {
  const on = part.anchor;
  assert.deepEqual(placeMark([], "box", click([20, 500]), g({ part })).marks, [{ kind: "box", on }]);
  assert.deepEqual(placeMark([], "redact", click([20, 500]), g({ part })).marks, [{ kind: "redact", on }]);
  assert.deepEqual(placeMark([], "crop", click([20, 500]), g({ part })).marks, [{ kind: "crop", on }]);
  let r = placeMark([], "focus", click([20, 500]), g({ part }));
  const run: Suggestion = { anchor: { help: "run-cell" }, rect: [600, 70, 90, 24], tag: "button" };
  r = placeMark(r.marks, "focus", click([640, 80]), g({ part: run }));
  assert.deepEqual(r.marks, [{ kind: "focus", on: [on, run.anchor] }], "the parts gather in one focus");
  r = placeMark(r.marks, "focus", line([10, 10], [60, 60]), g({ part }));
  assert.deepEqual(r.marks[1], { kind: "focus", regions: [[10, 10, 50, 50]] }, "an area drawn is a focus by hand");
  // both foci light the screenshot through one dimming: a second one would dim what the first keeps lit
  const svg = marksSvg([1000, 800], drawnIn(r.marks, [...filesAt(part.rect), [run.anchor, run.rect]]) as never);
  assert.equal(svg.match(/class="mark-dim"/g)?.length, 1);
  assert.equal(svg.match(/class="mark-outline"/g)?.length, 3, "two parts and an area, each with its ring");
  assert.deepEqual(placeMark([], "box", line([10, 10], [60, 60]), g({ part })).marks, [
    { kind: "box", rect: [10, 10, 50, 50] },
  ]);
});

test("a drag draws the crop, inside the image; a second drag replaces it", () => {
  let r = placeMark([], "crop", line([-50, 100], [300, 900]), g());
  assert.deepEqual(r.marks, [{ kind: "crop", rect: [0, 100, 300, 700] }]);
  r = placeMark([...r.marks, { kind: "box", rect: [1, 2, 3, 4] }], "crop", line([10, 10], [110, 60]), g());
  assert.deepEqual(r.marks, [
    { kind: "crop", rect: [10, 10, 100, 50] },
    { kind: "box", rect: [1, 2, 3, 4] },
  ]);
  assert.equal(r.select, 0);
  assert.deepEqual(setCrop(r.marks, null, [1000, 800]), [{ kind: "box", rect: [1, 2, 3, 4] }]);
  assert.deepEqual(
    setCrop(r.marks, [0, 0, 1000, 800], [1000, 800]),
    [{ kind: "box", rect: [1, 2, 3, 4] }],
    "the whole image is no crop",
  );
});

test("an arrow is straight, from the press to the release; Shift keeps to 45° steps; a click draws none", () => {
  const wobble = [...line([100, 100], [300, 100], 30), ...line([300, 100], [300, 400], 30)];
  assert.deepEqual(placeMark([], "arrow", wobble, g()).marks, [
    {
      kind: "arrow",
      points: [
        [100, 100],
        [300, 400],
      ],
    },
  ]);
  assert.deepEqual(placeMark([], "arrow", line([100, 100], [300, 112]), g({ snap: true })).marks[0].points, [
    [100, 100],
    [300, 100],
  ]);
  assert.deepEqual(snap45([0, 0], [70, 80]), [75, 75], "as far as it was, on the diagonal");
  const none = placeMark([], "arrow", click([5, 5]), g());
  assert.deepEqual(none.marks, []);
  assert.equal(none.select, -1);
  assert.equal(none.note, "Drag to draw an arrow · Shift keeps to 45° steps");
});

test("the pen: one stroke is one mark, smoothed to a few points, with its colour and its size when not the medium", () => {
  const long = Array.from({ length: 600 }, (_, i): Point => [i, 100 + 20 * Math.sin(i / 40) + (i % 2 ? 0.3 : -0.3)]);
  const r = placeMark([], "pen", long, g());
  assert.equal(r.marks.length, 1);
  assert.equal(r.marks[0].kind, "pen");
  assert.ok((r.marks[0].points?.length ?? 99) < 40, `a long stroke stays small: ${r.marks[0].points?.length} points`);
  assert.equal(r.select, -1, "a new stroke is not selected: the pen's colour and size are for the next one");
  assert.equal(r.marks[0].color, PEN.color, "the colour as picked is written");
  assert.ok(!("size" in r.marks[0]), "the medium is the default");
  const red = placeMark(r.marks, "pen", long.slice(0, 50), g({ pen: { color: "#d92d20", size: "large" } }));
  assert.equal(red.marks[1].color, "#d92d20");
  assert.equal(red.marks[1].size, "large");
  const dot = placeMark([], "pen", click([40, 40]), g());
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

test("the pen's curve: a dot, a line, curves through the midpoints; a bent arrow goes through its middle point", () => {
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
  // a bent arrow is one curve through its middle point, stopping at its head's base
  const pts: [number, number][] = [
    [0, 0],
    [50, 40],
    [100, 40],
  ];
  const bent = arrowSvg(pts, { smooth: true, scale: 1 });
  assert.match(bent, /d="M0 0Q50 60 92\.11 43\.16"/);
  assert.match(bent, /<polygon class="mark-head" points="[^"]*"/);
  assert.match(arrowSvg([...pts, [120, 90]], { smooth: true, scale: 1 }), /d="M0 0Q50 40 /, "more points: the pen's");
  assert.match(arrowSvg(pts, { scale: 1 }), /d="M 0,0 L 42,32 Q/, "a step wire keeps its own rounded bends");
  const drawn: Drawn = { kind: "arrow", points: pts, smooth: true };
  assert.equal(hitMark([drawn], [50, 40], 6, 1.25), 0, "picked on the curve");
  assert.equal(hitMark([drawn], [62, 24], 2, 1.25), -1, "not on the straight lines it no longer follows");
});

test("undo takes a whole stroke away", () => {
  let h = history<Mark[]>([]);
  h = commit(h, placeMark(h.now, "pen", line([0, 0], [100, 100]), g()).marks);
  h = commit(h, placeMark(h.now, "pen", line([0, 50], [100, 50]), g()).marks);
  assert.equal(h.now.length, 2);
  h = undo(h);
  assert.equal(h.now.length, 1);
  assert.equal(undo(undo(h)).now.length, 0);
});

test("every mark placed by hand, and one on a part, goes through the scene file and back", () => {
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
    { kind: "letter", n: "A", at: [9, 9] },
    {
      kind: "arrow",
      points: [
        [1, 1],
        [90, 40],
      ],
    },
    {
      kind: "arrow",
      points: [
        [1, 1],
        [50, 70],
        [90, 40],
      ],
      smooth: true,
    },
    { kind: "box", rect: [10, 10, 40, 20] },
    { kind: "text", at: [20, 60], text: "Look here", width: 130 },
    { kind: "redact", rect: [60, 60, 30, 10] },
    { kind: "focus", regions: [[100, 20, 30, 30]] },
    { kind: "box", on: { label: "Files" } },
    { kind: "crop", rect: [0, 0, 150, 90] },
  ];
  const scene = shotScene({ app: "malachite", name: "p", size: [200, 100], themes: ["light"], marks });
  const text = shotSceneToml(scene);
  assert.match(text, /kind = "pen"\npoints = \[\[1, 2\], \[30.5, 40\], \[60, 5\]\]\ncolor = "#2a9d8f"\nsize = "large"/);
  assert.match(text, /kind = "text"\nat = \[20, 60\]\ntext = "Look here"\nwidth = 130/);
  assert.deepEqual(JSON.parse(JSON.stringify(sceneFromText(text, "p.scene.toml").marks)), marks);
  assert.equal(sceneToml(sceneFromText(text)), sceneToml(scene), "written the same again");
  const drawn = placeMarks(sceneFromText(text), new Map([[anchorKey({ label: "Files" }), [0, 0, 30, 90] as Rect]]));
  assert.deepEqual(
    drawn.map((d) => d.missing),
    marks.map(() => undefined),
    "every mark is drawn",
  );
  const [one] = drawn.filter((d) => d.drawn?.kind === "text");
  assert.equal(one.drawn?.kind === "text" && one.drawn.width, 130);
  assert.match(marksSvg([200, 100], [one.drawn as never]), /transform:none;width:130px/);
  // a scene without a pen or a resized text writes no such keys: an older scene reads and writes as it did
  const old = parseScene({ name: "a", raw: "a-{theme}.webp", marks: [{ kind: "box", rect: [1, 2, 3, 4] }] });
  assert.doesNotMatch(sceneToml(old), /color|size|width/);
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
  assert.throws(
    () => parseScene({ name: "a", raw: "a-{theme}.webp", marks: [{ kind: "text", at: [1, 1], text: "x", width: 0 }] }),
    /width is in pixels/,
  );
});

test("Retake: a mark by hand stays where it was in the image, one on a part follows its part", () => {
  const marks: Mark[] = [
    { kind: "number", n: 1, at: [20, 100] },
    { kind: "box", rect: [10, 60, 100, 40] },
    {
      kind: "arrow",
      points: [
        [300, 300],
        [20, 100],
      ],
    },
    { kind: "box", on: { label: "Files" } },
  ];
  const before = drawnIn(marks, filesAt([0, 56, 250, 830])),
    after = drawnIn(marks, filesAt([500, 56, 250, 830]));
  assert.deepEqual(after.slice(0, 3), before.slice(0, 3));
  assert.deepEqual(after[3], { kind: "box", rect: [500, 56, 250, 830] });
});

test("a small mark on a part, from an older scene or Shots, still draws and follows; dragged, it is by hand", () => {
  const marks: Mark[] = [
    { kind: "number", n: 1, on: { label: "Files" }, place: "top-right" },
    { kind: "text", on: { label: "Files" }, side: "right", text: "The files" },
    { kind: "arrow", from: [600, 600], to: { label: "Files" } },
  ];
  const before = drawnIn(marks, filesAt([0, 56, 250, 830])) as Drawn[],
    after = drawnIn(marks, filesAt([100, 56, 250, 830])) as Drawn[];
  for (const [i, d] of before.entries()) assert.notDeepEqual(after[i], d, `${marks[i].kind} follows its part`);
  const moved = marks.map((m, i) => moveMark(byHand(m, before[i]), 10, 20));
  assert.deepEqual(moved[0], { kind: "number", n: 1, at: [260, 76] });
  assert.deepEqual(moved[1], { kind: "text", text: "The files", at: [260, 491], side: "right" });
  assert.equal(moved[2].kind, "arrow");
  assert.deepEqual(Object.keys(moved[2]).sort(), ["kind", "points"]);
  assert.deepEqual(moved[2].points?.[0], [610, 620]);
});

test("Select's handles: an area and a stroke resize, an arrow's ends and middle move, a text is made wider", () => {
  const box: Mark = { kind: "box", on: { label: "Files" } };
  const [drawnBox] = drawnIn([box], filesAt([0, 56, 250, 830])) as Drawn[];
  assert.deepEqual(handleBoxes(drawnBox), [[0, 56, 250, 830]]);
  assert.deepEqual(resizeMark(box, drawnBox, 0, [0, 56, 200, 100]), { kind: "box", rect: [0, 56, 200, 100] });

  const focus: Mark = {
    kind: "focus",
    regions: [
      [0, 0, 10, 10],
      [50, 50, 10, 10],
    ],
  };
  const [drawnFocus] = drawnIn([focus]) as Drawn[];
  assert.deepEqual(resizeMark(focus, drawnFocus, 1, [50, 50, 30, 20]).regions, [
    [0, 0, 10, 10],
    [50, 50, 30, 20],
  ]);

  const stroke: Mark = {
    kind: "pen",
    points: [
      [10, 10],
      [30, 20],
    ],
  };
  const [drawnStroke] = drawnIn([stroke]) as Drawn[];
  assert.deepEqual(handleBoxes(drawnStroke), [[6, 6, 28, 18]]);
  assert.deepEqual(resizeMark(stroke, drawnStroke, 0, [6, 6, 56, 36]).points, [
    [14, 14],
    [54, 34],
  ]);
  for (const kind of ["number", "letter"] as const)
    assert.deepEqual(handleBoxes({ kind, n: "1", at: [1, 1] }), [], `a ${kind} has one size`);

  const arrow: Mark = {
    kind: "arrow",
    points: [
      [0, 0],
      [100, 0],
    ],
  };
  const [drawnArrow] = drawnIn([arrow]) as Drawn[];
  assert.ok(drawnArrow.kind === "arrow");
  assert.deepEqual(arrowHandles(drawnArrow.points), [
    [0, 0],
    [50, 0],
    [100, 0],
  ]);
  assert.deepEqual(reshapeArrow(arrow, drawnArrow, 2, [100, 80], 6).points, [
    [0, 0],
    [100, 80],
  ]);
  assert.deepEqual(reshapeArrow(arrow, drawnArrow, 0, [-10, 4], 6, true).points, [
    [-10, 0],
    [100, 0],
  ]);
  const bent = reshapeArrow(arrow, drawnArrow, 1, [50, 40], 6);
  assert.deepEqual(bent, {
    kind: "arrow",
    points: [
      [0, 0],
      [50, 40],
      [100, 0],
    ],
    smooth: true,
  });
  const [drawnBent] = drawnIn([bent]) as Drawn[];
  assert.deepEqual(reshapeArrow(bent, drawnBent, 1, [50, 3], 6), arrow, "let go near the line, it is straight again");

  assert.deepEqual(calloutGrip([10, 10, 100, 40], "right"), [110, 30]);
  assert.deepEqual(calloutGrip([10, 10, 100, 40], "left"), [10, 30]);
  assert.equal(calloutWidth([10, 10, 100, 40], undefined, [170, 30], 40), 160);
  assert.equal(calloutWidth([10, 10, 100, 40], "left", [-20, 30], 40), 130);
  assert.equal(calloutWidth([10, 10, 100, 40], "below", [130, 30], 40), 140, "one above or below grows both ways");
  assert.equal(calloutWidth([10, 10, 100, 40], undefined, [0, 30], 40), 40, "never narrower than a few markers");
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
    {
      kind: "arrow",
      from: [1, 1],
      to: [9, 9],
      via: [[5, 2]],
    },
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
  assert.equal(pictureScale([800, 600]), 1.25);
  assert.equal(pictureScale([2000, 1000]), 2.5);
});
