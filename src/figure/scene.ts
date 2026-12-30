// A JulixPlot figure's scene (application/vnd.paperboat.figure+json, paperboat docs/runtime.md "Figures") read into typed
// arrays, and what of it goes to Plot2D (2D axes) and SceneView (3D axes; Julia's Z is up). Type-only imports of the
// kit's own, so the unit tests run directly in Node.
import type { Interpreter, PlotAxes, PlotLegendEntry, Plot2DLayer, PlotText } from "../plot/index.ts";
import type { SceneLabel, ScenePlotLayer } from "../stage/index.ts";

export type BufRef = {
  buf: true;
  dtype: "f32" | "u32" | "u8";
  offset: number;
  length: number;
};

export type SceneTrack = {
  kind: "fixed" | "relative" | "auto" | "fr";
  value: number;
};

export type SceneLegendItem = {
  label: string;
  line?: { color: string; linestyle?: string; linewidth?: number };
  marker?: { shape: string; color: string; size?: number; strokecolor?: string; strokewidth?: number };
  patch?: { color: string; strokecolor?: string; strokewidth?: number };
};

export type SceneLegend = {
  kind?: "legend";
  title: string;
  position: string;
  orientation: string;
  framevisible: boolean;
  backgroundcolor: string;
  framecolor: string;
  entries: SceneLegendItem[];
};

export type SceneColorbar = {
  kind: "colorbar";
  label: string;
  limits: [number, number];
  colormap: [number, number, number][];
  ticks: number[];
  ticklabels: string[];
  levels: number[] | null;
  vertical: boolean;
  flipaxis: boolean;
};

export type SceneLabelBlock = {
  kind: "label";
  text: string;
  fontsize: number;
  bold: boolean;
  color: string;
  rotation: number;
};

export type ScenePlot3D =
  | {
      kind: "surface";
      label: string;
      positions: Float32Array;
      indices: Uint32Array;
      nx: number;
      ny: number;
      alpha: number;
      strokewidth: number;
      strokecolor: string;
      shading: string;
      color?: string;
      values?: Float32Array;
      colorrange?: [number, number];
      colormap?: [number, number, number][];
    }
  | {
      kind: "wireframe";
      label: string;
      positions: Float32Array;
      indices: Uint32Array;
      color: string;
      linewidth: number;
    }
  | {
      kind: "mesh";
      label: string;
      positions: Float32Array;
      indices: Uint32Array;
      alpha: number;
      strokewidth: number;
      strokecolor: string;
      shading: string;
      color?: string;
      values?: Float32Array;
      colorrange?: [number, number];
      colormap?: [number, number, number][];
      vertexcolors?: Float32Array;
    }
  | {
      kind: "lines" | "scatter" | "scatterlines" | "linesegments" | "stem";
      label: string;
      positions: Float32Array;
      vertexcolors?: Float32Array;
      color: string;
      linewidth?: number;
      markersize?: number;
      marker?: string;
      offset?: number;
    };

export type SceneAxis2D = {
  kind: "axis";
  index: number;
  title: string;
  subtitle: string;
  titlealign: string;
  xlabel: string;
  ylabel: string;
  limits: [number, number, number, number];
  xscale: string;
  yscale: string;
  xreversed: boolean;
  yreversed: boolean;
  yaxisposition: "left" | "right";
  xaxisposition: "bottom" | "top";
  backgroundcolor: string;
  xgridvisible: boolean;
  ygridvisible: boolean;
  xticksvisible: boolean;
  yticksvisible: boolean;
  xticklabelsvisible: boolean;
  yticklabelsvisible: boolean;
  xticks: number[];
  xticklabels: string[];
  yticks: number[];
  yticklabels: string[];
  topspinevisible: boolean;
  rightspinevisible: boolean;
  leftspinevisible: boolean;
  bottomspinevisible: boolean;
  linkX: number | null;
  linkY: number | null;
  aspect: string | number | null;
  legends: SceneLegend[];
  plots: Plot2DLayer[];
};

export type SceneAxis3D = {
  kind: "axis3";
  index: number;
  title: string;
  xlabel: string;
  ylabel: string;
  zlabel: string;
  limits: [number, number, number, number, number, number];
  half: [number, number, number];
  azimuth: number;
  elevation: number;
  perspectiveness: number;
  backgroundcolor: string;
  xticks: number[];
  xticklabels: string[];
  yticks: number[];
  yticklabels: string[];
  zticks: number[];
  zticklabels: string[];
  xgridvisible: boolean;
  ygridvisible: boolean;
  zgridvisible: boolean;
  legends: SceneLegend[];
  plots: ScenePlot3D[];
};

export type SceneBlock = SceneGridBlock | SceneAxis2D | SceneAxis3D | SceneColorbar | SceneLabelBlock | SceneLegend;

export type SceneLayoutItem = {
  row: number;
  rowEnd: number;
  col: number;
  colEnd: number;
  block: SceneBlock;
};

export type SceneGridBlock = {
  kind: "grid";
  nrows: number;
  ncols: number;
  colgap: number;
  rowgap: number;
  cols: SceneTrack[];
  rows: SceneTrack[];
  items: SceneLayoutItem[];
};

export type FigureScene = {
  id: string;
  title: string;
  width: number;
  height: number;
  background: string;
  layout: SceneGridBlock;
  typeset?: Typeset;
};

const isBufRef = (v: unknown): v is BufRef => typeof v === "object" && v !== null && (v as BufRef).buf === true;

function readF32(v: unknown, bytes?: Uint8Array): Float32Array {
  if (isBufRef(v)) {
    if (!bytes || v.length <= 0) return new Float32Array(0);
    const byteOff = bytes.byteOffset + v.offset;
    if (byteOff % 4 === 0 && v.offset + v.length * 4 <= bytes.byteLength) {
      return new Float32Array(bytes.buffer, byteOff, v.length);
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = dv.getFloat32(v.offset + i * 4, true);
    return out;
  }
  if (Array.isArray(v)) {
    const out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) {
      const val = v[i];
      out[i] = val === null || val === undefined ? NaN : Number(val);
    }
    return out;
  }
  return new Float32Array(0);
}

function readU32(v: unknown, bytes?: Uint8Array): Uint32Array {
  if (isBufRef(v)) {
    if (!bytes || v.length <= 0) return new Uint32Array(0);
    const byteOff = bytes.byteOffset + v.offset;
    if (byteOff % 4 === 0 && v.offset + v.length * 4 <= bytes.byteLength) {
      return new Uint32Array(bytes.buffer, byteOff, v.length);
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Uint32Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = dv.getUint32(v.offset + i * 4, true);
    return out;
  }
  if (Array.isArray(v)) return new Uint32Array(v.map((n) => Number(n) || 0));
  return new Uint32Array(0);
}

function readU8(v: unknown, bytes?: Uint8Array): Uint8Array {
  if (isBufRef(v)) {
    if (!bytes || v.length <= 0) return new Uint8Array(0);
    return new Uint8Array(bytes.buffer, bytes.byteOffset + v.offset, Math.min(v.length, bytes.byteLength - v.offset));
  }
  if (Array.isArray(v)) return new Uint8Array(v.map((n) => Number(n) || 0));
  return new Uint8Array(0);
}

type RawRec = Record<string, unknown>;

type LineStyle = "solid" | "dashed" | "dotted" | "dashdot";
type Layer<K extends Plot2DLayer["kind"]> = Extract<Plot2DLayer, { kind: K }>;
/** How a plot's arrays are read: inline, or from the figure's buffers. */
type Read = { f32: (v: unknown) => Float32Array; u8: (v: unknown) => Uint8Array };

const num = (v: unknown) => (v !== undefined ? Number(v) : undefined);
const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const style = (v: unknown) => v as LineStyle | undefined;
/** One colour, or one per point. */
const colors = (v: unknown) => v as string | readonly string[] | undefined;
const labelOf = (p: RawRec) => String(p.label ?? "");

/** Lines and markers through points: lines, stairs, scatter and scatterlines. */
const points =
  <K extends "lines" | "stairs" | "scatter" | "scatterlines">(kind: K) =>
  (p: RawRec, r: Read): Plot2DLayer => ({
    kind,
    label: labelOf(p),
    x: r.f32(p.x),
    y: r.f32(p.y),
    color: str(p.color),
    colors: Array.isArray(p.colors) ? (p.colors as string[]) : undefined,
    linewidth: num(p.linewidth),
    linestyle: style(p.linestyle) ?? "solid",
    marker: str(p.marker),
    markersize: p.markersize as number | readonly number[] | undefined,
    markercolor: p.markercolor as string | readonly string[] | undefined,
    strokecolor: str(p.strokecolor),
    strokewidth: num(p.strokewidth),
  });

/** Bars from x0 to x1 and y0 to y1: barplot and hist. */
const bars =
  <K extends "barplot" | "hist">(kind: K) =>
  (p: RawRec, r: Read): Layer<K> =>
    ({
      kind,
      label: labelOf(p),
      x0: r.f32(p.x0),
      x1: r.f32(p.x1),
      y0: r.f32(p.y0),
      y1: r.f32(p.y1),
      color: colors(p.color),
      strokecolor: str(p.strokecolor),
      strokewidth: num(p.strokewidth),
    }) as Layer<K>;

/** Lines across the axis at values: hlines and vlines. */
const across =
  <K extends "hlines" | "vlines">(kind: K) =>
  (p: RawRec, r: Read): Layer<K> =>
    ({
      kind,
      label: labelOf(p),
      values: r.f32(p.values),
      color: colors(p.color),
      linewidth: num(p.linewidth),
      linestyle: style(p.linestyle),
      min: (p.min as number[]) ?? [],
      max: (p.max as number[]) ?? [],
    }) as Layer<K>;

/** Many lines over one x: series and multiline. */
const series =
  <K extends "series" | "multiline">(kind: K) =>
  (p: RawRec, r: Read): Layer<K> =>
    ({
      kind,
      label: labelOf(p),
      x: r.f32(p.x),
      series: ((p.series as RawRec[]) ?? []).map((s) => ({
        y: r.f32(s.y),
        color: String(s.color ?? "#0072BD"),
        label: String(s.label ?? ""),
      })),
      linewidth: num(p.linewidth),
      linestyle: style(p.linestyle),
      marker: str(p.marker),
      markersize: num(p.markersize),
    }) as Layer<K>;

/** Each 2D plot kind the runtime sends, unpacked as the kit's Plot2D draws it; a kind not here is left out. */
const PLOT2D: Record<string, (p: RawRec, r: Read) => Plot2DLayer> = {
  lines: points("lines"),
  stairs: points("stairs"),
  scatter: points("scatter"),
  scatterlines: points("scatterlines"),
  linesegments: (p, r) => ({
    kind: "linesegments",
    label: labelOf(p),
    x: r.f32(p.x),
    y: r.f32(p.y),
    color: colors(p.color),
    linewidth: num(p.linewidth),
    linestyle: style(p.linestyle),
  }),
  stem: (p, r) => ({
    kind: "stem",
    label: labelOf(p),
    x: r.f32(p.x),
    y: r.f32(p.y),
    baseline: r.f32(p.baseline),
    color: str(p.color),
    stemcolor: colors(p.stemcolor),
    trunkcolor: str(p.trunkcolor),
    stemwidth: num(p.stemwidth),
    stemlinestyle: style(p.stemlinestyle),
    trunkwidth: num(p.trunkwidth),
    trunklinestyle: style(p.trunklinestyle),
    marker: str(p.marker),
    markersize: num(p.markersize),
    strokecolor: str(p.strokecolor),
    strokewidth: num(p.strokewidth),
  }),
  barplot: bars("barplot"),
  hist: bars("hist"),
  errorbars: (p, r) => ({
    kind: "errorbars",
    label: labelOf(p),
    x: r.f32(p.x),
    y: r.f32(p.y),
    low: r.f32(p.low),
    high: r.f32(p.high),
    direction: String(p.direction ?? "y"),
    linewidth: num(p.linewidth),
    whiskerwidth: num(p.whiskerwidth),
    color: colors(p.color),
  }),
  band: (p, r) => ({
    kind: "band",
    label: labelOf(p),
    x: r.f32(p.x),
    lo: r.f32(p.lo),
    hi: r.f32(p.hi),
    color: str(p.color),
  }),
  area: (p, r) => ({
    kind: "area",
    label: labelOf(p),
    x: r.f32(p.x),
    y: r.f32(p.y),
    baseline: Number(p.baseline ?? 0),
    color: str(p.color),
    fillcolor: str(p.fillcolor),
    linewidth: num(p.linewidth),
    linestyle: style(p.linestyle),
  }),
  heatmap: (p, r) => ({
    kind: "heatmap",
    label: labelOf(p),
    xe: r.f32(p.xe),
    ye: r.f32(p.ye),
    nx: Number(p.nx ?? 0),
    ny: Number(p.ny ?? 0),
    z: r.f32(p.z),
    colormap: (p.colormap as readonly (readonly number[])[]) ?? "viridis",
    colorrange: (p.colorrange as [number, number]) ?? [0, 1],
    nancolor: str(p.nancolor) ?? "transparent",
    interpolate: Boolean(p.interpolate),
    alpha: Number(p.alpha ?? 1),
  }),
  image: (p, r) => ({
    kind: "image",
    label: labelOf(p),
    xe: r.f32(p.xe),
    ye: r.f32(p.ye),
    nx: Number(p.nx ?? 0),
    ny: Number(p.ny ?? 0),
    rgba: r.u8(p.rgba),
    interpolate: Boolean(p.interpolate),
    alpha: Number(p.alpha ?? 1),
  }),
  contour: (p, r) => ({
    kind: "contour",
    label: labelOf(p),
    groups: ((p.groups as RawRec[]) ?? []).map((g) => ({
      level: Number(g.level ?? 0),
      color: String(g.color ?? "#0072BD"),
      coords: r.f32(g.coords),
    })),
    linewidth: num(p.linewidth),
    linestyle: style(p.linestyle),
  }),
  contourf: (p) => ({
    kind: "contourf",
    label: labelOf(p),
    bands: (p.bands as { color: string; polygons: number[][] }[]) ?? [],
  }),
  hlines: across("hlines"),
  vlines: across("vlines"),
  ablines: (p, r) => ({
    kind: "ablines",
    label: labelOf(p),
    a: r.f32(p.a),
    b: r.f32(p.b),
    color: colors(p.color),
    linewidth: num(p.linewidth),
    linestyle: style(p.linestyle),
  }),
  poly: (p, r) => ({
    kind: "poly",
    label: labelOf(p),
    x: r.f32(p.x),
    y: r.f32(p.y),
    color: str(p.color),
    strokecolor: str(p.strokecolor),
    strokewidth: num(p.strokewidth),
  }),
  series: series("series"),
  multiline: series("multiline"),
  text: (p) => ({ kind: "text", label: labelOf(p), items: (p.items as Layer<"text">["items"]) ?? [] }),
  annotation: (p) => ({
    kind: "annotation",
    label: labelOf(p),
    xt: Number(p.xt ?? 0),
    yt: Number(p.yt ?? 0),
    x: Number(p.x ?? 0),
    y: Number(p.y ?? 0),
    text: String(p.text ?? ""),
    color: String(p.color ?? "#262626"),
    fontsize: Number(p.fontsize ?? 11),
    linewidth: Number(p.linewidth ?? 1),
    arrowsize: Number(p.arrowsize ?? 8),
  }),
  mesh2d: (p) => ({
    kind: "mesh2d",
    label: labelOf(p),
    triangles: (p.triangles as Layer<"mesh2d">["triangles"]) ?? [],
    strokecolor: str(p.strokecolor),
    strokewidth: num(p.strokewidth),
  }),
};

function unpackPlot2D(p: RawRec, bytes?: Uint8Array): Plot2DLayer | null {
  const kind = String(p.kind ?? "");
  const unpack = Object.hasOwn(PLOT2D, kind) ? PLOT2D[kind] : undefined; // not Object's own names (toString)
  return unpack ? unpack(p, { f32: (v) => readF32(v, bytes), u8: (v) => readU8(v, bytes) }) : null;
}

function unpackPlot3D(p: RawRec, bytes?: Uint8Array): ScenePlot3D | null {
  const kind = String(p.kind ?? "");
  const label = String(p.label ?? "");
  if (kind === "surface") {
    return {
      kind,
      label,
      positions: readF32(p.positions, bytes),
      indices: readU32(p.indices, bytes),
      nx: Number(p.nx ?? 0),
      ny: Number(p.ny ?? 0),
      alpha: Number(p.alpha ?? 1),
      strokewidth: Number(p.strokewidth ?? 0),
      strokecolor: String(p.strokecolor ?? "transparent"),
      shading: String(p.shading ?? "true"),
      color: typeof p.color === "string" ? p.color : undefined,
      values: p.values !== undefined ? readF32(p.values, bytes) : undefined,
      colorrange: p.colorrange as [number, number] | undefined,
      colormap: p.colormap as [number, number, number][] | undefined,
    };
  }
  if (kind === "wireframe") {
    return {
      kind,
      label,
      positions: readF32(p.positions, bytes),
      indices: readU32(p.indices, bytes),
      color: String(p.color ?? "#262626"),
      linewidth: Number(p.linewidth ?? 1),
    };
  }
  if (kind === "mesh") {
    return {
      kind,
      label,
      positions: readF32(p.positions, bytes),
      indices: readU32(p.indices, bytes),
      alpha: Number(p.alpha ?? 1),
      strokewidth: Number(p.strokewidth ?? 0),
      strokecolor: String(p.strokecolor ?? "transparent"),
      shading: String(p.shading ?? "true"),
      color: typeof p.color === "string" ? p.color : undefined,
      values: p.values !== undefined ? readF32(p.values, bytes) : undefined,
      colorrange: p.colorrange as [number, number] | undefined,
      colormap: p.colormap as [number, number, number][] | undefined,
      vertexcolors: p.vertexcolors !== undefined ? readF32(p.vertexcolors, bytes) : undefined,
    };
  }
  if (kind === "lines" || kind === "scatter" || kind === "scatterlines" || kind === "linesegments" || kind === "stem") {
    return {
      kind,
      label,
      positions: readF32(p.positions, bytes),
      vertexcolors: p.vertexcolors !== undefined ? readF32(p.vertexcolors, bytes) : undefined,
      color: String(p.color ?? "#0072BD"),
      linewidth: p.linewidth !== undefined ? Number(p.linewidth) : undefined,
      markersize: p.markersize !== undefined ? Number(p.markersize) : undefined,
      marker: typeof p.marker === "string" ? p.marker : undefined,
      offset: p.offset !== undefined ? Number(p.offset) : undefined,
    };
  }
  return null;
}

function unpackBlock(raw: RawRec, bytes?: Uint8Array): SceneBlock {
  const kind = String(raw.kind ?? "");
  if (kind === "grid") {
    const items = ((raw.items as RawRec[]) ?? []).map((it) => ({
      row: Number(it.row ?? 1),
      rowEnd: Number(it.rowEnd ?? 2),
      col: Number(it.col ?? 1),
      colEnd: Number(it.colEnd ?? 2),
      block: unpackBlock((it.block as RawRec) ?? {}, bytes),
    }));
    return {
      kind: "grid",
      nrows: Number(raw.nrows ?? 1),
      ncols: Number(raw.ncols ?? 1),
      colgap: Number(raw.colgap ?? 12),
      rowgap: Number(raw.rowgap ?? 12),
      cols: (raw.cols as SceneTrack[]) ?? [{ kind: "fr", value: 1 }],
      rows: (raw.rows as SceneTrack[]) ?? [{ kind: "fr", value: 1 }],
      items,
    };
  }
  if (kind === "axis") {
    const plots: Plot2DLayer[] = [];
    for (const p of (raw.plots as RawRec[]) ?? []) {
      const layer = unpackPlot2D(p, bytes);
      if (layer) plots.push(layer);
    }
    return {
      ...(raw as Omit<SceneAxis2D, "plots">),
      kind: "axis",
      plots,
    };
  }
  if (kind === "axis3") {
    const plots: ScenePlot3D[] = [];
    for (const p of (raw.plots as RawRec[]) ?? []) {
      const layer = unpackPlot3D(p, bytes);
      if (layer) plots.push(layer);
    }
    return {
      ...(raw as Omit<SceneAxis3D, "plots">),
      kind: "axis3",
      plots,
    };
  }
  return raw as unknown as SceneBlock;
}

/** Unpack a JSON `figure.scene` payload + optional little-endian binary frame into typed arrays. */
export function unpackScene(raw: Record<string, unknown>, bytes?: Uint8Array): FigureScene {
  return {
    id: String(raw.id ?? ""),
    title: String(raw.title ?? ""),
    width: Number(raw.width ?? 600),
    height: Number(raw.height ?? 450),
    background: String(raw.background ?? "#ffffff"),
    layout: unpackBlock((raw.layout as RawRec) ?? { kind: "grid" }, bytes) as SceneGridBlock,
    ...(raw.typeset ? { typeset: raw.typeset as Typeset } : {}),
  };
}

/** Which of a scene's strings are TeX, by the string: JulixPlot's `typeset` ("latex" an `L"…"`, "tex" rich text's
 *  scripts). */
export type Typeset = Record<string, "tex" | "latex">;

/** How a string of the figure is read: as written unless the scene names it as TeX, as in Makie. A scene of an older
 *  JulixPlot names nothing and is read as TeX throughout. */
export function interpreterOf(typeset: Typeset | undefined, text: string): Interpreter {
  if (!typeset) return "tex";
  return Object.hasOwn(typeset, text) ? typeset[text] : "none";
}

/** The kit's legend inside a plot reads all its names one way: as TeX if one of them is. */
function legendInterpreter(typeset: Typeset | undefined, lg: SceneLegend): Interpreter {
  const all = lg.entries.map((e) => interpreterOf(typeset, e.label));
  return all.includes("latex") ? "latex" : all.includes("tex") ? "tex" : "none";
}

const scaleOf = (s: string): "linear" | "log" => (s === "log10" || s === "log2" || s === "ln" ? "log" : "linear");

const toPlotLegendEntries = (lg: SceneLegend): PlotLegendEntry[] =>
  lg.entries.map((e) => ({
    label: e.label,
    line: e.line ? { color: e.line.color, linestyle: e.line.linestyle, linewidth: e.line.linewidth } : undefined,
    marker: e.marker
      ? { shape: e.marker.shape, color: e.marker.color, size: e.marker.size, strokecolor: e.marker.strokecolor }
      : undefined,
    patch: e.patch ? { color: e.patch.color, strokecolor: e.patch.strokecolor } : undefined,
  }));

/** Convert one 2D Julia `Axis` (plus optional right-hand overlaid `twinx` `Axis`) into `Plot2D` props. */
export function axis2dToPlotProps(
  ax: SceneAxis2D,
  twinx?: SceneAxis2D,
  typeset?: Typeset,
): { layers: Plot2DLayer[]; axes: PlotAxes } {
  const layers: Plot2DLayer[] = [...ax.plots];
  if (twinx) {
    for (const p of twinx.plots) layers.push({ ...p, secondaryY: true });
  }
  const lg = ax.legends[0] ?? twinx?.legends[0];
  const textOf = (s: string): PlotText | undefined =>
    s ? { text: s, interpreter: interpreterOf(typeset, s) } : undefined;
  const axes: PlotAxes = {
    title: textOf(ax.title),
    subtitle: textOf(ax.subtitle),
    xlabel: textOf(ax.xlabel),
    ylabel: textOf(ax.ylabel),
    ylabel2: twinx ? textOf(twinx.ylabel) : undefined,
    xlim: [ax.limits[0], ax.limits[1]],
    ylim: [ax.limits[2], ax.limits[3]],
    y2lim: twinx ? [twinx.limits[2], twinx.limits[3]] : undefined,
    xscale: scaleOf(ax.xscale),
    yscale: scaleOf(ax.yscale),
    y2scale: twinx ? scaleOf(twinx.yscale) : undefined,
    xreversed: ax.xreversed,
    yreversed: ax.yreversed,
    y2reversed: twinx?.yreversed,
    ySide: ax.yaxisposition,
    xticks: ax.xticks,
    xticklabels: ax.xticklabels,
    yticks: ax.yticks,
    yticklabels: ax.yticklabels,
    y2ticks: twinx?.yticks,
    y2ticklabels: twinx?.yticklabels,
    xgrid: ax.xgridvisible,
    ygrid: ax.ygridvisible,
    topspine: ax.topspinevisible,
    bottomspine: ax.bottomspinevisible,
    leftspine: ax.leftspinevisible,
    rightspine: twinx ? twinx.rightspinevisible : ax.rightspinevisible,
    xticksvisible: ax.xticksvisible,
    yticksvisible: ax.yticksvisible,
    xticklabelsvisible: ax.xticklabelsvisible,
    yticklabelsvisible: ax.yticklabelsvisible,
    background: ax.backgroundcolor !== "transparent" ? ax.backgroundcolor : undefined,
    axis: ax.aspect === "data" ? "equal" : undefined,
    legend: lg
      ? ({
          show: true,
          position: undefined,
          location: lg.position,
          entries: toPlotLegendEntries(lg),
          interpreter: legendInterpreter(typeset, lg),
        } as PlotAxes["legend"] & { location?: string })
      : // as in Makie, only axislegend or a Legend makes one: the plot's own, from the lines' labels, would be a second
        { show: false },
    interpreter: "tex",
  };
  return { layers, axes };
}

/** Room round an axis's box for the numbers and names on its edges, in the box's own units (axis3ToSceneData). */
const LABEL_ROOM = 0.15;

/** Convert Julia `(azimuth, elevation)` spherical camera to Three.js Y-up `eye`/`target`/`fov`/`projection`: far enough
 *  for the whole box and its labels to stand in a frame of this aspect (its width over its height). */
export function axis3CameraFor(
  ax: SceneAxis3D,
  aspect = 1.5,
): {
  fov: number;
  eye: [number, number, number];
  target: [number, number, number];
  projection: "persp" | "iso";
} {
  const [hx, hy, hz] = ax.half;
  const persp = ax.perspectiveness ?? 0.5;
  const fov = persp > 0.05 ? Math.max(22, Math.min(60, Math.round(20 + 35 * persp))) : 40;
  const projection = persp <= 0.05 ? "iso" : "persp";
  const [sa, ca] = [Math.sin(ax.azimuth), Math.cos(ax.azimuth)];
  const [se, ce] = [Math.sin(ax.elevation), Math.cos(ax.elevation)];
  const slope = Math.tan((fov * Math.PI) / 360); // half the frame's height, one unit away
  let dist = Math.max(1.95, Math.hypot(hx, hy, hz) * 2.18);
  for (const x of [-hx - LABEL_ROOM, hx + LABEL_ROOM])
    for (const y of [-hz - LABEL_ROOM, hz + LABEL_ROOM])
      for (const z of [-hy - LABEL_ROOM, hy + LABEL_ROOM]) {
        // the corner as the camera sees it: how far to the side, how far up, how much nearer than the middle
        const side = Math.abs(sa * x + ca * z);
        const up = Math.abs(ce * y - se * (ca * x - sa * z));
        const near = se * y + ce * (ca * x - sa * z);
        dist = Math.max(dist, Math.max(up, side / aspect) / slope + (projection === "persp" ? near : 0));
      }
  return {
    fov,
    eye: [dist * ce * ca, dist * se, -dist * ce * sa],
    target: [0, 0, 0],
    projection,
  };
}

/** Inverse map from Three.js Y-up `(eye, target)` back to Julia `(azimuth, elevation)`. */
export function cameraToAzEl(
  eye: readonly [number, number, number],
  target: readonly [number, number, number] = [0, 0, 0],
): { azimuth: number; elevation: number } {
  const dx = eye[0] - target[0];
  const dy = eye[1] - target[1];
  const dz = eye[2] - target[2];
  const horiz = Math.hypot(dx, -dz);
  const elevation = Math.max(-0.499 * Math.PI, Math.min(0.499 * Math.PI, Math.atan2(dy, Math.max(horiz, 1e-12))));
  const azimuth = Math.atan2(-dz, dx);
  return { azimuth, elevation };
}

function mapXYZToYUp(
  pos: Float32Array,
  limits: readonly [number, number, number, number, number, number],
  half: readonly [number, number, number],
): Float32Array {
  const [x0, x1, y0, y1, z0, z1] = limits;
  const [hx, hy, hz] = half;
  const sx = x1 - x0 || 1;
  const sy = y1 - y0 || 1;
  const sz = z1 - z0 || 1;
  const out = new Float32Array(pos.length);
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const nx = -hx + ((pos[i] - x0) / sx) * (2 * hx);
    const ny = -hy + ((pos[i + 1] - y0) / sy) * (2 * hy);
    const nz = -hz + ((pos[i + 2] - z0) / sz) * (2 * hz);
    out[i] = nx || 0;
    out[i + 1] = nz || 0;
    out[i + 2] = -ny || 0;
  }
  return out;
}

/** Convert a Y-up 3D scene coordinate back to `[x, y, z]` Axis3 data coordinates. */
export function sceneYUpToXYZ(
  point: readonly [number, number, number],
  limits: readonly [number, number, number, number, number, number],
  half: readonly [number, number, number],
): [number, number, number] {
  const [x0, x1, y0, y1, z0, z1] = limits;
  const [hx, hy, hz] = half;
  const sx = x1 - x0 || 1;
  const sy = y1 - y0 || 1;
  const sz = z1 - z0 || 1;
  const nx = point[0];
  const ny = -point[2];
  const nz = point[1];
  return [
    x0 + ((nx + hx) / (2 * hx || 1)) * sx,
    y0 + ((ny + hy) / (2 * hy || 1)) * sy,
    z0 + ((nz + hz) / (2 * hz || 1)) * sz,
  ];
}

/** Build Y-up `ScenePlotLayer[]` + box/grid frame + tick `SceneLabel[]` for a `SceneAxis3D`. */
export function axis3ToSceneData(
  ax: SceneAxis3D,
  gridVisible: boolean,
  paper: { ink: string; grid: string }, // the paper's --paper-ink and --paper-grid (the viewer reads them)
): { layers: ScenePlotLayer[]; labels: SceneLabel[] } {
  const [x0, x1, y0, y1, z0, z1] = ax.limits;
  const [hx, hy, hz] = ax.half;
  const { ink, grid: gridCol } = paper;
  const layers: ScenePlotLayer[] = [];
  const labels: SceneLabel[] = [];

  const normX = (x: number) => -hx + ((x - x0) / (x1 - x0 || 1)) * (2 * hx);
  const normY = (y: number) => -hy + ((y - y0) / (y1 - y0 || 1)) * (2 * hy);
  const normZ = (z: number) => -hz + ((z - z0) / (z1 - z0 || 1)) * (2 * hz);
  const ptYUp = (x: number, y: number, z: number): [number, number, number] => [normX(x), normZ(z), -normY(y)];

  // Outer back wall octant chosen opposite initial eye so ticks & grids frame cleanly.
  // Avoid drawing a 12-edge closed solid wireframe cube across the front of the 3D plot.
  const cam0 = axis3CameraFor(ax);
  const backX = cam0.eye[0] >= 0 ? -hx : hx;
  const backZ = cam0.eye[2] >= 0 ? -hy : hy;
  const frontX = -backX;
  const frontZ = -backZ;

  if (gridVisible) {
    const gverts: number[] = [];
    if (ax.xgridvisible !== false) {
      for (const xt of ax.xticks) {
        const vx = normX(xt);
        gverts.push(vx, -hz, -hy, vx, -hz, hy); // floor
        gverts.push(vx, -hz, backZ, vx, hz, backZ); // Z-normal back wall
      }
    }
    if (ax.ygridvisible !== false) {
      for (const yt of ax.yticks) {
        const vz = -normY(yt);
        gverts.push(-hx, -hz, vz, hx, -hz, vz); // floor
        gverts.push(backX, -hz, vz, backX, hz, vz); // X-normal back wall
      }
    }
    if (ax.zgridvisible !== false) {
      for (const zt of ax.zticks) {
        const vy = normZ(zt);
        gverts.push(backX, vy, -hy, backX, vy, hy);
        gverts.push(-hx, vy, backZ, hx, vy, backZ);
      }
    }
    if (gverts.length > 0) {
      layers.push({
        id: `ax3:${ax.index}:grid`,
        pickable: false,
        kind: "linesegments",
        positions: new Float32Array(gverts),
        color: gridCol,
        alpha: 0.75,
      });
    }
  }

  // Axis tick labels along front-facing bottom & vertical edges
  const offZ = frontZ > 0 ? 0.11 : -0.11;
  const offX = frontX > 0 ? 0.11 : -0.11;
  const maxLabels = 7;
  const xStep = Math.max(1, Math.ceil(ax.xticks.length / maxLabels));
  for (let i = 0; i < ax.xticks.length; i += xStep) {
    const lbl = ax.xticklabels[i];
    if (lbl) labels.push({ text: lbl, pos: [normX(ax.xticks[i]), -hz - 0.06, frontZ + offZ], color: ink, size: 0.085 });
  }
  const yStep = Math.max(1, Math.ceil(ax.yticks.length / maxLabels));
  for (let i = 0; i < ax.yticks.length; i += yStep) {
    const lbl = ax.yticklabels[i];
    if (lbl)
      labels.push({ text: lbl, pos: [frontX + offX, -hz - 0.06, -normY(ax.yticks[i])], color: ink, size: 0.085 });
  }
  const zStep = Math.max(1, Math.ceil(ax.zticks.length / maxLabels));
  for (let i = 0; i < ax.zticks.length; i += zStep) {
    const lbl = ax.zticklabels[i];
    if (lbl)
      labels.push({
        text: lbl,
        pos: [backX + (backX > 0 ? 0.13 : -0.13), normZ(ax.zticks[i]), frontZ],
        color: ink,
        size: 0.085,
      });
  }
  if (ax.xlabel) labels.push({ text: ax.xlabel, pos: [0, -hz - 0.18, frontZ + offZ * 1.9], color: ink, size: 0.1 });
  if (ax.ylabel) labels.push({ text: ax.ylabel, pos: [frontX + offX * 2.1, -hz - 0.18, 0], color: ink, size: 0.1 });
  if (ax.zlabel)
    labels.push({
      text: ax.zlabel,
      pos: [backX + (backX > 0 ? 0.28 : -0.28), 0, frontZ + offZ * 0.4],
      color: ink,
      size: 0.1,
    });

  // Plot data layers transformed into Y-up normalized cube
  ax.plots.forEach((p, idx) => {
    const id = `ax3:${ax.index}:p${idx}`;
    const pos = mapXYZToYUp(p.positions, ax.limits, ax.half);
    if (p.kind === "surface" || p.kind === "mesh") {
      layers.push({
        id,
        kind: p.kind,
        positions: pos,
        indices: p.indices,
        nx: p.kind === "surface" ? p.nx : undefined,
        ny: p.kind === "surface" ? p.ny : undefined,
        values: p.values,
        colorrange: p.colorrange,
        colormap: p.colormap,
        vertexColors: p.kind === "mesh" ? p.vertexcolors : undefined,
        color: p.color,
        alpha: p.alpha,
        shading: p.shading,
        strokewidth: p.strokewidth,
        strokecolor: p.strokecolor,
      });
    } else if (p.kind === "wireframe") {
      layers.push({
        id,
        kind: "linesegments",
        positions: pos,
        indices: p.indices,
        color: p.color,
        linewidth: p.linewidth,
      });
    } else if (p.kind === "lines" || p.kind === "linesegments") {
      layers.push({
        id,
        kind: p.kind === "lines" ? "line" : "linesegments",
        positions: pos,
        vertexColors: p.vertexcolors,
        color: p.color,
        linewidth: p.linewidth,
      });
    } else if (p.kind === "scatter") {
      layers.push({
        id,
        kind: "points",
        positions: pos,
        vertexColors: p.vertexcolors,
        color: p.color,
        size: p.markersize ?? 6,
      });
    } else if (p.kind === "scatterlines") {
      layers.push({
        id: `${id}:l`,
        kind: "line",
        positions: pos,
        vertexColors: p.vertexcolors,
        color: p.color,
        linewidth: p.linewidth,
      });
      layers.push({
        id: `${id}:m`,
        kind: "points",
        positions: pos,
        vertexColors: p.vertexcolors,
        color: p.color,
        size: p.markersize ?? 6,
      });
    } else if (p.kind === "stem") {
      const zOff = p.offset ?? 0;
      const nyOff = normZ(zOff);
      const stalks = new Float32Array((pos.length / 3) * 6);
      for (let i = 0, k = 0; i + 2 < pos.length; i += 3, k += 6) {
        stalks[k] = pos[i];
        stalks[k + 1] = nyOff;
        stalks[k + 2] = pos[i + 2];
        stalks[k + 3] = pos[i];
        stalks[k + 4] = pos[i + 1];
        stalks[k + 5] = pos[i + 2];
      }
      layers.push({
        id: `${id}:s`,
        kind: "linesegments",
        positions: stalks,
        vertexColors: p.vertexcolors,
        color: p.color,
        linewidth: p.linewidth,
      });
      layers.push({
        id: `${id}:m`,
        kind: "points",
        positions: pos,
        vertexColors: p.vertexcolors,
        color: p.color,
        size: p.markersize ?? 6,
      });
    }
    void ptYUp;
  });

  return { layers, labels };
}
