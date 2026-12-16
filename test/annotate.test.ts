// The annotation marks (ui-example.html §15): annotate.css's tokens are the kit's, the geometry is the kit's parts'
// measures at the Large scale, and the components draw what marksModel.ts says.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import {
  arrowPath,
  boxRect,
  calloutBox,
  focusPath,
  markerBox,
  markMetrics,
  marksSvg,
  MARK_METRICS,
  MARK_SCALE,
  redactRect,
  redactSvg,
} from "../src/annotate/marksModel.ts";
import { stepArrow } from "../src/canvas/wireRouting.ts";
import { SCALES } from "../src/theme/scale.ts";

const read = (f: string) =>
  fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = read("tokens.css"),
  annotate = read("annotate/annotate.css");
const scope = /\.pb-marks \{([^}]*)\}/.exec(annotate)![1];
const marks = new Map([...scope.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
/** A token's value at :root in light, as the cascade leaves it (the last plain `:root` rule that sets it). */
const rootValue = (name: string): string => {
  let v: string | undefined;
  for (const m of tokens.matchAll(/(?<=^|\}|\n)\s*:root\s*\{([^}]*)\}/g)) {
    const d = new RegExp(`${name}:\\s*([^;]+);`).exec(m[1]);
    if (d) v = d[1].trim();
  }
  assert.ok(v, `tokens.css sets ${name} at :root`);
  return v!;
};
const px = (v: string): number => {
  const r = /^var\((--[\w-]+)\)$/.exec(v);
  return r ? px(rootValue(r[1])) : parseFloat(v);
};

test("annotate.css: every mark token is a kit token or a measure a kit part already has, never a new colour", () => {
  const kit = new Set([...tokens.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  for (const [k, v] of marks) {
    assert.doesNotMatch(v, /#[0-9a-f]{3,8}\b|rgb\(/i, `${k}: a role, never a raw colour`);
    for (const [, ref] of v.matchAll(/var\((--[\w-]+)\)/g))
      assert.ok(kit.has(ref) || marks.has(ref), `${k}: ${ref} is the kit's`);
  }
  // the literal lengths, each a kit part's own: .key.round.sm, .key.sm's padding, .wire-step, .wire-casing, stepArrow,
  // roundedPolyline's 8 px bends, .wire-target's ring, .toast's padding and gap, and the Large scale
  const ui = read("ui.css"),
    canvas = read("canvas/canvas.css");
  assert.match(ui, /\.key\.round\.sm \{ width: 24px; \}/);
  assert.match(ui, /\.key\.sm \{ height: 24px; padding: 0 9px;/);
  assert.match(canvas, /\.wire-step \{ stroke-width: 2px/);
  assert.match(canvas, /\.wire-casing \{[^}]*stroke-width: 5px;/);
  assert.match(canvas, /\.wire-target \{[^}]*box-shadow: 0 0 0 2px var\(--surface-panel\)/);
  assert.match(ui, /\.toast \{\s*display: flex; gap: 12px;[^}]*padding: 12px 14px;\s*box-shadow: var\(--shadow-1\);/);
  assert.equal(marks.get("--mark-callout-pad-y"), "12px");
  assert.equal(marks.get("--mark-callout-pad-x"), "14px");
  assert.ok(SCALES.includes(Number(marks.get("--mark-scale")) as never), "the scale is an interface scale");
  assert.equal(Number(marks.get("--mark-scale")), MARK_SCALE);
  assert.equal(MARK_SCALE, Math.max(...SCALES), "Large");
});

test("marksModel.ts's lengths are annotate.css's", () => {
  const css: Record<keyof typeof MARK_METRICS, string> = {
    size: "--mark-size",
    pad: "--mark-pad",
    fontSize: "--mark-font-size",
    ring: "--mark-ring",
    line: "--mark-line",
    casing: "--mark-casing-width",
    headLength: "--mark-head-length",
    headHalf: "--mark-head-half",
    bend: "--mark-bend",
    offset: "--mark-offset",
    letterRadius: "--mark-letter-radius",
    boxRadius: "--mark-box-radius",
    areaRadius: "--mark-area-radius",
    cutoutRadius: "--mark-cutout-radius",
    redactRadius: "--mark-redact-radius",
    penSmall: "--mark-pen-small",
    penMedium: "--mark-pen-medium",
    penLarge: "--mark-pen-large",
    penEdge: "--mark-pen-edge",
  };
  for (const [k, name] of Object.entries(css))
    assert.equal(MARK_METRICS[k as keyof typeof MARK_METRICS], px(marks.get(name)!), `${k} is ${name}`);
  assert.equal(markMetrics(1).size, 24);
  assert.equal(markMetrics().size, 30, "30 px at the Large scale, about 18 px in the docs at 60 %");
});

test("the scope takes the screenshot's app in each theme, with the kit's own accents", () => {
  const accents = (sel: RegExp) => new Map([...tokens.matchAll(sel)].map((m) => [m[1], m[2]]));
  const light = accents(/:root\[data-app="(\w+)"\],[^{]*\.theme-light\s*\{ --accent: (var\(--[\w-]+\));/g);
  const dark = accents(
    /:root\[data-theme="dark"\]\[data-app="(\w+)"\],[^{]*\.theme-dark\s*\{ --accent: (var\(--[\w-]+\));/g,
  );
  light.set("paperboat", rootValue("--accent"));
  dark.set("paperboat", /:root\[data-theme="dark"\] \{[^}]*--accent: (var\(--[\w-]+\));/.exec(tokens)![1]);
  for (const app of ["paperboat", "simplicial", "articula", "julix", "malachite"]) {
    assert.match(
      annotate,
      new RegExp(
        `:root \\.pb-marks\\[data-app="${app}"\\]:not\\(\\.theme-dark\\)\\s*\\{\\s*--accent: ${light.get(app)!.replace(/[()]/g, "\\$&")};`,
      ),
      `${app}, light`,
    );
    assert.match(
      annotate,
      new RegExp(
        `:root \\.pb-marks\\.theme-dark\\[data-app="${app}"\\],\\s*:root\\[data-theme="dark"\\] \\.pb-marks\\[data-app="${app}"\\]:not\\(\\.theme-light\\)\\s*\\{\\s*--accent: ${dark.get(app)!.replace(/[()]/g, "\\$&")};`,
      ),
      `${app}, dark`,
    );
  }
  // drawn from the accent at the scope, so an app set there reaches it, as tokens.css draws it at :root
  assert.equal(marks.get("--accent-select"), rootValue("--accent-select"));
  assert.equal(marks.get("--mark-area"), "var(--accent-select)");
});

test("stepArrow, Simplicial's step-wire head, in the kit: its tip on the end, 9 long and 8 wide", () => {
  assert.equal(
    stepArrow([
      [0, 0],
      [20, 0],
    ]),
    "20,0 11,4 11,-4",
  );
  assert.equal(
    stepArrow([
      [0, 0],
      [0, 10],
      [0, 40],
    ]),
    "0,40 -4,31 4,31",
    "along the last run",
  );
  assert.equal(stepArrow([[5, 5]]), null);
});

test("an arrow: a step wire with rounded bends, the line stopping under the head", () => {
  const a = arrowPath([
    [0, 0],
    [100, 0],
    [100, 80],
  ]);
  const m = markMetrics();
  assert.equal(
    a.head,
    stepArrow(
      [
        [100, 0],
        [100, 80],
      ],
      m.headLength,
      m.headHalf,
    ),
  );
  assert.match(
    a.d,
    /^M 0,0 L 90,0 Q 100,0 100,10 L 100,69\.25$/,
    "bends of 8 px at 1.25; ends half a pixel under the head's base",
  );
  assert.deepEqual([a.casing, a.line], [6.25, 2.5]);
  const plain = arrowPath(
    [
      [0, 0],
      [50, 0],
    ],
    { head: false, scale: 1 },
  );
  assert.equal(plain.head, null);
  assert.equal(plain.d, "M 0,0 L 50,0");
});

test("markers: the small round key, squared for a letter, a pill for two digits, in a ring", () => {
  const n = markerBox([100, 50], "1");
  assert.deepEqual(n.key, { x: 85, y: 35, width: 30, height: 30, radius: 15 });
  assert.deepEqual(n.ring, { x: 82.5, y: 32.5, width: 35, height: 35, radius: 17.5 });
  assert.equal(n.fontSize, 16.25);
  assert.equal(markerBox([0, 0], "A", { kind: "letter" }).key.radius, 10);
  const two = markerBox([0, 0], "12", { scale: 1 });
  assert.ok(two.key.width > 24 && two.key.radius === 12, "wider, still round-ended");
});

test("box, focus, callout and redaction keep to the kit's outline, scrim, toast and well", () => {
  assert.deepEqual(boxRect([10, 10, 100, 20], { scale: 1 }), {
    x: 7,
    y: 7,
    width: 106,
    height: 26,
    radius: 8,
    line: 2,
    casing: 6,
  });
  assert.equal(boxRect([10, 10, 100, 20], { area: true, scale: 1 }).radius, 12);
  const f = focusPath(
    [200, 100],
    [
      [10, 10, 50, 20],
      [100, 50, 40, 40],
    ],
    { scale: 1 },
  );
  assert.equal(f.cutouts.length, 2);
  assert.ok(f.d.startsWith("M-2 -2H202V102H-2Z"), "the scrim covers the whole shot");
  assert.ok(f.cutouts[0].startsWith("M19 7H"), "cut out --select-offset round the region, corners --radius-lg");
  assert.deepEqual(calloutBox([10, 20], "right", { scale: 1 }), {
    left: 10,
    top: 20,
    transform: "translate(12px, -50%)",
  });
  assert.equal(calloutBox([10, 20]).transform, "none");
  assert.deepEqual(redactRect([1, 2, 3, 4], { scale: 1 }), { x: 1, y: 2, width: 3, height: 4, radius: 4 });
  assert.match(redactSvg([0, 0, 10, 10]), /class="mark-well"/, "a well when there is no image to blur");
  assert.match(redactSvg([0, 0, 10, 10], { glass: "#shot" }), /<use class="mark-blur" href="#shot"\/>/);
});

test("a marked screenshot as one SVG: the screenshot's app and theme on the scope, the text escaped", () => {
  const svg = marksSvg(
    [320, 200],
    [
      { kind: "focus", regions: [[10, 10, 40, 40]] },
      { kind: "number", at: [30, 30], n: "1" },
      { kind: "letter", at: [60, 30], n: "A", tint: true },
      {
        kind: "arrow",
        points: [
          [0, 0],
          [50, 50],
        ],
      },
      { kind: "box", rect: [100, 100, 20, 20], area: true },
      { kind: "text", at: [150, 30], text: "Run <cell>", side: "right", meta: "Ctrl Enter", n: "2" },
      { kind: "redact", rect: [200, 150, 60, 20], glass: true },
    ],
    { app: "julix", theme: "dark", image: "shot.png", id: "run-dark" },
  );
  assert.match(
    svg,
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" class="pb-marks theme-dark" data-app="julix" width="320" height="200"/,
  );
  assert.match(svg, /Run &lt;cell&gt;<span class="mark-callout-meta">Ctrl Enter<\/span>/);
  assert.match(svg, /<g class="mark-marker mark-letter mark-tinted">/);
  assert.match(svg, /<g class="mark-box mark-area">/);
  assert.match(
    svg,
    /<image id="run-dark" href="shot.png"[^]*<clipPath id="run-dark-clip-6">[^]*<use class="mark-blur" href="#run-dark"\/>/,
    "ids of its own",
  );
  assert.doesNotMatch(svg, /#[0-9a-f]{6}\b|fill="(?!none)/i, "the paint is annotate.css's, never a colour in the SVG");
  assert.match(
    marksSvg([10, 10], [{ kind: "number", at: [5, 5], n: "1" }], { scale: 1 }),
    /style="--mark-scale:1"/,
    "another scale reaches the CSS",
  );
});

const out = path.join(import.meta.dirname, "../node_modules/.cache/annotate-test.mjs");
await build({
  stdin: {
    contents:
      'export * from "./src/annotate/index.ts"; export { createElement as h } from "react"; export { renderToStaticMarkup as html } from "react-dom/server";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const ui = await import(pathToFileURL(out).href);

test("the components draw what marksModel.ts draws", () => {
  const { h, html } = ui;
  const svg = (el: unknown) => html(h("svg", { className: "pb-marks" }, el));
  assert.equal(
    svg(h(ui.Marker, { at: [100, 50], label: "1" })),
    '<svg class="pb-marks"><g class="mark-marker mark-number"><rect class="mark-casing" x="82.5" y="32.5" width="35" height="35" rx="17.5"></rect>' +
      '<rect class="mark-key" x="85" y="35" width="30" height="30" rx="15"></rect>' +
      '<text class="mark-label" x="100" y="50" text-anchor="middle" dominant-baseline="central" font-size="16.25">1</text></g></svg>',
  );
  assert.match(
    svg(h(ui.Marker, { at: [0, 0], label: "B", kind: "letter", tint: true })),
    /mark-letter mark-tinted[^]*class="mark-tint-line"[^]*stroke-width="1.25"/,
  );
  const arrow = svg(
    h(ui.MarkArrow, {
      points: [
        [0, 0],
        [100, 0],
        [100, 80],
      ],
    }),
  );
  assert.ok(
    arrow.includes(
      `d="${
        arrowPath([
          [0, 0],
          [100, 0],
          [100, 80],
        ]).d
      }"`,
    ),
  );
  assert.match(
    arrow,
    /class="mark-wire-casing"[^>]*stroke-width="6.25"[^]*class="mark-head-casing"[^]*class="mark-wire"[^]*class="mark-head"/,
  );
  assert.match(svg(h(ui.MarkBox, { rect: [0, 0, 10, 10], area: true })), /<g class="mark-box mark-area">/);
  assert.equal(
    (
      svg(
        h(ui.MarkFocus, {
          size: [100, 100],
          regions: [
            [10, 10, 10, 10],
            [50, 50, 10, 10],
          ],
        }),
      ).match(/mark-outline/g) ?? []
    ).length,
    2,
  );
  assert.doesNotMatch(
    svg(h(ui.MarkFocus, { size: [100, 100], regions: [[10, 10, 10, 10]], ring: false })),
    /mark-outline/,
  );
  const callout = svg(
    h(ui.MarkCallout, { size: [400, 300], at: [20, 30], side: "below", text: "Files", meta: "the project", n: "1" }),
  );
  assert.match(
    callout,
    /<div class="mark-callout" style="left:20px;top:30px;transform:translate\(-50%, 15px\);max-width:480px"><span class="mark">1<\/span><span>Files<span class="mark-callout-meta">the project<\/span><\/span><\/div>/,
  );
  assert.match(
    svg(h(ui.MarkRedact, { rect: [0, 0, 10, 10] })),
    /<foreignObject class="mark-redact"[^>]*><div class="mark-well"><\/div><\/foreignObject>/,
  );
  const glass = svg(h(ui.MarkRedact, { rect: [0, 0, 10, 10], glass: "#shot" }));
  const id = /<clipPath id="([^"]+)">/.exec(glass)![1];
  assert.ok(glass.includes(`clip-path="url(#${id})"`), "its own clip, by useId");
  assert.match(svg(h(ui.MarkBox, { rect: [0, 0, 10, 10], scale: 1 })), /style="--mark-scale:1"/);
});
