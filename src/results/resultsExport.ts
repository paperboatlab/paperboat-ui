// Export › Results (paperboat docs/pbr/results.md, "Kept when rewritten"): a results file of the signals shown, over the
// visible range or all of it, written through `rewritePbr`. It leaves out only the tables and signals not shown (and,
// for a range, the rows and events outside it); every other part, key and column, known or not, is kept as it was.
import { type CsvCell, csvLine } from "../pbr/csv.ts";
import type { TomlTable, TomlValue } from "../pbr/manifest.ts";
import { readDouble } from "../pbr/numbers.ts";
import { type PbrStore, type PbrWritten, rewritePbr } from "../pbr/write.ts";
import { RESULTS_LAYOUT } from "./resultsLayout.ts";
import type { Results } from "./resultsRead.ts";

export type ResultsSubsetOptions = {
  /** The signals to keep, by id. */
  signals: readonly string[];
  /** The time range to keep, both ends in; absent, the whole run. */
  range?: readonly [number, number];
  store?: PbrStore;
};

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const entries = (v: TomlValue | undefined): TomlTable[] => (Array.isArray(v) ? v.filter(isTable) : []);

/** A results file of some of `results`' signals, and some of its time. A table none of them is on is left out; a kept
 * table keeps `t`, its kept signals' columns and any column no signal names. With a range, a table keeps its rows in
 * it (a `changes` table also the last row before it, the value at its start), events.csv its events in it (and those
 * with no time), and `[results.run]` gets the range as its `start` and `stop`. */
export async function resultsSubset(results: Results, options: ResultsSubsetOptions): Promise<PbrWritten> {
  const keep = new Set(options.signals);
  const range = options.range;
  const dropped = new Set(results.signals.filter((s) => !keep.has(s.id)).map((s) => s.id));
  const kept = results.tables.filter((t) => t.signals.some((s) => keep.has(s.id)));
  const keptIds = new Set(kept.map((t) => t.id));
  const parts: Record<string, { data: string } | null> = {};
  const rows = new Map<string, number>();
  for (const t of results.tables) if (!keptIds.has(t.id) && results.pbr.part(t.part)) parts[t.part] = null;

  for (const t of kept) {
    const drop = new Set(t.signals.filter((s) => !keep.has(s.id)).flatMap((s) => s.columns));
    if (!drop.size && !range) continue;
    let at: number[] | undefined;
    let out = "";
    let n = 0;
    let before: CsvCell[] | undefined;
    for await (const row of results.pbr.rows(t.part)) {
      if (!at) {
        at = row.flatMap((c, i) => (c !== null && drop.has(c) ? [] : [i]));
        out = csvLine(at.map((i) => row[i]));
        continue;
      }
      const cells = at.map((i) => row[i] ?? null);
      if (range) {
        const x = readDouble(row[0] ?? "");
        if (x === undefined || x < range[0]) {
          if (t.kind === "changes") before = cells;
          continue;
        }
        if (x > range[1]) break;
        if (before) {
          out += csvLine(before);
          n++;
          before = undefined;
        }
      }
      out += csvLine(cells);
      n++;
    }
    if (before) {
      out += csvLine(before);
      n++;
    }
    parts[t.part] = { data: out };
    rows.set(t.id, n);
  }

  if (range) {
    const events = results.pbr.parts.find((p) => p.role === "events") ?? results.pbr.part("events.csv");
    if (events) {
      let out = "";
      let ti = -1;
      for await (const row of results.pbr.rows(events.path)) {
        if (ti < 0) {
          ti = row.indexOf("t");
          out = csvLine(row);
          continue;
        }
        const x = ti < 0 || row[ti] === null ? undefined : readDouble(row[ti] ?? "");
        if (x === undefined || (x >= range[0] && x <= range[1])) out += csvLine(row);
      }
      parts[events.path] = { data: out };
    }
  }

  const cut = !!range || dropped.size > 0;
  if (cut) for (const p of results.pbr.parts) if (p.role === "undo") parts[p.path] = null;

  return rewritePbr(
    results.pbr,
    {
      parts,
      layout: RESULTS_LAYOUT,
      manifest: (m) => {
        // A part of an edited file keeps its marks, without what undoes them: the values that would be put back are
        // of rows and columns this file may not have (container.md 5.7).
        if (cut) for (const mark of entries(m.edit)) delete mark.undo;
        const r = m.results;
        if (!isTable(r)) return;
        const tables = entries(r.table).filter((e) => keptIds.has(String(e.id)));
        r.table = tables;
        for (const e of tables) {
          const n = rows.get(String(e.id));
          if (n !== undefined && e.rows !== undefined) e.rows = BigInt(n);
        }
        r.signal = entries(r.signal).filter((e) => !dropped.has(String(e.id)));
        if (r.view !== undefined) {
          const views = entries(r.view).flatMap((v) => {
            const signals = Array.isArray(v.signals) ? v.signals.filter((s) => !dropped.has(String(s))) : undefined;
            if (signals && !signals.length) return [];
            const out: TomlTable = { ...v };
            if (signals) out.signals = signals;
            if (Array.isArray(v.hidden)) out.hidden = v.hidden.filter((s) => !dropped.has(String(s)));
            if (isTable(v.display_units))
              out.display_units = Object.fromEntries(
                Object.entries(v.display_units).filter(([id]) => !dropped.has(id)),
              );
            return [out];
          });
          if (views.length) r.view = views;
          else delete r.view;
        }
        if (range) {
          const run = isTable(r.run) ? r.run : (r.run = {});
          run.start = range[0];
          run.stop = range[1];
        }
      },
    },
    options.store,
  );
}
