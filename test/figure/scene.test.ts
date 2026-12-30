// src/figure/scene.ts without a browser: real JulixPlot figures (test/fixtures/figures/, drawn by scenes.jl there)
// unpacked as a page gets them. Each is checked for what it shows, and against a snapshot of the whole
// unpacked scene, so a change to the unpacker that changes what it makes shows here. UPDATE_SCENES=1 rewrites the
// snapshots (after a change that means to).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  axis2dToPlotProps,
  axis3ToSceneData,
  type FigureScene,
  type SceneAxis2D,
  unpackScene,
} from "../../src/figure/index.ts";

const DIR = path.join(import.meta.dirname, "../fixtures/figures");

/** A figure's file: `{scene, buffers}`. */
function read(name: string): FigureScene {
  const json = JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), "utf8"));
  const bin = json.buffers ? atob(json.buffers) : "";
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return unpackScene(json.scene ?? {}, bytes);
}

/** The scene as plain JSON: typed arrays as lists. */
const plain = (v: unknown) =>
  JSON.parse(JSON.stringify(v, (_k, x) => (ArrayBuffer.isView(x) ? Array.from(x as Float32Array) : x)));

const blocks = (s: FigureScene) => s.layout.items.map((i) => i.block);
const axes2d = (s: FigureScene) => blocks(s).filter((b): b is SceneAxis2D => b.kind === "axis");

for (const name of ["lines", "bars", "fields", "surface"]) {
  test(`${name}.json unpacks as it did (its snapshot)`, () => {
    const got = plain(read(name)),
      file = path.join(DIR, `${name}.unpacked.json`);
    if (process.env.UPDATE_SCENES) fs.writeFileSync(file, `${JSON.stringify(got, null, 1)}\n`);
    assert.deepEqual(got, JSON.parse(fs.readFileSync(file, "utf8")));
  });
}

test("a 2D axis: its plots in order, each with its own data, and the axis's labels", () => {
  const s = read("lines");
  assert.deepEqual([s.width, s.height], [400, 300]);
  const [ax] = axes2d(s);
  assert.equal(ax.title, "lines");
  assert.deepEqual(
    ax.plots.map((p) => p.kind),
    ["lines", "scatter", "stairs", "scatterlines", "stem", "linesegments"],
  );
  const lines = ax.plots[0] as unknown as { x: Float32Array; y: Float32Array; label: string };
  assert.deepEqual(Array.from(lines.x), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(Array.from(lines.y), [0, 1, 4, 9, 16, 25]);
  assert.equal(lines.label, "lines");
  const { layers, axes } = axis2dToPlotProps(ax);
  assert.equal(layers.length, 6);
  assert.ok(axes, "the plot's axes");
});

test("a legend only where the script asks for one, as in Makie: a line's label alone makes none", () => {
  const [ax] = axes2d(read("lines"));
  assert.equal(axis2dToPlotProps(ax).axes.legend?.show, true, "axislegend(ax) asked");
  // no axislegend: the labels wait for a Legend beside the plot, or for nothing
  assert.deepEqual(axis2dToPlotProps({ ...ax, legends: [] }).axes.legend, { show: false });
});

test("a figure's text is shown as written; only what the scene names as TeX is typeset, as in Makie", () => {
  const [ax] = axes2d(read("lines"));
  const named = { ...ax, title: "x_dot", xlabel: "T_ref [K]", ylabel: "$\\dot\\theta$" };
  const typeset = { "$\\dot\\theta$": "latex" as const };
  const { axes } = axis2dToPlotProps(named, undefined, typeset);
  assert.deepEqual(
    [axes.title, axes.xlabel, axes.ylabel, axes.legend].map((t) => t?.interpreter),
    ["none", "none", "latex", "none"],
  );
  // an older JulixPlot names nothing: TeX throughout, as before
  assert.equal(axis2dToPlotProps(named).axes.xlabel?.interpreter, "tex");
  const { scene } = JSON.parse(fs.readFileSync(path.join(DIR, "lines.json"), "utf8"));
  assert.deepEqual(unpackScene({ ...scene, typeset }).typeset, typeset);
});

test("bars, bands, lines across the axis, text and an annotation", () => {
  const kinds = axes2d(read("bars"))[0].plots.map((p) => p.kind);
  for (const k of [
    "barplot",
    "hist",
    "errorbars",
    "band",
    "hlines",
    "vlines",
    "ablines",
    "poly",
    "text",
    "area",
    "series",
    "annotation",
  ])
    assert.ok(kinds.includes(k as never), `${k} in ${kinds}`);
});

test("fields: a heatmap with its grid and colours, contours, and its colorbar", () => {
  const s = read("fields");
  assert.ok(blocks(s).some((b) => b.kind === "colorbar"));
  const plots = axes2d(s).flatMap((a) => a.plots);
  const hm = plots.find((p) => p.kind === "heatmap") as Extract<SceneAxis2D["plots"][number], { kind: "heatmap" }>;
  assert.deepEqual([hm.nx, hm.ny, hm.z.length], [4, 3, 12]);
  assert.equal(hm.xe.length, 5, "a cell's edges: one more than its cells");
  assert.ok(plots.some((p) => p.kind === "contour") && plots.some((p) => p.kind === "contourf"));
});

test("a 3D axis: its surface and points read from the figure's buffers", () => {
  const s = read("surface");
  const ax = blocks(s).find((b) => b.kind === "axis3");
  assert.ok(ax && ax.kind === "axis3");
  assert.deepEqual(
    ax.plots.map((p) => p.kind),
    ["surface", "scatter"],
  );
  const { layers, labels } = axis3ToSceneData(ax, true, { ink: "#262626", grid: "#d9d9d9" });
  assert.ok(layers.length >= 2, "the surface and the points, with the box and grid around them");
  assert.ok(labels.length > 0, "the axes' tick labels");
});

test("an unknown plot kind is left out, not drawn wrong", () => {
  const s = unpackScene({
    width: 100,
    height: 100,
    layout: {
      kind: "grid",
      items: [
        {
          row: 1,
          col: 1,
          block: {
            kind: "axis",
            plots: [{ kind: "nope" }, { kind: "toString" }, { kind: "lines", x: [0, 1], y: [1, 2] }],
          },
        },
      ],
    },
  });
  assert.deepEqual(
    axes2d(s)[0].plots.map((p) => p.kind),
    ["lines"],
  );
});
