import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SELECT, marksSvg, penSelectSvg, penSvg, penThumb } from "../src/annotate/marksModel.ts";
import { PEN_SIZE, foldRuns, markWhere, restyle } from "../src/annotate/editor.ts";
import { isPenColor } from "../src/annotate/pen.ts";
import { parseScene, sceneFromText, sceneToml, type Mark } from "../src/annotate/scene.ts";
import { shotScene, shotSceneToml } from "../src/annotate/screenshotModel.ts";
import { READY_ROLES, readyColors } from "../src/annotate/penColors.ts";

// The pen's pure half: its colour as a code, the edge, the selection's line and the thumbnail it draws, what restyling a
// stroke does, how a run of strokes folds, and the scene file round trip. The pointer's work is in penBrowser.test.ts.

const stroke = (color?: string, extra: Partial<Mark> = {}): Mark => ({
  kind: "pen",
  points: [
    [1, 1],
    [50, 50],
  ],
  ...(color && { color }),
  ...extra,
});

test("a pen's colour is #rrggbb, in either case, and nothing else", () => {
  for (const ok of ["#000000", "#d92d20", "#D92D20", "#ffffff"]) assert.equal(isPenColor(ok), true, ok);
  for (const no of [
    "",
    "red",
    "accent",
    "ink",
    "#fff",
    "#12345",
    "#1234567",
    "d92d20",
    "#12345g",
    " #d92d20",
    undefined,
    5,
  ])
    assert.equal(isPenColor(no), false, String(no));
});

test("a stroke is drawn in the colour it was picked as, on the stroke itself; a bad one is the accent, never markup", () => {
  const svg = penSvg([[0, 0]], { color: "#12ab34", scale: 1 });
  assert.match(svg, /style="stroke:#12ab34"/);
  assert.match(svg, /data-tone="mid"/);
  for (const bad of ['#12ab34" onload="x', "red", "javascript:1", '"><script>']) {
    const out = penSvg([[0, 0]], { color: bad });
    assert.doesNotMatch(out, /style=|onload|script/, bad);
  }
  assert.match(penSvg([[0, 0]], { color: "#ffffff" }), /data-tone="light"/);
  assert.match(penSvg([[0, 0]], { color: "#000000" }), /data-tone="dark"/);
});

test("over a screenshot a stroke has the edge, 1.4 px each side at scale 1; a picture has none", () => {
  const p = (o: object) =>
    penSvg(
      [
        [0, 0],
        [10, 0],
      ],
      { size: "medium", scale: 1, ...o },
    );
  assert.match(p({}), /class="mark-pen-edge" d="M0 0L10 0" stroke-width="6.8"/, "4 + 2 × 1.4");
  assert.match(p({ scale: 2 }), /class="mark-pen-edge"[^>]*stroke-width="13.6"/);
  assert.doesNotMatch(p({ edge: false }), /mark-pen-edge/);
  const pic = marksSvg([100, 100], [{ kind: "pen", points: [[1, 1]], color: "#12ab34" }], { edge: false });
  assert.doesNotMatch(pic, /mark-pen-edge/);
  assert.match(marksSvg([100, 100], [{ kind: "pen", points: [[1, 1]] }]), /mark-pen-edge/, "on by default");
  // the edge is drawn first, under the line
  assert.ok(p({}).indexOf("mark-pen-edge") < p({}).indexOf('class="mark-pen"'));
});

test("the selection's line is in screen pixels whatever the zoom, round the edge, then the gap, then the stroke again", () => {
  const sel = (px: number, edge = true) =>
    penSelectSvg(
      [
        [0, 0],
        [10, 0],
      ],
      { size: "large", scale: 1, px, edge },
    );
  const w = (svg: string, cls: string) =>
    Number(new RegExp(`class="${cls}"[^>]*stroke-width="([\\d.]+)"`).exec(svg)![1]);
  // at 1:1: 8 + 2 × 1.4 of the stroke and edge, a gap of 3 and a line of 1.5 on each side
  assert.equal(w(sel(1), "mark-select-gap"), 8 + 2.8 + 2 * SELECT.gap);
  assert.equal(w(sel(1), "mark-select-line"), 8 + 2.8 + 2 * (SELECT.gap + SELECT.line));
  // zoomed out to half, an image pixel is two screen pixels: the same gap and line on screen is twice as many image pixels
  assert.equal(w(sel(2), "mark-select-gap") - w(sel(1), "mark-select-gap"), 2 * SELECT.gap);
  assert.equal(w(sel(1, false), "mark-select-gap"), 8 + 2 * SELECT.gap, "a picture's stroke has no edge to go round");
  const s = sel(1);
  assert.ok(
    s.indexOf("mark-select-line") < s.indexOf("mark-select-gap") &&
      s.indexOf("mark-select-gap") < s.indexOf('class="mark-pen"'),
  );
  // never part of the picture: marksSvg, which a saved or copied one is made from, does not draw it
  assert.doesNotMatch(marksSvg([100, 100], [{ kind: "pen", points: [[1, 1]] }]), /mark-select/);
});

test("a thumbnail fits the stroke in a square view of its own, and the width goes by the size", () => {
  const t = penThumb(
    [
      [100, 200],
      [300, 240],
    ],
    "large",
  );
  const [x, y, w, h] = t.viewBox.split(" ").map(Number);
  assert.equal(w, h, "square");
  assert.ok(x < 100 && x + w > 300 && y < 200 && y + h > 240, "the stroke is inside, with a margin");
  assert.equal(x + w / 2, 200, "centred");
  assert.equal(t.width, 3.5);
  assert.equal(penThumb([[5, 5]], "small").width, 1.5);
  assert.equal(penThumb([[5, 5]]).width, 2.25, "medium by default");
  assert.equal(Number(penThumb([[5, 5]]).viewBox.split(" ")[2]), 52.8, "a dot gets the smallest view, 40 and a margin");
  assert.ok(penThumb([]).d === "", "no points, no path, no throw");
});

test("restyle changes a stroke's colour or size and nothing else; what changes nothing is the same marks", () => {
  const marks: Mark[] = [stroke("#d92d20"), { kind: "box", rect: [1, 2, 3, 4] }, stroke("#009688", { size: "large" })];
  const red = restyle(marks, 0, { color: "#4e62d9" });
  assert.deepEqual(red[0], stroke("#4e62d9"));
  assert.equal(red[1], marks[1], "the others are the marks they were");
  assert.equal(red[2], marks[2]);
  assert.equal(marks[0].color, "#d92d20", "the old marks are not changed");
  assert.deepEqual(restyle(marks, 0, { size: "large" })[0], stroke("#d92d20", { size: "large" }));
  assert.ok(!("size" in restyle(marks, 2, { size: PEN_SIZE })[2]), "the medium is not written");
  assert.deepEqual(restyle(marks, 2, { color: "#ffffff" })[2], stroke("#ffffff", { size: "large" }));
  assert.equal(restyle(marks, 0, { color: "#d92d20" }), marks, "the same colour: no change, no step of undo");
  assert.equal(restyle(marks, 0, { size: "medium" }), marks);
  assert.equal(restyle(marks, 1, { color: "#ffffff" }), marks, "only a stroke has them");
  assert.equal(restyle(marks, 9, { color: "#ffffff" }), marks);
});

test("three or more strokes in a row fold into one line; fewer, or with another mark between, do not", () => {
  const s = stroke("#d92d20"),
    b: Mark = { kind: "box", rect: [1, 2, 3, 4] };
  assert.deepEqual(foldRuns([]), []);
  assert.deepEqual(foldRuns([s, s]), [{ at: 0 }, { at: 1 }]);
  assert.deepEqual(foldRuns([s, s, s]), [{ from: 0, to: 3 }]);
  assert.deepEqual(foldRuns([s, s, b, s, s, s, s, b, s]), [
    { at: 0 },
    { at: 1 },
    { at: 2 },
    { from: 3, to: 7 },
    { at: 7 },
    { at: 8 },
  ]);
  assert.deepEqual(foldRuns([b, b, b]), [{ at: 0 }, { at: 1 }, { at: 2 }], "only strokes fold");
  assert.deepEqual(foldRuns([s, s, s, s], 5), [{ at: 0 }, { at: 1 }, { at: 2 }, { at: 3 }]);
});

test("the list says a stroke's colour code and size", () => {
  assert.equal(markWhere(stroke("#d92d20")), "#d92d20, medium");
  assert.equal(markWhere(stroke("#009688", { size: "small" })), "#009688, small");
  assert.equal(markWhere(stroke()), "accent, medium", "a stroke with none is the accent's");
});

test("a stroke's colour goes through the scene file and back exactly, in either case; old names are not read", () => {
  const marks: Mark[] = [stroke("#12ab34"), stroke("#D92D20", { size: "small" }), stroke()];
  const scene = shotScene({ app: "julix", name: "p", size: [200, 100], themes: ["light", "dark"], marks });
  const text = shotSceneToml(scene);
  assert.match(text, /color = "#12ab34"/);
  assert.match(text, /color = "#D92D20"/, "as picked, not changed");
  const back = sceneFromText(text, "p.scene.toml");
  assert.deepEqual(JSON.parse(JSON.stringify(back.marks)), marks);
  assert.equal(sceneToml(back), sceneToml(scene));
  for (const old of ["accent", "red", "gold", "teal", "ink"])
    assert.throws(
      () => parseScene({ name: "a", raw: "a-{theme}.webp", marks: [stroke(old)] }),
      /mark 1 \(pen\): color is #rrggbb/,
      `${old} was never in a release: it is not read`,
    );
});

test("no scene the kit keeps holds a pen colour that is not a code", () => {
  const dirs = ["test/fixtures/scenes", "demo", "docs"];
  let scenes = 0;
  for (const d of dirs) {
    const all = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() && e.name !== "out"
          ? all(join(dir, e.name))
          : e.name.endsWith(".scene.toml")
            ? [join(dir, e.name)]
            : [],
      );
    for (const f of all(d)) {
      scenes++;
      const text = readFileSync(f, "utf8");
      const s = sceneFromText(text, f);
      for (const m of s.marks)
        if (m.kind === "pen" && m.color !== undefined) assert.ok(isPenColor(m.color), `${f}: ${m.color}`);
    }
  }
  assert.ok(scenes >= 7, `read the scenes: ${scenes}`);
});

test("the ready colours are the --pen-* roles, six of them, named; none where there are no styles to read", () => {
  assert.deepEqual(
    READY_ROLES.map(([n]) => n),
    ["Accent", "Red", "Gold", "Teal", "Black", "White"],
  );
  const css = readFileSync("src/annotate/annotate.css", "utf8");
  for (const [, role] of READY_ROLES)
    assert.match(css, new RegExp(`${role}: var\\(--[a-z0-9-]+\\)`), `${role} is a kit token`);
  assert.doesNotMatch(css, /--pen-ink|data-color/);
  assert.deepEqual(readyColors("julix", "light"), [], "outside a page, nothing to read them from");
});
