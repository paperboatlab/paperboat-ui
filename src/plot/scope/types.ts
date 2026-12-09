// The Scope's inputs, without the host: a channel is a label, a unit and its samples.
// Simplicial's Channel (with a TraceBuffer) and an app's run series both fit.

/** The samples a channel plots: parallel time and value arrays. */
export type ScopeSamples = { times: ArrayLike<number>; values: ArrayLike<number> };

/** One plotted line: a label, its colour slot by position, and its samples. */
export type ScopeChannel = {
  /** Unique in the scope; the legend and the hidden list use it. */
  id: string;
  /** What the legend says. */
  label: string;
  unit?: string;
  buf: ScopeSamples;
};

/** An output a monitor can be wired to ("+ tap"): an id the host understands, and what to show. */
export type TapPort = { id: string; label: string; unit?: string };

export type ScopeMode = "time" | "xy" | "fft";
export type TimeSpanMode = "tracking" | "squishing";
export type ScopeTool = "pan" | "zoom";
export type DrawStyle = "line" | "line+points" | "points" | "smooth";
export type Trigger = {
  edge?: "rising" | "falling";
  source: string;
  level: number;
  position?: number;
  single?: boolean;
};
export type ScopeSettings = {
  mode?: ScopeMode;
  timeSpanMode?: TimeSpanMode;
  window?: number;
  grid?: boolean;
  tool?: ScopeTool;
  ylog?: boolean;
  hidden?: string[];
  draw?: DrawStyle;
  trigger?: Trigger;
};
