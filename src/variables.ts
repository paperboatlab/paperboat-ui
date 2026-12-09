// What a variables row says (VariableList.tsx): its type line and its value, from a paperboat/0 Variable, whose
// type is here too (canvas/types.ts, the canvas contract, lists it from here).
import { formatNumber } from "./format.ts";
import { matrixLiteral, parseMatrix } from "./matrix.ts";

/** The matrix's shape ("2×3"), if `value` is one. */
function shape(value: unknown): string {
  if (value === undefined) return "";
  const m = parseMatrix(matrixLiteral(value));
  return "error" in m || !m.rows ? "" : `${m.rows}×${m.cols}`;
}

/**
 * The line under a variable's name: its type and what qualifies it, joined by " · ".
 * `number · N·s/rad`, `ƒ kp_theta / 5 · number`, `boolean`, `enum · a | b`, `matrix 2×2`, then `tunable`.
 */
export function typeLine(v: Pick<Variable, "type" | "value" | "expr" | "unit" | "options" | "tunable">): string {
  const parts: string[] = [];
  if (v.expr !== undefined) parts.push(`ƒ ${v.expr}`, v.type);
  else if (v.type === "enum") parts.push(v.options?.length ? `enum · ${v.options.join(" | ")}` : "enum");
  else if (v.type === "matrix") parts.push(["matrix", shape(v.value)].filter(Boolean).join(" "));
  else parts.push(v.type);
  if (v.type === "number" && v.unit) parts.push(v.unit);
  if (v.tunable) parts.push("tunable");
  return parts.join(" · ");
}

/** A value as the row shows it: numbers to 6 digits with a real minus, booleans on / off, a file by its name, "–" for none. */
export function valueText(value: unknown, type?: Variable["type"]): string {
  if (value === undefined || value === null || value === "") return "–";
  if (typeof value === "number") return formatNumber(value, 6);
  if (typeof value === "boolean") return value ? "on" : "off";
  if (type === "matrix") return matrixLiteral(value);
  if (type === "file") return String(value).split(/[\\/]/).pop() || String(value);
  return String(value);
}

/** A named, typed value (#36), used by reference in block params and station props. Exactly one of value and expr. */
export type Variable = {
  /** Letters, digits and _; not t, pi, e or a function's name. */
  name: string;
  /** matrix: a matrix by its rows ("1 2; 3 4"), either a flow file variable or a live Julix variable (source mx). */
  type: "number" | "boolean" | "enum" | "text" | "file" | "matrix";
  /** Of its type: a number, true / false, text (enum: one of options), or matrix rows ("1 2; 3 4"). A live matrix too large to share has none and says why in note. */
  value?: number | boolean | string;
  /** A number or boolean variable's formula over other variables, instead of a value. */
  expr?: string;
  /** A number's unit (m, N, rad…). */
  unit?: string;
  /** UI only: a live variable broadcast by Julix, not saved in the flow file. */
  source?: "mx";
  min?: number;
  max?: number;
  /** How much one nudge in the UI changes it. */
  step?: number;
  /** A whole number. */
  whole?: boolean;
  /** An enum's choices. */
  options?: string[];
  /** One line: what it's for. */
  note?: string;
  /** Where it's listed (Cart-pole, Controller…). */
  group?: string;
  /** Also a control on the Board (a Controls tile), for operators. */
  exposed?: boolean;
  /** Also a control in the run dock. */
  dock?: boolean;
  /** A number or boolean (not a formula) that can change during a run: the blocks bound to it take the new value live if they can. */
  tunable?: boolean;
};

/** The variables of a station (its defaults) or the user's. */
export type Variables = Variable[];
