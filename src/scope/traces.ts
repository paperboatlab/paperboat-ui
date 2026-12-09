// How the Scope draws a channel and labels it: its modes and draw styles, a trace's colour and dash by its place
// (the legend's line the same), a lane's tick label, and a channel's newest value.
import { seriesColor, token } from "../drawTokens.ts";
import { formatNumber } from "../format.ts";
import type { DrawStyle, ScopeMode } from "./types.ts";

export const MODES: ScopeMode[] = ["time", "xy", "fft"];
export const DRAWS: DrawStyle[] = ["line", "line+points", "points", "smooth"];
/** Channel k: trace colour k mod 8 (the screen's own: trace 1 is the accent, live data), the same as its
    legend line; solid for 1–6, dashed 7–12, dotted from 13. */
export const dashOf = (k: number) => (k < 6 ? [] : k < 12 ? [6, 4] : [1.5, 3]);
export const colourOf = (k: number, _css: CSSStyleDeclaration, from?: Element | null) =>
  token(`--trace-${(k % 8) + 1}`, seriesColor(k, from), from);
/** A lane's tick label: short, with a true minus. */
export const tick = (v: number) => formatNumber(v);
export const lastOf = (buf: { values: ArrayLike<number> }) => buf.values[buf.values.length - 1];
