// ResultsPlot's pure half: what it shows and how, tested without a browser. The view (a `[[results.view]]` read in,
// and written out), the axes (one per unit: an axis each, or a lane each), the values at a time, compare (the same
// signal in each file, a difference trace, *bit-identical* by the tables' hashes), the signal picker's tree, and the
// x–y and fft data.
import type { TomlTable, TomlValue } from "../../pbr/manifest.ts";
import { isLive } from "../../results/resultsLive.ts";
import { isRemote, type RemoteResults } from "../../results/resultsRemote.ts";
import type { Results, ResultsSignal } from "../../results/resultsRead.ts";
import { spectrum } from "../../scope/math.ts";
import { MinMax, upperBound } from "../core/thin.ts";
import { plots, type ResultsInput, type Trace, valueAt } from "./traces.ts";
import { conversion, convert, shownUnit } from "./units.ts";

export type Range = [number, number];
export type PlotMode = "time" | "xy" | "fft";
export const MODES: readonly PlotMode[] = ["time", "xy", "fft"];
/** An axis per unit beside the plot, or a lane per unit one above the other (the Scope's rule). */
export type PlotLayout = "axes" | "lanes";

/** What a ResultsPlot shows: a `[[results.view]]` as the plot keeps it. */
export type PlotView = {
  name?: string;
  mode: PlotMode;
  /** The shown signals' ids, in the first file. */
  signals: string[];
  /** Among `signals`, those not drawn. */
  hidden: string[];
  /** The time span; null: the whole run. */
  x: Range | null;
  /** A range per axis, keyed by the axis' unit as shown. */
  y: Record<string, Range>;
  cursors: [number, number] | null;
  /** A signal's display unit, by its id. */
  displayUnits: Record<string, string>;
};

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const range = (v: TomlValue | undefined): Range | null =>
  Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number") ? [v[0] as number, v[1] as number] : null;
const strings = (v: TomlValue | undefined) => (Array.isArray(v) ? v.filter((s) => typeof s === "string") : []);

/** The signals a plot shows first with no view: the first three that plot (the embed's rule). */
export const firstSignals = (r: ResultsInput) =>
  r.signals
    .filter(plots)
    .slice(0, 3)
    .map((s) => s.id);

/** Each signal's `display_unit`, where the file gives one: what a plot shows it in unless told otherwise. `idIn`: what
 * the file calls a signal of the plot, where the two differ. */
export function displayUnitsOf(r: ResultsInput, ids: readonly string[], idIn = (id: string) => id) {
  const out: Record<string, string> = {};
  for (const id of ids) {
    const unit = r.signal(idIn(id))?.displayUnit;
    if (unit) out[id] = unit;
  }
  return out;
}

/** A `[[results.view]]` (or none: the first three signals, the whole run) as the plot's view. Signals the file
 * doesn't have, or that don't plot, are left out; display units default to each signal's `display_unit`. */
export function viewFrom(entry: TomlTable | undefined, r: ResultsInput): PlotView {
  const known = (id: string) => {
    const s = r.signal(id);
    return !!s && plots(s);
  };
  const asked = entry ? strings(entry.signals).filter(known) : [];
  const signals = asked.length ? asked : firstSignals(r);
  const displayUnits = displayUnitsOf(r, signals);
  const du = entry?.display_units;
  if (isTable(du)) for (const [id, u] of Object.entries(du)) if (typeof u === "string") displayUnits[id] = u;
  const y: Record<string, Range> = {};
  if (isTable(entry?.y))
    for (const [unit, v] of Object.entries(entry.y)) {
      const yr = range(v);
      if (yr) y[unit] = yr;
    }
  const mode = MODES.includes(entry?.mode as PlotMode) ? (entry?.mode as PlotMode) : "time";
  const view: PlotView = {
    mode,
    signals,
    hidden: strings(entry?.hidden).filter((id) => signals.includes(id)),
    x: range(entry?.x),
    y,
    cursors: range(entry?.cursors),
    displayUnits,
  };
  if (typeof entry?.name === "string") view.name = entry.name;
  return view;
}

/** The plot's view as a `[[results.view]]`, for the file: only what it holds (no `x` for the whole run). */
export function viewTable(v: PlotView): TomlTable {
  const out: TomlTable = {};
  if (v.name) out.name = v.name;
  out.mode = v.mode;
  out.signals = [...v.signals];
  if (v.x) out.x = [v.x[0], v.x[1]];
  if (Object.keys(v.y).length) out.y = Object.fromEntries(Object.entries(v.y).map(([u, r]) => [u, [r[0], r[1]]]));
  if (v.cursors) out.cursors = [v.cursors[0], v.cursors[1]];
  const du = Object.entries(v.displayUnits).filter(([id]) => v.signals.includes(id));
  if (du.length) out.display_units = Object.fromEntries(du);
  if (v.hidden.length) out.hidden = [...v.hidden];
  return out;
}

/** A trace as drawn: its unit as shown, the conversion to it, its axis, its colour slot and dash. */
export type Drawn = {
  trace: Trace;
  /** Its own, "" without one: also where its axis has another curve's (`axisUnits`). */
  unit: string;
  /** Shown in another unit than it was recorded in. */
  converted?: boolean;
  conv: { scale: number; offset: number };
  /** The uPlot scale it is on: `y`, `y2`… one per unit. */
  scale: string;
  /** Its colour: the shown signal's place (the same in every file). */
  slot: number;
  /** Dashed: a compared file (the first file is solid), or a difference. */
  dash: number[];
  /** A difference trace: the compared file minus the first. */
  diff?: boolean;
};

/** One axis per unit, in the order the units first come. `side` for the axes layout; `lane` for lanes, top first. */
export type Axis = { scale: string; unit: string; side: "left" | "right"; lane: number };

/** The unit of the axis (or lane) each of these curves is on, in their order: its own, but a curve without one (`none`)
 * goes with the others where they all have one and the same, and each is shown in it as recorded: a number without a
 * unit can't be read beside converted ones. */
export function axisUnits(curves: readonly { unit: string; converted?: boolean }[], none = ""): string[] {
  const others = curves.filter((c) => c.unit !== none);
  const shared = others.every((c) => !c.converted && c.unit === others[0].unit) ? others[0]?.unit : undefined;
  return curves.map((c) => (c.unit === none ? (shared ?? none) : c.unit));
}

/** At most this many axes side by side; past it the units take a lane each. */
export const MAX_AXES = 3;

/** The axes of these units: the first on the left, each other on the right (the mockup's A, V), or a lane each (as
 * asked, or when there are more units than `MAX_AXES`). */
export function axesOf(units: readonly string[], asked: PlotLayout): Axis[] {
  const layout = units.length > MAX_AXES ? "lanes" : asked;
  return units.map((unit, i) => ({
    scale: i ? `y${i + 1}` : "y",
    unit,
    side: layout === "axes" && i > 0 ? "right" : "left",
    lane: layout === "lanes" ? i : 0,
  }));
}

/** A compared file's dash: the first file solid, then dashed, then dotted. */
export const dashOf = (file: number): number[] => (file === 0 ? [] : file === 1 ? [6, 4] : [1.5, 3]);

/** A trace's line as an app gives it: its colour's place among the series colours (`--series-1` is 0) and whether it
 * is dashed. */
export type TraceLine = { colour: number; dashed?: boolean };

/** The traces to draw for a view: each shown signal's traces in each file shown (matched by signal id), then each
 * difference asked for; each with its unit as shown and its axis. `idIn`: what a file calls a signal of the view,
 * where not by the view's id. `line`: a trace's line, in place of the signal's colour and the file's dash. */
export function drawnOf(
  traces: readonly Trace[],
  view: PlotView,
  opts: {
    layout?: PlotLayout;
    files?: readonly boolean[];
    differences?: readonly Trace[];
    idIn?: (signal: string, file: number) => string;
    line?: (signal: string, file: number) => TraceLine;
  } = {},
): { drawn: Drawn[]; axes: Axis[] } {
  const hidden = new Set(view.hidden);
  const idIn = opts.idIn ?? ((id: string) => id);
  const out: Omit<Drawn, "scale">[] = [];
  view.signals.forEach((id, slot) => {
    if (hidden.has(id)) return;
    for (const trace of traces) {
      if (trace.signal.id !== idIn(id, trace.file) || opts.files?.[trace.file] === false) continue;
      const unit = shownUnit(trace.unit, view.displayUnits[id]);
      const line = opts.line?.(id, trace.file);
      const dash = line ? (line.dashed ? dashOf(1) : []) : dashOf(trace.file);
      const converted = unit !== trace.unit;
      out.push({ trace, unit, converted, conv: conversion(trace.unit, unit)!, slot: line?.colour ?? slot, dash });
    }
  });
  for (const trace of opts.differences ?? []) {
    const slot = view.signals.findIndex((id) => idIn(id, trace.file) === trace.signal.id);
    const id = view.signals[slot];
    if (slot < 0 || hidden.has(id)) continue;
    const unit = shownUnit(trace.unit, view.displayUnits[id]);
    const c = conversion(trace.unit, unit)!;
    // A difference converts by scale only: an offset cancels.
    out.push({
      trace,
      unit: `Δ ${unit}`,
      converted: unit !== trace.unit,
      conv: { scale: c.scale, offset: 0 },
      slot,
      dash: [1.5, 3],
      diff: true,
    });
  }
  // A difference is a curve of its own kind: one of a signal without a unit goes with the other differences.
  const curves = (diff: boolean) => out.filter((d) => !!d.diff === diff);
  const on = [...axisUnits(curves(false)), ...axisUnits(curves(true), "Δ ")]; // `out` has the differences last
  const units = [...new Set(on)];
  const axes = axesOf(units, opts.layout ?? "axes");
  return { drawn: out.map((d, i) => ({ ...d, scale: axes[units.indexOf(on[i])].scale })), axes };
}

/** A drawn trace's value at `x`, in its unit as shown; `end` is the run's last time (a `hold` trace's value lasts). */
export function shownAt(d: Drawn, x: number, end?: number): number | null {
  const known = d.trace.exact?.get(x);
  const y = known !== undefined ? known : valueAt(d.trace, x, end);
  return y === null ? null : convert(y, d.conv);
}

/** The value range of the drawn traces on a scale over [x0, x1], in their units as shown; null when none has one.
 * `positive` (a log scale) takes the positive values only, read from the traces thinned to a few thousand points. */
export function scaleExtent(
  drawn: readonly Drawn[],
  scale: string,
  x0: number,
  x1: number,
  positive = false,
): Range | null {
  let lo = Number.POSITIVE_INFINITY,
    hi = Number.NEGATIVE_INFINITY;
  for (const d of drawn) {
    if (d.scale !== scale) continue;
    const e = d.trace.minmax.extent(x0, x1);
    if (!e) continue;
    let a = convert(e[0], d.conv),
      b = convert(e[1], d.conv);
    if (positive && Math.min(a, b) <= 0) {
      const { v } = d.trace.minmax.thin(x0, x1, 4096);
      a = Number.POSITIVE_INFINITY;
      for (let i = 0; i < v.length; i++) {
        const y = convert(v[i], d.conv);
        if (y > 0 && y < a) a = y;
      }
      b = Math.max(a, b);
      if (!Number.isFinite(a)) continue;
    }
    lo = Math.min(lo, a);
    hi = Math.max(hi, b);
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The difference `b − a` on a's time base (b's value at each of a's times, linear or held as b is drawn): a trace
 * keyed `Δ<b's key>`. A time where either has no value is a gap. */
export function difference(a: Trace, b: Trace): Trace {
  const { t, v, n } = a.minmax;
  const end = Math.max(t[n - 1] ?? 0, b.minmax.t[b.minmax.n - 1] ?? 0);
  const d = new Float64Array(n);
  // The same time base (a run against itself, or the same steps): row by row, so an event's two rows each meet
  // their own; else b's value at a's times.
  const same = sameTimes(t, b.minmax.t, n, b.minmax.n);
  for (let i = 0; i < n; i++) {
    const vb = same ? b.minmax.v[i] : valueAt(b, t[i], end);
    d[i] = vb === null || Number.isNaN(v[i]) || Number.isNaN(vb) ? Number.NaN : vb - v[i];
  }
  return { ...b, key: `Δ${b.key}`, label: `Δ ${b.label}`, style: a.style, minmax: new MinMax(t, d) };
}

function sameTimes(a: ArrayLike<number>, b: ArrayLike<number>, n: number, m: number) {
  if (a === b) return n === m;
  if (n !== m) return false;
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Whether two results files hold the same tables, bit for bit: every table of each, by id, with the same part hash
 * in its manifest. Null when a table has no hash to compare (and for a live run, which has none yet). */
export function bitIdentical(a: ResultsInput, b: ResultsInput): boolean | null {
  if (isLive(a) || isLive(b)) return null;
  const hashes = (r: Results | RemoteResults) =>
    new Map(
      r.tables.map((t) => {
        const part = isRemote(r)
          ? (r.manifest.part as TomlTable[] | undefined)?.find((p) => p.path === t.part)
          : r.pbr.part(t.part)?.entry;
        const h = part?.sha256;
        return [t.id, typeof h === "string" ? h.replace(/^sha256:/, "") : undefined];
      }),
    );
  const ha = hashes(a),
    hb = hashes(b);
  if (ha.size !== hb.size) return false;
  for (const [id, h] of ha) {
    if (!hb.has(id)) return false;
    const other = hb.get(id);
    if (h === undefined || other === undefined) return null;
    if (h !== other) return false;
  }
  return true;
}

/** A row of the signal picker: a group (a path's prefix) or a signal. */
export type PickerRow =
  | { kind: "group"; path: string; name: string; depth: number }
  | { kind: "signal"; signal: ResultsSignal; name: string; depth: number; rows?: number };

/** The signal picker's tree: the plotted signals by `path` (else id), split at dots, each group before what is in
 * it, in the file's order; filtered by a search over name, id, path and unit (every word must match). */
export function pickerRows(r: ResultsInput, query = ""): PickerRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (s: ResultsSignal) => {
    const hay = [s.name, s.id, s.path, s.unit].filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  type Node = { items: (PickerRow | Node)[]; groups: Map<string, Node>; row?: PickerRow };
  const root: Node = { items: [], groups: new Map() };
  for (const s of r.signals) {
    if (!plots(s) || !match(s)) continue;
    const parts = (s.path ?? s.id).split(".");
    let node = root;
    for (let d = 0; d < parts.length - 1; d++) {
      let next = node.groups.get(parts[d]);
      if (!next) {
        const path = parts.slice(0, d + 1).join(".");
        next = { items: [], groups: new Map(), row: { kind: "group", path, name: parts[d], depth: d } };
        node.groups.set(parts[d], next);
        node.items.push(next);
      }
      node = next;
    }
    node.items.push({
      kind: "signal",
      signal: s,
      name: parts[parts.length - 1],
      depth: parts.length - 1,
      rows: r.table(s.table)?.rows,
    });
  }
  const out: PickerRow[] = [];
  const walk = (node: Node) => {
    if (node.row) out.push(node.row);
    for (const item of node.items)
      if ("items" in item) walk(item);
      else out.push(item);
  };
  walk(root);
  return out;
}

/** x–y: a trace against another of its file (the first shown signal), on that one's time base (the trace's value at
 * each of its times), at most `limit` points (every k-th, past that). */
export function xyData(x: Drawn, y: Drawn, limit = 200_000): { x: Float64Array; y: Float64Array } {
  const { t, v, n } = x.trace.minmax;
  const step = Math.max(1, Math.ceil(n / limit));
  const m = Math.ceil(n / step);
  const xs = new Float64Array(m);
  const ys = new Float64Array(m);
  const end = t[n - 1];
  for (let i = 0, k = 0; i < n; i += step, k++) {
    xs[k] = convert(v[i], x.conv);
    const at = shownAt(y, t[i], end);
    ys[k] = at === null ? Number.NaN : at;
  }
  return { x: xs, y: ys };
}

/** What an x axis that is a signal (x–y's) is called: the signal's name and unit. */
export const axisName = (d: Drawn) => (d.unit ? `${d.trace.label} (${d.unit})` : d.trace.label);

/** x–y's pairs: each drawn trace (not a difference) against its own file's trace of the first shown signal. */
export function xyPairs(drawn: readonly Drawn[]): { x: Drawn; y: Drawn }[] {
  const out: { x: Drawn; y: Drawn }[] = [];
  for (const y of drawn) {
    if (y.diff) continue;
    const x = drawn.find((d) => !d.diff && d.trace.file === y.trace.file);
    if (x && x !== y) out.push({ x, y });
  }
  return out;
}

/** fft: a trace's spectrum over [x0, x1] (dB against frequency), its samples there taken at even steps (a
 * variable-step run is read at its mean step), at most 2^16 of them. */
export function fftData(d: Drawn, x0: number, x1: number): { f: number[]; db: number[] } {
  const { t, n } = d.trace.minmax;
  const a = Math.max(0, upperBound(t, x0, 0, n) - 1),
    b = Math.min(n, upperBound(t, x1, 0, n));
  const count = Math.min(1 << 16, b - a);
  if (count < 4) return { f: [], db: [] };
  const t0 = Math.max(x0, t[a]),
    t1 = Math.min(x1, t[b - 1]);
  const dt = (t1 - t0) / (count - 1);
  const v = new Float64Array(count);
  for (let i = 0; i < count; i++) v[i] = shownAt(d, t0 + i * dt) ?? 0;
  return spectrum(v, dt);
}
