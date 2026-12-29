// The pbr service's reading routes over a results file as `readResults` reads it, so the remote reader must give what
// the file reader gives: for resultsRemote.test.ts, and for a demo page with no service of its own (demo/preview.tsx).
import { csvLine } from "../../src/pbr/csv.ts";
import { type FrameColumn, writeFrame } from "../../src/pbr/frames.ts";
import { formatDouble } from "../../src/pbr/numbers.ts";
import type { Results, ResultsColumn, ResultsRecord } from "../../src/results/resultsRead.ts";

export const refused = (status: number, code: string) => Response.json({ error: { code, message: code } }, { status });
export const json = (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? Number(x) : x)));
const double = (x: number) => (Number.isFinite(x) ? x : formatDouble(x));
function joined(parts: readonly Uint8Array[]) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** A column's rows `a` up to `b`, as a frame holds them. */
function slice(id: string, c: ResultsColumn, a: number, b: number): FrameColumn {
  const missing = c.missing?.slice(a, b);
  const values = c.values.slice(a, b);
  // a frame's missing slot holds zero, where a reader's column of doubles holds NaN
  if (c.type === "f64")
    for (const [i, m] of missing?.entries() ?? []) {
      if (m) (values as Float64Array)[i] = 0;
    }
  return { id, type: c.type, values, ...(missing ? { missing } : {}) } as FrameColumn;
}

/** What the service answers to each question of a reader of `local`, three rows a frame and two records a page. */
export async function serving(local: Results) {
  const tables = new Map<string, Record<string, ResultsColumn>>();
  for (const t of local.tables) tables.set(t.id, await local.readTable(t.id));
  const records: Record<string, ResultsRecord[]> = {
    "events.csv": await local.events(),
    "parameters.csv": await local.parameters(),
    "log.csv": await local.log(),
  };
  const count = (id: string) => tables.get(id)!.t.values.length;
  return ({ route, query }: { route: string; query: Record<string, string> }): unknown => {
    if (route === "manifest") return json(local.manifest);
    if (route === "state")
      return {
        state: local.stopped ? "stopped" : "complete",
        stale: "none",
        source: null,
        edited: false,
        newer: { fields: 0 },
      };
    if (route === "results/signals")
      return {
        tables: local.tables.map((t) => {
          const times = tables.get(t.id)!.t.values as Float64Array;
          return {
            id: t.id,
            kind: t.kind,
            unit: t.unit,
            rows: times.length,
            first: times.length ? double(times[0]) : null,
            last: times.length ? double(times[times.length - 1]) : null,
          };
        }),
        signals: [],
      };
    if (route === "results/records") {
      const rows = records[query.part];
      if (!rows.length) return refused(404, "missing");
      const offset = Number(query.offset);
      const page = rows.slice(offset, offset + 2);
      return {
        part: query.part,
        rows: page.map((r) => (typeof r.t === "number" ? { ...r, t: double(r.t) } : r)),
        next: offset + 2 < rows.length ? offset + 2 : null,
      };
    }
    if (route !== "results/rows") return refused(404, "missing");
    const table = tables.get(query.table)!;
    const ids = query.columns.split(",").map(decodeURIComponent); // as the service: split, then each decoded
    const [a, b] = query.rows ? query.rows.split("-").map(Number) : [0, count(query.table) - 1];
    if (query.as === "csv") {
      let text = csvLine(ids);
      for (let i = a; i <= b; i++)
        text += csvLine(
          ids.map((id) => {
            const c = table[id];
            if (c.missing?.[i]) return null;
            return c.type === "f64" ? formatDouble(c.values[i]) : String(c.values[i]);
          }),
        );
      return text;
    }
    for (const id of ids) if (table[id].type === "text") throw new Error("a text column is never asked for in frames");
    const frames: Uint8Array[] = [];
    for (let i = a; i <= b; i += 3)
      frames.push(writeFrame(ids.map((id) => slice(id, table[id], i, Math.min(i + 3, b + 1)))));
    return joined(frames.length ? frames : [writeFrame(ids.map((id) => slice(id, table[id], 0, 0)))]);
  };
}
