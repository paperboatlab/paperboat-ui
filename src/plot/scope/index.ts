// The Scope: Paperboat's study instrument, shared so Simplicial's Board and Articula show the
// same one (time / xy / fft, trigger, cursors, zoom, freeze, draw styles, CSV and PNG export). Its screen is
// ResultsPlot in live mode (stage 7); its props are its own.
export { Scope } from "./Scope.tsx";
export { scopeWidget } from "./scopeWidget.ts";
export type { ScopeMode, TimeSpanMode, ScopeTool, DrawStyle, Trigger, ScopeSettings } from "./Scope.tsx";
export type { ScopeChannel, ScopeSamples, TapPort } from "./types.ts";
export { findTrigger, spectrum, stats, toCsv, valueAt } from "../../scope/math.ts";
