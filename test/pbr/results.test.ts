// Reading results against the conformance fixtures: every read/ case that opens (container, tables, results), in each
// of its forms, reads to its expected tables (each double by its bits), events, parameters and log, and counts what a
// results 1.0 reader doesn't know.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readResults, type ResultsCell } from "../../src/results/resultsRead.ts";
import { bitsOf, casesOf, diskFolder, FIXTURES } from "./fixtures.ts";

type Expected = {
  forms: ("folder" | "zip")[];
  opens: "kind" | "container" | false;
  unknown?: string[];
  tables?: Record<string, Record<string, unknown[]>>;
  events?: Record<string, unknown>[];
  parameters?: Record<string, unknown>[];
  log?: Record<string, unknown>[];
  stopped?: boolean;
};

/** A cell as expected.json writes it: a double by its bits, an integer as its digits. */
const cell = (v: ResultsCell) => (typeof v === "number" ? bitsOf(v) : typeof v === "bigint" ? v.toString() : v);
const record = (r: Record<string, string | number | null>) =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "number" ? bitsOf(v) : v]));

for (const group of ["read/container", "read/tables", "read/results"]) {
  for (const name of casesOf(group)) {
    const dir = join(FIXTURES, group, name);
    const want = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as Expected;
    if (want.opens === false) continue;
    for (const form of want.forms) {
      test(`${group}/${name}, the ${form} form`, async () => {
        const r = await readResults(
          form === "folder" ? diskFolder(join(dir, "folder")) : new Blob([readFileSync(join(dir, "file.pbr"))]),
        );
        assert.equal(r.opens, want.opens);
        assert.equal(r.stopped, !!want.stopped);
        assert.deepEqual(r.unknown, want.unknown ?? []);
        const tables: Record<string, Record<string, unknown[]>> = {};
        for (const t of r.tables) {
          const cols = r.columns(t.id);
          const out: Record<string, unknown[]> = Object.fromEntries(cols.map((c) => [c.id, []]));
          for await (const row of r.rows(t.id)) row.forEach((v, i) => out[cols[i].id].push(cell(v)));
          tables[t.id] = out;
          // read whole, the same values
          const whole = await r.readTable(t.id);
          for (const c of cols) {
            const col = whole[c.id];
            const back = Array.from(col.values as ArrayLike<unknown>, (v, i) =>
              col.missing?.[i] ? null : col.type === "bool" ? v === 1 : cell(v as ResultsCell),
            );
            assert.deepEqual(back, out[c.id], `${t.id}/${c.id} whole`);
          }
        }
        if (want.opens === "kind") assert.deepEqual(tables, want.tables ?? {});
        else assert.equal(r.tables.length, 0);
        for (const part of ["events", "parameters", "log"] as const)
          assert.deepEqual((await r[part]()).map(record), want[part] ?? [], part);
      });
    }
  }
}
