// CSV in (Results format, "Import and export"): Import › CSV makes a `.pbr` of any CSV: the first column the time in
// seconds, each other a signal named by its header, its unit from a header's `(unit)` (as `signalsCsv` writes it) or
// given; an empty cell missing; a column with text in it a text signal. It writes a file, so it is the Node library's:
// a page sends its CSV to the pbr service. No DOM: it runs in Node.
import { parseCsv } from "../pbr/csv.ts";
import { PbrError } from "../pbr/error.ts";
import { readDouble } from "../pbr/numbers.ts";
import { memoryStore, type PbrStore, type PbrWritten } from "../pbr/write.ts";
import { csvHeader } from "./csv.ts";
import { ResultsWriter } from "./resultsWrite.ts";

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
    // a signal's id holds no bracket (results.md): `R[1,1]` is the id `R(1,1)` with the name `R[1,1]`
    const raw = name || `c${k + 1}`;
    const base = raw.replaceAll("[", "(").replaceAll("]", ")");
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}_${n}`;
    taken.add(id);
    return { id, name: base === raw ? undefined : name, unit: opts.units?.[name] ?? unit };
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
          ...(c.name ? { name: c.name } : {}),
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
