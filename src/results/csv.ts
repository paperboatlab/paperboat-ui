// CSV out (Results format, "Import and export"): a table is already a CSV. Export › CSV is `signalsCsv`: the plotted
// signals on one time base, `name (unit)` headers, numbers spelt as the format spells them (`-0`, `NaN`, `Inf`). The
// way in is csvImport.ts. No DOM: it runs in Node.
import { csvLine } from "../pbr/csv.ts";
import { formatDouble } from "../pbr/numbers.ts";
import { KNOWN_UNITS } from "../plot/resultsplot/units.ts";

/** A header cell's name and unit: `motor.w (rad/s)` is `motor.w` in rad/s, and so is `motor.w [rad/s]`; a header with
 * neither at its end has no unit. In square brackets a unit has a letter, %, ° or Ω, so `x[1]` and `T [1]` stay names,
 * and straight after the name it is one Paperboat knows, so `x[i]` does too. */
export function csvHeader(cell: string): { name: string; unit: string } {
  const text = cell.trim();
  const round = /^(.*\S)\s*\(([^()]*)\)$/.exec(text);
  if (round) return { name: round[1], unit: round[2].trim() };
  const [, name, space, inside] = /^(.*\S)(\s*)\[([^[\]]*)\]$/.exec(text) ?? [];
  const unit = inside?.trim() ?? "";
  if (/[A-Za-z%°\u03a9\u2126]/.test(unit) && (space || KNOWN_UNITS.has(unit))) return { name, unit };
  return { name: text, unit: "" };
}

/** A signal to write as a CSV column: its label, unit and samples, on its own time base. */
export type CsvSignal = { label: string; unit?: string; t: ArrayLike<number>; v: ArrayLike<number> };

/** The rows of signals on one time base from `t0` to `t1`, both in: each row's time and each signal's sample there,
 * undefined where it has none. A time in more than one signal is one row; a time a signal has twice (an event's two
 * sides) is two rows; a sample whose time is NaN is left out. `n`: how many samples of `t` there are, when not all. */
export function* timeRows(
  signals: readonly { t: ArrayLike<number>; v: ArrayLike<number>; n?: number }[],
  t0 = -Infinity,
  t1 = Infinity,
): Generator<[number, (number | undefined)[]]> {
  const at = signals.map((s) => {
    let i = 0;
    while (i < (s.n ?? s.t.length) && !(s.t[i] >= t0)) i++;
    return i;
  });
  for (;;) {
    let t = Infinity;
    let any = false;
    signals.forEach((s, k) => {
      while (at[k] < (s.n ?? s.t.length) && Number.isNaN(s.t[at[k]])) at[k]++; // a time that isn't one: no row
      if (at[k] < (s.n ?? s.t.length) && s.t[at[k]] <= t1 && (!any || s.t[at[k]] < t)) {
        t = s.t[at[k]];
        any = true;
      }
    });
    if (!any) return;
    yield [t, signals.map((s, k) => (at[k] < (s.n ?? s.t.length) && s.t[at[k]] === t ? s.v[at[k]++] : undefined))];
  }
}

/** Export › CSV: the signals on one time base from `t0` to `t1` (`timeRows`), a signal with no sample at a row's time
 * leaving its cell empty. Every number is spelt as the format spells it: `-0`, `NaN`, `Inf` and `-Inf` kept as they
 * are. */
export function signalsCsv(signals: readonly CsvSignal[], t0 = -Infinity, t1 = Infinity): string {
  let out = csvLine(["t (s)", ...signals.map((s) => (s.unit ? `${s.label} (${s.unit})` : s.label))]);
  for (const [t, row] of timeRows(signals, t0, t1))
    out += csvLine([formatDouble(t), ...row.map((v) => (v === undefined ? null : formatDouble(v)))]);
  return out;
}
