// The CSV of what plots draw where the app chooses it (`ResultsPlot`'s `shown`), of one plot or of the several a figure
// has: file after file, each file's time and then its signals' columns, a column named as its signal is in that file
// (an element's with its index), the file's label and, last, the unit (`motor.w (run 1) (rad/s)`, the time in s). Every sample as the file has it, in the
// file's unit (a long table the service holds is read whole); a value that is no finite number is an empty cell, and a
// shorter file's columns end in empty cells. In x–y there is no time: a file's x column, then its y columns on x's times.
// No DOM: it runs in Node.
import { csvLine } from "../../pbr/csv.ts";
import { timeRows } from "../../results/csv.ts";
import { lowerBound, upperBound } from "../core/thin.ts";
import type { ResultsPlotFile, ResultsShown } from "../ResultsPlot.tsx";
import { type ResultsInput, type Trace, TraceSource, valueAt } from "./traces.ts";

/** A plot as its CSV takes it: the `results` and the `shown` its `ResultsPlot` has. */
export type CsvPlot = {
  results: readonly (ResultsInput | ResultsPlotFile)[];
  shown: Pick<ResultsShown, "mode" | "signals">;
};

/** A file's columns, gathered over the plots: the traces over time, and each x of x–y with its y's. */
type Gathered = {
  source: TraceSource;
  label: string;
  time: Map<string, Trace>;
  xy: Map<string, { x: Trace; y: Map<string, Trace> }>;
};
type Column = { head: string; cells: (string | null)[] };

const cell = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? String(v) : null);

/** A column's head, the unit last: that is where `csvHeader` reads it. */
const headOf = (name: string, label: string, unit: string) => `${name} (${label})${unit ? ` (${unit})` : ""}`;

/** A `hold` trace's value on a row at `t`, the last by then; on an event's first side (`before`), the last before. */
function held({ minmax: { t: ts, v, n } }: Trace, t: number, before: boolean): number | undefined {
  const i = (before ? lowerBound(ts, t, 0, n) : upperBound(ts, t, 0, n)) - 1;
  return i < 0 ? undefined : v[i];
}

/** A file's time column and its traces', over [from, to]. */
function overTime({ label, time }: Gathered, from: number, to: number): Column[] {
  const traces = [...time.values()];
  if (!traces.length) return [];
  const series = traces.map((t) => t.minmax);
  const rows = [...timeRows(series, from, to)];
  return [
    { head: headOf("time", label, "s"), cells: rows.map(([t]) => String(t)) },
    ...traces.map((tr, k) => {
      // a `hold` signal of another table (a `changes` one) has its value on every row, as it has in the run
      const apart = tr.style === "hold" && rows.some(([, row]) => row[k] === undefined);
      const at = (t: number, row: (number | undefined)[], i: number) =>
        apart ? held(tr, t, rows[i + 1]?.[0] === t) : row[k];
      return { head: headOf(tr.label, label, tr.unit), cells: rows.map(([t, row], i) => cell(at(t, row, i))) };
    }),
  ];
}

/** A file's x column and the y columns beside it: y's value at each of x's times. */
function against({ label, xy }: Gathered): Column[] {
  return [...xy.values()].flatMap(({ x, y }) => {
    const { t, v, n } = x.minmax;
    const rows = Array.from({ length: n }, (_, i) => i);
    const at = (tr: Trace, i: number) =>
      tr.table === x.table ? tr.minmax.v[i] : (valueAt(tr, t[i], t[n - 1]) ?? undefined);
    return [
      { head: headOf(x.label, label, x.unit), cells: rows.map((i) => cell(v[i])) },
      ...[...y.values()].map((tr) => ({
        head: headOf(tr.label, label, tr.unit),
        cells: rows.map((i) => cell(at(tr, i))),
      })),
    ];
  });
}

/** The CSV of what these plots draw, the whole run or the rows from `range`'s start to its end. A file is the same in
 * two plots when it is the same object, and its columns then stand together, in the order the plots name them. "" when
 * they draw nothing. */
export async function shownCsv(plots: readonly CsvPlot[], range?: readonly [number, number] | null): Promise<string> {
  const files = new Map<ResultsInput, Gathered>();
  for (const { results, shown } of plots)
    for (const [i, one] of results.entries()) {
      const f: ResultsPlotFile = "results" in one ? one : { results: one };
      let file = files.get(f.results);
      if (!file) {
        const label = f.label ?? String(f.results.manifest.title ?? (i ? `compared ${i}` : "this run"));
        file = { source: new TraceSource(f.results, i), label, time: new Map(), xy: new Map() };
        files.set(f.results, file);
      }
      const ids = shown.signals.map((id) => f.names?.[id] ?? id);
      const traces = await file.source.traces(ids, true);
      if (shown.mode !== "xy") {
        for (const t of traces) file.time.set(t.column, t);
        continue;
      }
      const x = traces.find((t) => t.signal.id === ids[0]);
      if (!x || traces.length < 2) continue;
      const pair = file.xy.get(x.column) ?? { x, y: new Map<string, Trace>() };
      for (const y of traces) if (y !== x) pair.y.set(y.column, y);
      file.xy.set(x.column, pair);
    }
  const [from, to] = range ?? [-Infinity, Infinity];
  const columns = [...files.values()].flatMap((file) => [...overTime(file, from, to), ...against(file)]);
  if (!columns.length) return "";
  let out = csvLine(columns.map((c) => c.head));
  const rows = columns.reduce((n, c) => Math.max(n, c.cells.length), 0);
  for (let i = 0; i < rows; i++) out += csvLine(columns.map((c) => c.cells[i] ?? null));
  return out;
}
