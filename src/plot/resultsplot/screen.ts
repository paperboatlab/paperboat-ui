// ResultsPlot as an instrument's screen (stage 7: the Scope is ResultsPlot in live mode): the plot alone, its chrome
// the instrument's (a legend, a caption of keys and menus), drawn in the screen's inks (the dark screen and its trace
// colours), its state the instrument's to keep (the mode, the hidden signals, the draw style, log y, the grid, the
// tool, the cursors), and a handle for the instrument's keys (Fit, freeze) and saves (the uPlot drawn).
import type { RefObject } from "react";
import type uPlot from "uplot";
import type { MenuEntry } from "../../menus/Menu.tsx";
import { seriesColor, token } from "../../theme/drawTokens.ts";
import type { Inks } from "./draw.ts";
import type { LiveStatus } from "./live.ts";
import type { PlotMode } from "./model.ts";

/** How a screen draws its traces: lines, lines with a ring at each sample, dots, or a smooth curve through them. */
export type ScreenDraw = "line" | "line+points" | "points" | "smooth";

/** What the instrument does to the plot: fit it (Home: follow the run again), hold it or follow again, its uPlot (the
 * instrument's cursors read its scales), and the plot's More › Export (stage 8: the same items in every app) and Copy
 * picture, for the instrument's own menu and keys. */
export type ScreenHandle = {
  plot: () => uPlot | null;
  home: () => void;
  toggleFreeze: () => void;
  exports: () => MenuEntry[];
  copyPicture: () => void;
};

export type ResultsScreen = {
  mode: PlotMode;
  /** Signals not drawn (each keeps its colour, its place among the signals). */
  hidden: readonly string[];
  draw: ScreenDraw;
  ylog: boolean;
  grid: boolean;
  tool: "pan" | "zoom";
  cursors: [number, number] | null;
  onCursors: (c: [number, number] | null) => void;
  /** Compact: less room around the plot (an instrument at its normal size on a board). */
  small?: boolean;
  /** The live state as the plot has it: following, held, armed or fired, or a finished result. */
  onStatus?: (status: LiveStatus) => void;
  handle?: RefObject<ScreenHandle | null>;
};

/** A screen trace's colour: the screen's own (trace 1 is the accent, live data), by its place. */
export const screenColour = (slot: number, from?: Element | null) =>
  token(`--trace-${(slot % 8) + 1}`, seriesColor(slot, from), from);
/** A screen trace's dash by its place: solid for 1–6, dashed 7–12, dotted from 13 (the legend's line the same). */
export const screenDash = (slot: number) => (slot < 6 ? [] : slot < 12 ? [6, 4] : [1.5, 3]);

/** The screen's inks: its text and grid on the dark screen. */
export function screenInks(el: Element | null): Inks {
  return {
    text: token("--text-on-screen", "#f2f2ee", el),
    muted: token("--text-on-screen-muted", "#5d5d58", el),
    line: token("--grid-line", "#333", el),
    strong: token("--text-on-screen-muted", "#5d5d58", el),
    ink: token("--text-on-screen", "#f2f2ee", el),
    bg: token("--surface-screen", "#050505", el),
    font: token("--font-mono", "monospace", el),
    edited: token("--edited", "#ff9a66", el),
  };
}
