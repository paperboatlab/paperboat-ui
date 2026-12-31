// The numbers a Plot2D shows: uPlot's table of its curves, and whether an app's curves and layers hold other numbers
// than the ones drawn. An app may make their arrays anew at every render, so they are told apart by what is in them.
import uPlot from "uplot";
import { drawableX, isDrawable, LEAST_X } from "../../scope/interact.ts";
import type { Plot2DInput } from "./types.ts";

/** uPlot's data, its x all one value (a first sample alone) given room, 1 to each side: an empty sample at each end,
 * so the range uPlot takes from the data has a width. Of one value it makes its own, 0 to 100 at 0. */
function withRoomX(data: uPlot.AlignedData, log: boolean): uPlot.AlignedData {
  const xs = data[0];
  if (!xs.length || isDrawable(xs[0], xs[xs.length - 1], LEAST_X)) return data;
  const [lo, hi] = drawableX([xs[0], xs[0]], log ? "log" : "value");
  return data.map((col, i) => (i ? [null, ...col, null] : [lo, ...col, hi])) as uPlot.AlignedData;
}

/** The curves as uPlot takes them: one x for all, a column of y each. */
export function tableOf(input: readonly Plot2DInput[], xLog: boolean): uPlot.AlignedData {
  const tables = input.map((s) => [s.x.slice(), s.y.slice()] as unknown as uPlot.AlignedData);
  const joined: uPlot.AlignedData = tables.length === 0 ? [[]] : tables.length === 1 ? tables[0] : uPlot.join(tables);
  return withRoomX(joined, xLog);
}

/** Whether two values hold the same: a list (typed or not) by its elements, an object by its keys. */
export function sameValues(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) || ArrayBuffer.isView(a)) {
    const x = a as ArrayLike<unknown>,
      y = b as ArrayLike<unknown>;
    if (x.length !== y.length) return false;
    // numbers are nearly all of it: compared here, without a call each
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i] && !sameValues(x[i], y[i])) return false;
    return true;
  }
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => sameValues((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  );
}

// a loop of its own, over numbers only: a figure's curves are compared at each of the app's renders
function sameColumn(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Whether the curves have the same points; how they look is another matter (a change there builds the plot anew). */
export const sameCurves = (a: readonly Plot2DInput[], b: readonly Plot2DInput[]) =>
  a === b ||
  (a.length === b.length &&
    a.every((s, i) => sameColumn(s.x, b[i].x) && sameColumn(s.y, b[i].y) && sameValues(s.line, b[i].line)));
