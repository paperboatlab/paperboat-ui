// CSV in and out (Results format, "Import and export"): a table is already a CSV. Export › CSV is `signalsCsv`: the
// plotted signals on one time base, `name (unit)` headers, numbers spelt as the format spells them (`-0`, `NaN`, `Inf`).
// Import › CSV makes a `.pbr` of any CSV: the first column the time in seconds, each other a signal named by its
// header, its unit from a header's `(unit)` (as `toCsv` writes it) or given; an empty cell missing; a column with text
// in it a text signal. No DOM: it runs in Node.
import { csvLine, parseCsv } from "../pbr/csv.ts";
import { PbrError } from "../pbr/error.ts";
import { formatDouble, readDouble } from "../pbr/numbers.ts";
import { memoryStore, type PbrStore, type PbrWritten } from "../pbr/write.ts";
import { ResultsWriter } from "./resultsWrite.ts";

/** A header cell's name and unit: `motor.w (rad/s)` is `motor.w` in rad/s; a header without `(…)` has no unit. */
export function csvHeader(cell: string): { name: string; unit: string } {
  const m = /^(.*\S)\s*\(([^()]*)\)\s*$/.exec(cell.trim());
  return m ? { name: m[1], unit: m[2].trim() } : { name: cell.trim(), unit: "" };
}

/** A signal to write as a CSV column: its label, unit and samples, on its own time base. */
export type CsvSignal = { label: string; unit?: string; t: ArrayLike<number>; v: ArrayLike<number> };

/** Export › CSV: the signals on one time base from `t0` to `t1`, both in. A time in more than one signal is one row;
 * a time a signal has twice (an event's two sides) is two rows; a signal with no sample at a row's time leaves its cell
 * empty; a sample whose time is NaN is left out. Every number is spelt as the format spells it: `-0`, `NaN`, `Inf` and `-Inf` kept as they are. */
export function signalsCsv(signals: readonly CsvSignal[], t0 = -Infinity, t1 = Infinity): string {
  const at = signals.map((s) => {
    let i = 0;
    while (i < s.t.length && !(s.t[i] >= t0)) i++;
    return i;
  });
  let out = csvLine(["t (s)", ...signals.map((s) => (s.unit ? `${s.label} (${s.unit})` : s.label))]);
  for (;;) {
    let t = Infinity;
    let any = false;
    signals.forEach((s, k) => {
      while (at[k] < s.t.length && Number.isNaN(s.t[at[k]])) at[k]++; // a time that isn't one: no row
      if (at[k] < s.t.length && s.t[at[k]] <= t1 && (!any || s.t[at[k]] < t)) {
        t = s.t[at[k]];
        any = true;
      }
    });
    if (!any) break;
    const row: (string | null)[] = [formatDouble(t)];
    signals.forEach((s, k) => {
      if (at[k] < s.t.length && s.t[at[k]] === t) row.push(formatDouble(s.v[at[k]++]));
      else row.push(null);
    });
    out += csvLine(row);
  }
  return out;
}

/** Import › CSV: a CSV's columns as a `.pbr`'s signals on one `variable` table. `units` gives a unit by column name
 * (over the header's); `title` names the run, `app` the app that imported it. Times must not go back. */
export async function csvResults(
  text: string,
  opts: { title?: string; app?: string; units?: Record<string, string>; created?: Date; store?: PbrStore } = {},
): Promise<PbrWritten> {
  const rows = parseCsv(text.replace(/^﻿/, ""), true).filter((r) => r.some((c) => c !== null && c !== ""));
  const head = rows.shift();
  if (!head || head.length < 2) throw new PbrError("import", "a CSV to import needs a time column and another");
  const taken = new Set<string>();
  const columns = head.slice(1).map((cell, k) => {
    const { name, unit } = csvHeader(cell ?? "");
    let id = name || `c${k + 1}`;
    for (let n = 2; taken.has(id); n++) id = `${name || `c${k + 1}`}_${n}`;
    taken.add(id);
    return { id, unit: opts.units?.[name] ?? unit };
  });
  // A column is numbers when every cell it has reads as one; else it is text.
  const numeric = columns.map((_, k) =>
    rows.every((r) => {
      const c = r[k + 1];
      return c === null || c === undefined || c === "" || readDouble(c.trim()) !== undefined;
    }),
  );
  let last = Number.NEGATIVE_INFINITY;
  const times = rows.map((r, i) => {
    const t = readDouble((r[0] ?? "").trim());
    if (t === undefined || Number.isNaN(t)) throw new PbrError("import", `row ${i + 2}: the time is not a number`);
    if (t < last) throw new PbrError("import", `row ${i + 2}: the time ${t} comes before ${last}`);
    last = t;
    return t;
  });
  const w = new ResultsWriter({
    store: opts.store ?? memoryStore(),
    manifest: {
      created: opts.created ?? new Date(),
      ...(opts.title ? { title: opts.title } : {}),
      ...(opts.app ? { origin: { app: opts.app } } : {}),
      results: {
        run: { status: "finished", ...(times.length ? { start: times[0], stop: times[times.length - 1] } : {}) },
        table: [{ id: "main", kind: "variable" }],
        signal: columns.map((c, k) => ({
          id: c.id,
          table: "main",
          ...(c.unit ? { unit: c.unit } : {}),
          ...(numeric[k] ? {} : { type: "text" }),
        })),
      },
    },
  });
  const table = await w.table("main", ["t", ...columns.map((c) => c.id)]);
  for (let i = 0; i < rows.length; i++)
    await table.row([
      times[i],
      ...columns.map((_, k) => {
        const c = rows[i][k + 1];
        if (c === null || c === undefined || c === "") return null;
        return numeric[k] ? (readDouble(c.trim()) as number) : c;
      }),
    ]);
  return w.finish();
}
