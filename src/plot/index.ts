// Shared plot primitives. The Scope is the live instrument; Plot2D/HeatFigure are the MATLAB
// figure; ResultsPlot draws a finished results file; the Station owns the 3D stage, with these colour maps and colour bar.
export { Scope, scopeWidget, findTrigger, spectrum, stats, toCsv, valueAt } from "./scope/index.ts";
export type { ScopeMode, TimeSpanMode, ScopeTool, DrawStyle, Trigger, ScopeSettings } from "./scope/index.ts";
export type { ScopeChannel, ScopeSamples, TapPort } from "./scope/index.ts";
export { Instrument, InstrumentIdle } from "./Instrument.tsx";
export type { InstrumentProps } from "./Instrument.tsx";
export { Sparkline } from "./Sparkline.tsx";
export type { SparklineProps } from "./Sparkline.tsx";
export { Heatmap } from "./Heatmap.tsx";
export type { HeatmapProps } from "./Heatmap.tsx";
export { Scatter } from "./Scatter.tsx";
export type { ScatterProps } from "./Scatter.tsx";
export { Plot2D } from "./Plot2D.tsx";
export { NamesLine, type NamesLineProps } from "./NamesLine.tsx";
export { seriesColor } from "../theme/drawTokens.ts";
export { isDarkColor, paperClass } from "./paper.ts";
export type {
  Plot2DProps,
  PlotAxes,
  PlotSeries,
  PlotLegend,
  PlotLegendEntry,
  PlotText,
  PlotViewLimits,
  PlotViewState,
} from "./Plot2D.tsx";
export { drawMarkerSymbol, drawPlotLayers, layersBounds, sampleLayersAtX, sampleLayersHover } from "./layers2d.ts";
export type { NumericArray, Plot2DLayer, Plot2DLayerBase } from "./layers2d.ts";
export { HeatFigure } from "./HeatFigure.tsx";
export type { HeatFigureProps } from "./HeatFigure.tsx";
export { Colorbar } from "./Colorbar.tsx";
export type { ColorbarProps } from "./Colorbar.tsx";
export { TexText, texParts, texToMath } from "./TexText.tsx";
export type { Interpreter, TexTextProps } from "./TexText.tsx";
export { MATLAB_COLORS, colormapCss, colormapStops, rgbHex, sampleColormap } from "./colormaps.ts";
export { niceTicks, tickLabels, tickText } from "./ticks.ts";
export { formatCoord } from "./core/interact.ts";
export { PlotLink } from "./core/link.ts";
export { PlotFigure } from "./resultsplot/together.ts";
export { MinMax } from "./core/thin.ts";
// The plots' row and bar, for a plot an app draws itself (bar/).
export { PlotBar, type PlotBarProps, type PlotTool } from "./bar/PlotBar.tsx";
export { PlotCaption } from "./bar/PlotCaption.tsx";
export { FoldedTools, FoldedView, PlotPopover, PlotRow, usePlotMenu } from "./bar/PlotMore.tsx";
export { useShort } from "./bar/short.ts";
export { ResultsPlot } from "./ResultsPlot.tsx";
export type { ResultsPlotFile, ResultsPlotProps, ResultsShown } from "./ResultsPlot.tsx";
export { type CsvPlot, shownCsv } from "./resultsplot/shownCsv.ts";
export { type Playhead, playOn, startOrStop, usePlayClock } from "./playback.ts";
export { SignalPicker } from "./resultsplot/ResultsPicker.tsx";
export { fileStem, pictureInks, type ResultsSave, svgPng, useResultsExport } from "./ResultsExport.tsx";
export { SaveResults, type SaveResultsProps } from "./SaveResults.tsx";
export { EditedChip, type EditedChipProps } from "./EditedChip.tsx";
export { bitIdentical, viewFrom, viewTable } from "./resultsplot/model.ts";
export type { PlotLayout, PlotMode, PlotView, TraceLine } from "./resultsplot/model.ts";
export { conversion, displayChoices } from "./resultsplot/units.ts";
export { DEFAULT_WINDOW, liveRange, liveStatus, windowOf } from "./resultsplot/live.ts";
export type { LiveSpan, LiveStatus, LiveTrigger } from "./resultsplot/live.ts";
export type { ResultsInput } from "./resultsplot/traces.ts";
export {
  GraphInstrument,
  DisplayInstrument,
  LampInstrument,
  SwitchInstrument,
  ChoiceInstrument,
  SpeakerInstrument,
  ImageInstrument,
  SliderInstrument,
  KnobInstrument,
  GaugeInstrument,
  LevelInstrument,
} from "./InstrumentFaces.tsx";
export type {
  GraphInstrumentProps,
  DisplayInstrumentProps,
  LampInstrumentProps,
  SwitchInstrumentProps,
  ChoiceInstrumentProps,
  SpeakerInstrumentProps,
  ImageInstrumentProps,
  SliderInstrumentProps,
  KnobInstrumentProps,
  GaugeInstrumentProps,
  LevelInstrumentProps,
} from "./InstrumentFaces.tsx";
export { readout, graphValue, isPicture, smallGrid, SHOWN, GRID_BY_SIZE } from "./readout.ts";
export type { Readout, Grid } from "./readout.ts";
