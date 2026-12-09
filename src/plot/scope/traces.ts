// How the Scope names its modes and draw styles, a channel's colour and dash by its place (the screen's: the legend's
// line the same as its trace), and a channel's newest value.
import { screenColour, screenDash } from "../resultsplot/screen.ts";
import type { DrawStyle, ScopeMode } from "./types.ts";

export const MODES: ScopeMode[] = ["time", "xy", "fft"];
export const DRAWS: DrawStyle[] = ["line", "line+points", "points", "smooth"];
/** Channel k: trace colour k mod 8 (the screen's own: trace 1 is the accent, live data), the same as its
    legend line; solid for 1–6, dashed 7–12, dotted from 13. */
export const dashOf = screenDash;
export const colourOf = (k: number, from?: Element | null) => screenColour(k, from);
export const lastOf = (buf: { values: ArrayLike<number> }) => buf.values[buf.values.length - 1];
