// FlowPreview (paperboat-ui#163): what it draws for a flow file's graph or one part of it, and the drawing itself,
// rendered to static markup (no browser, no React Flow).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FlowFileGraph } from "../../src/flowfile.ts";
import { plateScale, portFromMiddle, previewDrawing, previewLayout } from "../../src/canvas/flowPreviewModel.ts";
import { flowPreviewSvg } from "../../src/canvas/flowPreviewSvg.ts";
import { PORT_PITCH, sideLength } from "../../src/canvas/ports.ts";
import { CELL } from "../../src/canvas/icon.ts";

// a recipe as a Step flow: start → a frame of two pours → a Shake subsystem (its two blocks inside) → a story; a monitor
const g: FlowFileGraph = {
  flow: "step",
  nodes: [
    { id: "start-1", type: "start", pos: [0, 0] },
    { id: "pour-1", type: "dispense", pos: [200, 0] },
    { id: "pour-2", type: "dispense", pos: [400, 0] },
    { id: "shake", type: "shake_chill", pos: [600, 0] },
    { id: "ice", type: "constant", pos: [600, 120] },
    { id: "serve", type: "serve", pos: [800, 0] },
    { id: "cup", type: "cup_sensor", pos: [0, 200] },
    { id: "show", type: "display", pos: [200, 200] },
  ],
  edges: [
    { from: ["start-1", "next"], to: ["pour-1", "in"] },
    { from: ["pour-1", "next"], to: ["pour-2", "in"] },
    { from: ["pour-2", "next"], to: ["shake", "in"] },
    { from: ["ice", "y"], to: ["shake", "ice"] },
    { from: ["shake", "next"], to: ["serve", "in"] },
    { from: ["cup", "fill_ml"], to: ["show", "in"] },
  ],
  groups: [
    { id: "pour", kind: "visual", label: "Pour Base", nodes: ["pour-1", "pour-2"] },
    { id: "mix", kind: "subsystem", label: "Shake & Chill", nodes: ["shake", "ice"] },
    { id: "s1", kind: "story", label: "Story", nodes: ["serve"] },
    { id: "s2", kind: "story", label: "Story", nodes: [], parent: "mix" },
  ],
};

test("the whole flow: a subsystem is one block, ports come from the wires, step wires known by their port", () => {
  const l = previewLayout(g);
  assert.deepEqual(
    l.plates.map((p) => p.id),
    ["start-1", "pour-1", "pour-2", "mix", "s1", "cup", "show"],
  );
  const mix = l.plates.find((p) => p.id === "mix")!;
  assert.deepEqual([mix.group, mix.label, mix.ins, mix.outs], ["subsystem", "Shake & Chill", ["in"], ["next"]]); // `ice` is inside it: no port
  assert.deepEqual(
    [l.plates.find((p) => p.id === "s1")!.group, l.plates.find((p) => p.id === "s1")!.label],
    ["story", "Story"],
  );
  assert.deepEqual(
    l.wires.map((w) => `${w.from.join(".")}>${w.to.join(".")}${w.step ? " step" : ""}`),
    [
      "start-1.next>pour-1.in step",
      "pour-1.next>pour-2.in step",
      "pour-2.next>mix.in step",
      "mix.next>s1.in step",
      "cup.fill_ml>show.in",
    ],
  );
  assert.deepEqual(l.frames, [{ id: "pour", label: "Pour Base", plates: ["pour-1", "pour-2"] }]);
  assert.deepEqual(l.stubs, []);
});

test("a plate is the kit's cell, as tall as its ports need, 16px apart round its middle", () => {
  const l = previewLayout({
    nodes: [
      { id: "a", type: "t" },
      { id: "b", type: "t" },
    ],
    edges: ["u", "v", "w", "x"].map((p) => ({
      from: ["a", "y"] as [string, string],
      to: ["b", p] as [string, string],
    })),
  });
  assert.deepEqual(
    l.plates.map((p) => [p.w, p.h]),
    [
      [64, 56],
      [64, 72],
    ],
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((i) => portFromMiddle(i, 4)),
    [-24, -8, 8, 24],
  );
  assert.equal(portFromMiddle(1, 4) - portFromMiddle(0, 4), PORT_PITCH);
  assert.equal(portFromMiddle(0, 1), 0);
});

test("a part: only its blocks, its own subsystem opened, wires to the rest as stubs naming the block", () => {
  const mix = previewLayout(g, g.groups![1]);
  assert.deepEqual(
    mix.plates.map((p) => p.id),
    ["shake", "ice"],
  );
  assert.deepEqual(
    mix.wires.map((w) => `${w.from.join(".")}>${w.to.join(".")}`),
    ["ice.y>shake.ice"],
  );
  assert.deepEqual(mix.stubs, [
    { at: ["shake", "in"], out: false, other: "pour-2.next" },
    { at: ["shake", "next"], out: true, other: "Story.in" },
  ]);
  const pour = previewLayout(g, g.groups![0]);
  assert.deepEqual(
    pour.plates.map((p) => p.id),
    ["pour-1", "pour-2"],
  );
  // the block outside a subsystem is named by the subsystem
  assert.deepEqual(
    pour.stubs.map((s) => s.other),
    ["start-1.next", "Shake & Chill.in"],
  );
  assert.deepEqual(pour.frames, []);
});

test("a starter flow without places still draws: in rows", () => {
  const l = previewLayout({ nodes: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, type: "t" })), edges: [] });
  assert.deepEqual(l.plates.map((p) => [p.x, p.y]).slice(5, 7), [
    [800, 0],
    [0, 120],
  ]);
});

test("plates grow to read their names but never into a neighbour", () => {
  const far = [
    { x: 0, y: 0, w: 64, h: 56 },
    { x: 400, y: 0, w: 64, h: 56 },
  ];
  assert.equal(plateScale(far, 0.5), 0.85);
  assert.equal(
    plateScale(
      [
        { x: 0, y: 0, w: 64, h: 56 },
        { x: 70, y: 0, w: 64, h: 56 },
      ],
      0.5,
    ),
    0.5,
    "never under the flow's own scale",
  );
});

/** The points a path goes through, its corners counted as sharp: M, L and Q as pairs, and the H, V, h and v of the
 *  short forms. */
function pathPoints(d: string): [number, number][] {
  let [x, y] = [0, 0];
  return [...d.matchAll(/([MLQHVhv ])\s*(-?[\d.]+)(?:[ ,](-?[\d.]+))?/g)].map(([, c, a, b]) => {
    if (b !== undefined) [x, y] = [Number(a), Number(b)];
    else if (c === "H") x = Number(a);
    else if (c === "V") y = Number(a);
    else if (c === "h") x += Number(a);
    else y += Number(a);
    return [x, y];
  });
}

/** The names under the plates of a drawn SVG that a wire crosses: a name's box as its letters take it, half its size a
 *  letter. */
function crossedNames(svg: string): string[] {
  const names = [
    ...svg.matchAll(/class="fp-svg-cap" x="([^"]+)" y="([^"]+)"[^>]*? font-size="([^"]+)"[^>]*>([^<]+)</g),
  ];
  const wires = [...svg.matchAll(/class="fp-svg-wire[^"]*"><path d="([^"]+)"/g)].map(([, d]) => pathPoints(d));
  assert.ok(names.length && wires.length && wires.every((w) => w.length > 1), "the names and wires were read");
  return names
    .filter(([, x, y, size, name]) => {
      const half = 0.25 * Number(size) * name.length;
      const [left, right, top, bottom] = [
        Number(x) - half,
        Number(x) + half,
        Number(y) - 0.7 * Number(size),
        Number(y),
      ];
      return wires.some((points) =>
        points.slice(1).some(([bx, by], i) => {
          const [ax, ay] = points[i];
          const across = Math.max(ax, bx) > left && Math.min(ax, bx) < right;
          return across && Math.max(ay, by) > top && Math.min(ay, by) < bottom;
        }),
      );
    })
    .map(([, , , , name]) => name);
}

/** A block and the ports it is wired at, at a place. */
const at = (id: string, type: string, x: number, y: number) => ({ id, type, pos: [x, y] as [number, number] });
const wired = (...wires: string[]) =>
  wires.map((w) => {
    const [from, to] = w.split(">").map((end) => end.split(".") as [string, string]);
    return { from, to };
  });

// a balance loop: a mux feeds back under the blocks, and graphs behind it read what it reads
const BALANCE: FlowFileGraph = {
  nodes: [
    at("push", "step", 0, 160),
    at("force", "sum", 180, 40),
    at("pendulum", "pendulum", 420, 0),
    at("graph-F", "graph", 420, 170),
    at("state", "mux", 660, -20),
    at("gain-K", "variable", 660, -140),
    at("feedback", "multiply", 900, -60),
    at("sign", "gain", 1080, -60),
    at("graph-theta", "graph", 900, 60),
    at("graph-x", "graph", 900, 170),
  ],
  edges: wired(
    "push.y>force.a",
    "force.y>pendulum.F",
    "force.y>graph-F.in",
    ...["theta", "v", "w", "x"].map((p) => `pendulum.${p}>state.${p}`),
    "gain-K.y>feedback.a",
    "state.y>feedback.b",
    "feedback.y>sign.u",
    "sign.y>force.b",
    "pendulum.theta>graph-theta.in",
    "pendulum.x>graph-x.in",
  ),
};

// wires back out of and into blocks whose names are far wider than their plates
const LONG_NAMES: FlowFileGraph = {
  nodes: [
    at("error_of_the_left_wheel", "sum", 0, 0),
    at("speed_controller_of_the_left_wheel", "gain", 240, 0),
    at("motor", "transfer_fn", 480, 0),
  ],
  edges: wired(
    "error_of_the_left_wheel.y>speed_controller_of_the_left_wheel.u",
    "speed_controller_of_the_left_wheel.y>motor.u",
    "speed_controller_of_the_left_wheel.y>speed_controller_of_the_left_wheel.state",
    "motor.y>error_of_the_left_wheel.b",
  ),
};

test("no wire crosses the box of a name, whatever width the flow is drawn at", () => {
  for (const [what, graph] of Object.entries({ BALANCE, LONG_NAMES }))
    for (const width of [420, 640, 900, 4000])
      assert.deepEqual(crossedNames(flowPreviewSvg(graph, { width, maxHeight: 4000 })), [], `${what} at ${width}`);
});

test("the drawing: plates by id and type, ports, step wires with arrows, a frame, stubs; a subsystem from outside", async () => {
  mkdirSync("node_modules/.cache", { recursive: true }); // under node_modules, not /tmp (a shared tmpfs)
  const dir = mkdtempSync(resolve("node_modules/.cache/flow-preview-"));
  try {
    await build({
      entryPoints: ["src/canvas/FlowPreview.tsx"],
      bundle: true,
      format: "esm",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      packages: "external",
    });
    const { FlowPreview, SubsystemPlate } = await import(pathToFileURL(join(dir, "FlowPreview.js")).href);
    const html = renderToStaticMarkup(createElement(FlowPreview, { graph: g }));
    assert.deepEqual(
      [...html.matchAll(/class="fp-block[^"]*"[^>]*aria-label="([^"]+)"/g)]
        .map((m) => m[1].replace("&amp;", "&"))
        .sort(),
      [
        "Shake & Chill: subsystem",
        "Story: story",
        "cup: cup_sensor",
        "pour-1: dispense",
        "pour-2: dispense",
        "show: display",
        "start-1: start",
      ],
    );
    assert.equal(html.match(/<g class="fp-step">/g)?.length, 4, "the step wires drawn as steps");
    assert.equal(html.match(/class="fp-arrow"/g)?.length, 4);
    assert.equal(html.match(/class="fp-port fp-in"/g)?.length, 5);
    assert.equal(html.match(/class="fp-port fp-out"/g)?.length, 5);
    assert.match(html, /class="fp-frame"[^>]*><span>Pour Base<\/span>/);
    assert.match(html, /<b>cup_<br\/>sensor<\/b>/, "a long type breaks after its underscores");
    assert.match(html, /aria-label="Zoom in"/);
    assert.equal(
      html.match(/class="fp-block[^"]*" role="group"[^>]*aria-label=/g)?.length,
      7,
      "a screen reader names each plate",
    );
    assert.equal(
      renderToStaticMarkup(createElement(FlowPreview, { graph: { nodes: [], edges: [] }, empty: "Nothing to draw" })),
      "Nothing to draw",
    );
    const part = renderToStaticMarkup(createElement(FlowPreview, { graph: g, scope: g.groups![1] }));
    assert.deepEqual(
      [...part.matchAll(/class="fp-stub fp-(in|out)"[^>]*>([^<]+)</g)].map((m) => `${m[1]} ${m[2]}`),
      ["in pour-2.next", "out Story.in"],
    );
    const plate = renderToStaticMarkup(
      createElement(SubsystemPlate, { label: "PID", kind: "subsystem", ins: ["error"], outs: ["Out 1"] }),
    );
    assert.equal(
      plate,
      '<div class="fp-subsystem" role="group" aria-label="PID: subsystem"><ul class="fp-subsystem-ports fp-in"><li>error</li></ul><div class="fp-subsystem-plate"><b>PID</b><small>subsystem</small></div><ul class="fp-subsystem-ports fp-out"><li>Out 1</li></ul></div>',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("as one SVG (no DOM): the same plates, ports, wires, frame and stubs at FlowPreview's places; names escaped", async () => {
  const svg = flowPreviewSvg(g, { label: "mix.psf" });
  assert.match(
    svg,
    /^<svg class="fp-svg" xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 640 \d+"[^>]*aria-label="mix.psf">/,
  );
  assert.equal(svg.match(/class="fp-svg-block/g)?.length, 7);
  assert.equal(svg.match(/class="fp-svg-wire fp-step"/g)?.length, 4);
  assert.equal(svg.match(/class="fp-arrow"/g)?.length, 4);
  assert.equal(svg.match(/class="fp-svg-port fp-in"/g)?.length, 5);
  assert.equal(svg.match(/class="fp-svg-port fp-out"/g)?.length, 5);
  assert.match(svg, /<tspan[^>]*>cup_<\/tspan><tspan[^>]*>sensor<\/tspan>/, "a long type breaks after its underscores");
  assert.match(svg, /aria-label="Shake &amp; Chill: subsystem"/);
  assert.match(svg, /<text[^>]*>Pour Base<\/text>/);
  assert.doesNotMatch(svg, /#[0-9a-f]{3,8}\b|rgb\(/i, "currentColor and the kit's classes, never a raw colour");
  // where FlowPreview puts each plate, the SVG puts its rectangle
  const d = previewDrawing(previewLayout(g), 640, 360)!;
  const r = (v: number) => String(Math.round(v * 100) / 100);
  for (const p of d.plates)
    assert.ok(svg.includes(`x="${r(p.left)}" y="${r(p.top)}" width="${r(p.w)}" height="${r(p.h)}"`), p.plate.id);
  mkdirSync("node_modules/.cache", { recursive: true });
  const dir = mkdtempSync(resolve("node_modules/.cache/flow-preview-svg-"));
  try {
    await build({
      entryPoints: ["src/canvas/FlowPreview.tsx"],
      bundle: true,
      format: "esm",
      outdir: dir,
      jsx: "automatic",
      logLevel: "silent",
      packages: "external",
    });
    const { FlowPreview } = await import(pathToFileURL(join(dir, "FlowPreview.js")).href);
    const html = renderToStaticMarkup(createElement(FlowPreview, { graph: g }));
    for (const p of d.plates) assert.ok(html.includes(`left:${p.left}px;top:${p.top}px;width:${p.w}px`), p.plate.id);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // a part: dashed stubs named; a name from the file can't make markup
  const part = flowPreviewSvg(g, { scope: g.groups![1] });
  assert.deepEqual(
    [...part.matchAll(/text-anchor="(start|end)"[^>]*>([^<]+)</g)].map((m) => `${m[1]} ${m[2]}`),
    ["end pour-2.next", "start Story.in"],
  );
  const evil = flowPreviewSvg({ nodes: [{ id: "<script>", type: 'a"b' }], edges: [] });
  assert.doesNotMatch(evil, /<script>|a"b/);
  assert.equal(flowPreviewSvg({ nodes: [], edges: [] }), "");
});

test("./flowpreview draws without React Flow in the bundle", async () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.exports["./flowpreview"].default, "./src/canvas/preview.ts");
  const out = await build({
    entryPoints: ["src/canvas/preview.ts"],
    bundle: true,
    format: "esm",
    write: false,
    metafile: true,
    logLevel: "silent",
    jsx: "automatic",
    external: ["react", "react-dom", "react/jsx-runtime"],
  });
  const inputs = Object.keys(out.metafile!.inputs);
  assert.ok(inputs.some((f) => f.endsWith("FlowPreview.tsx")));
  assert.deepEqual(
    inputs.filter((f) => f.includes("xyflow")),
    [],
  );
});

test("a block's own ports from a catalogue: drawn in order with no wire on them, and a wired port not listed added", () => {
  const own = { pid: { ins: ["r", "y", "reset"], outs: ["u"] } } as Record<string, { ins: string[]; outs: string[] }>;
  const ports = (n: { type: string }) => own[n.type];
  const alone: FlowFileGraph = { nodes: [{ id: "PID", type: "pid" }], edges: [] };
  assert.deepEqual(
    previewLayout(alone).plates.map((p) => [p.ins, p.outs]),
    [[[], []]],
    "without a catalogue a lone block has no ports",
  );
  const [p] = previewLayout(alone, undefined, ports).plates;
  assert.deepEqual([p.ins, p.outs, p.h], [["r", "y", "reset"], ["u"], sideLength(3, CELL.h)]);
  const svg = flowPreviewSvg(alone, { ports, label: "PID" });
  assert.equal(svg.match(/class="fp-svg-port fp-in"/g)?.length, 3);
  assert.equal(svg.match(/class="fp-svg-port fp-out"/g)?.length, 1);
  const wired: FlowFileGraph = {
    nodes: [
      { id: "a", type: "pid", pos: [0, 0] },
      { id: "b", type: "gain", pos: [300, 0] },
    ],
    edges: [{ from: ["a", "extra"], to: ["b", "u"] }],
  };
  const l = previewLayout(wired, undefined, ports);
  assert.deepEqual(
    l.plates.map((x) => [x.ins, x.outs]),
    [
      [
        ["r", "y", "reset"],
        ["u", "extra"],
      ],
      [["u"], []],
    ],
  );
});

// as Simplicial saves a flow with a subsystem linked from a .pss: the group alone, and the wires to its port blocks
const LINKED: FlowFileGraph = {
  nodes: [
    { id: "reference", type: "step", pos: [0, 0] },
    { id: "plant", type: "motor", pos: [480, 0] },
  ],
  edges: [
    { from: ["reference", "y"], to: ["controller/setpoint", "u"] },
    { from: ["plant", "speed"], to: ["controller/speed", "u"] },
    { from: ["controller/voltage", "y"], to: ["plant", "u"] },
  ],
  groups: [
    {
      id: "controller",
      kind: "subsystem",
      label: "Speed controller",
      nodes: [],
      pos: [240, 0],
      source: { path: "speed-controller.pss" },
    },
  ],
};

test("a subsystem linked from a .pss is one block at its place, with its wires", () => {
  const l = previewLayout(LINKED);
  const sub = l.plates.find((p) => p.id === "controller")!;
  assert.deepEqual(
    [sub.label, sub.group, sub.x, sub.y, sub.ins, sub.outs],
    ["Speed controller", "subsystem", 240, 0, ["setpoint", "speed"], ["voltage"]],
  );
  assert.equal(l.wires.length, 3);
  assert.equal(flowPreviewSvg(LINKED).match(/class="fp-svg-wire/g)?.length, 3);
});

// two sources outside feeding three blocks each, and one output of the part going to two blocks outside
const TIGHT: FlowFileGraph = {
  nodes: [
    { id: "u", type: "constant", pos: [0, 0] },
    { id: "v", type: "constant", pos: [0, 200] },
    { id: "a", type: "sum", pos: [200, 0] },
    { id: "b", type: "sum", pos: [200, 80] },
    { id: "c", type: "sum", pos: [200, 160] },
    { id: "out", type: "gain", pos: [2400, 80] },
    { id: "log", type: "scope", pos: [2600, 0] },
    { id: "plot", type: "scope", pos: [2600, 160] },
  ],
  edges: [
    ...["a", "b", "c"].flatMap((id) => [
      { from: ["u", "y"] as [string, string], to: [id, "p"] as [string, string] },
      { from: ["v", "y"] as [string, string], to: [id, "q"] as [string, string] },
    ]),
    { from: ["out", "y"], to: ["log", "u"] },
    { from: ["out", "y"], to: ["plot", "u"] },
  ],
  groups: [{ id: "part", kind: "subsystem", label: "Part", nodes: ["a", "b", "c", "out"] }],
};

test("a part's names from outside: a shared one once, and none over another at any zoom", () => {
  const l = previewLayout(TIGHT, TIGHT.groups![0]);
  assert.equal(l.stubs.length, 8, "a wire each");
  for (const [width, zoom] of [
    [480, 1],
    [640, 1],
    [640, 2],
    [960, 8],
  ]) {
    const d = previewDrawing(l, width, 360, zoom)!;
    assert.deepEqual(d.stubs.map((s) => s.other).sort(), ["log.u", "plot.u", "u.y", "v.y"]);
    // one column's names stand a name's height apart
    for (const a of d.stubs)
      for (const b of d.stubs)
        if (a !== b && a.out === b.out) assert.ok(Math.abs(a.y - b.y) >= 11.9, `${a.other} and ${b.other} at ${width}`);
    for (const s of d.stubs) assert.ok(s.y >= 6 && s.y <= d.h - 6, `${s.other} is on the sheet`);
  }
  // the name of three wires: each leaves its port, what they share is drawn once
  const u = previewDrawing(l, 640, 360)!.stubs.find((s) => s.other === "u.y")!;
  assert.equal(u.d.match(/M/g)?.length, 5, "three ways out of the ports, one up or down, one to the name");
  assert.equal(u.d.match(/V/g)?.length, 1);
});

test("a name whose port has room stays at it, on a straight dashed way", () => {
  const d = previewDrawing(previewLayout(g, g.groups![1]), 640, 360)!;
  for (const s of d.stubs) assert.match(s.d, /^M[\d.]+ [\d.]+[hH][\d.]+$/, s.other);
});

test("as SVG, the names lie over the plates, as FlowPreview has them", () => {
  const svg = flowPreviewSvg(TIGHT, { scope: TIGHT.groups![0] });
  assert.ok(svg.indexOf(">u.y</text>") > svg.lastIndexOf('class="fp-svg-plate"'));
});
