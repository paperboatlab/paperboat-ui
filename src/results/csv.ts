// CSV out (Results format, "Import and export"): a table is already a CSV. Export › CSV is `signalsCsv`: the plotted
// signals on one time base, `name (unit)` headers, numbers spelt as the format spells them (`-0`, `NaN`, `Inf`). The
// way in is csvImport.ts. No DOM: it runs in Node.
import { csvLine } from "../pbr/csv.ts";
import { formatDouble } from "../pbr/numbers.ts";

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
