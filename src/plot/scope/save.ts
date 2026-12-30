// What the Scope copies: the cursors' values as text for the clipboard. Its files are the plot's More › Export
// (ResultsExport.tsx).
import { formatCoord as fmt, readCoord } from "../core/interact.ts";
import { valueAt } from "../../scope/math.ts";
import type { Shown } from "./data.ts";

/** The cursors' times, Δt and 1/Δt, and each shown channel's change between them, a line each. */
export function cursorLines([t1, t2]: [number, number], shown: readonly Shown[], span?: number): string {
  const lines = [
    `t1 ${readCoord(t1, span)} s`,
    `t2 ${readCoord(t2, span)} s`,
    `Δt ${fmt(t2 - t1)} s`,
    `1/Δt ${fmt(1 / (t2 - t1))} Hz`,
  ];
  for (const { c } of shown) {
    const a = valueAt(c.buf.times, c.buf.values, t1),
      b = valueAt(c.buf.times, c.buf.values, t2);
    lines.push(`Δ${c.label} ${a === null || b === null ? "–" : fmt(b - a)}${c.unit ? ` ${c.unit}` : ""}`);
  }
  return lines.join("\n");
}
