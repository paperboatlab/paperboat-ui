// What the results kind adds to the container (paperboat docs/pbr/results.md), as data: its version, the order of
// its manifest section's keys, the words it knows (part roles, table kinds, signal types), and how a signal's columns
// are named. The reader and the writer both take them from here.
import { PbrError } from "../pbr/error.ts";
import type { ManifestLayout } from "../pbr/manifest.ts";
import { formatDouble } from "../pbr/numbers.ts";
import type { ResultsValue } from "./resultsWrite.ts";

/** The newest results kind version this library knows. A writer writes the lowest that has everything the file uses:
 * "1.0" without a signal's `labels` or `start_date` and without events of a signal. */
export const RESULTS_VERSION = "1.1";

const tolerance: ManifestLayout = { keys: ["rtol", "atol"], doubles: ["rtol", "atol"] };

/** The `[results]` section's layout: its keys in results.md's order, `tolerance` inline, the doubles and integers. */
export const RESULTS_LAYOUT: ManifestLayout = {
  keys: ["model", "guaranteed", "reference", "tolerance", "run", "solver", "table", "signal", "view"],
  inline: ["tolerance"],
  sub: {
    tolerance,
    run: { keys: ["id", "status", "started", "finished", "start", "stop"], doubles: ["start", "stop"] },
    solver: { keys: ["name"] },
    table: { keys: ["id", "part", "kind", "unit", "dt", "rows"], doubles: ["dt"], integers: ["rows"] },
    signal: {
      keys: [
        "id",
        "table",
        "name",
        "unit",
        "display_unit",
        "path",
        "description",
        "type",
        "interpolation",
        "shape",
        "labels",
        "start_date",
        "tolerance",
      ],
      integers: ["shape"],
      sub: { tolerance },
    },
    view: {
      keys: ["name", "mode", "signals", "x", "y", "cursors", "display_units", "hidden"],
      doubles: ["x", "y", "cursors"],
    },
  },
};

/** The part roles a results 1.1 reader knows: its own and the container's. */
export const RESULTS_ROLES = ["table", "events", "parameters", "source", "log", "undo", "extension"] as const;
/** The table kinds a results 1.1 reader knows; a table of another kind is still read as a time base. */
export const TABLE_KINDS = ["variable", "fixed", "changes"] as const;
/** The signal types a results 1.1 reader knows; a signal of another type is skipped. */
export type SignalType = "f64" | "i64" | "bool" | "text";
export const SIGNAL_TYPES: readonly SignalType[] = ["f64", "i64", "bool", "text"];
/** The roles of the source that decides stale: the first `[[source]]` with one of them (results.md). */
export const PRIMARY_ROLES = ["flow", "model", "script", "cell"] as const;

/** The columns of `events.csv`, `parameters.csv` and `log.csv`, in order. */
export const EVENTS_COLUMNS = ["t", "kind", "name", "value", "note"] as const;
export const PARAMETERS_COLUMNS = ["kind", "name", "value", "type", "unit", "path", "description"] as const;
export const LOG_COLUMNS = ["wall", "t", "level", "source", "text"] as const;

/** A signal's column ids: its id, or for a vector or matrix one per element, 1-based and row-major (`pos[1]`,
 * `R[1,2]`). */
export function signalColumns(id: string, shape?: readonly number[]): string[] {
  if (!shape?.length) return [id];
  let out = [""];
  for (const n of shape) {
    const next: string[] = [];
    for (const prefix of out) for (let i = 1; i <= n; i++) next.push(prefix ? `${prefix},${i}` : `${i}`);
    out = next;
  }
  return out.map((index) => `${id}[${index}]`);
}

/** A copied source's media type in `[[part]]`, by its extension (paperboat docs/pbr/container.md 4.1): `.csv`,
 * `.toml`, `.json`, `.ndjson` and `.svg` theirs, any other `text/plain`. */
export function textTypeOf(path: string): string {
  const ext = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const types: Record<string, string> = {
    toml: "application/toml",
    json: "application/json",
    ndjson: "application/x-ndjson",
    csv: "text/csv",
    svg: "image/svg+xml",
  };
  return path.includes(".") ? (types[ext] ?? "text/plain") : "text/plain";
}

/** One cell's text by its type. */
export function spell(v: ResultsValue, type: SignalType): string | null {
  if (v === null || v === undefined) return null;
  if (type === "f64") {
    if (typeof v !== "number") throw new PbrError("number", `${String(v)} is not a double`);
    return formatDouble(v);
  }
  if (type === "i64") {
    if (typeof v === "bigint") return v.toString();
    if (typeof v === "number" && Number.isSafeInteger(v)) return String(v);
    throw new PbrError("number", `${String(v)} is not an integer`);
  }
  if (type === "bool") {
    if (typeof v !== "boolean") throw new PbrError("number", `${String(v)} is not a boolean`);
    return v ? "1" : "0";
  }
  return String(v);
}
