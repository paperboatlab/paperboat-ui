// @paperboatlab/ui/results: the results kind of the Paperboat container (paperboat docs/pbr/results.md), on
// @paperboatlab/ui/pbr: `openResults` and `createResults`, a file read and written through the pbr service;
// `LiveResults`, a running simulation's results with a reader's shape; a live run's CSV and MAT, and the SVG picture.
// No React; runs in a page and in Node alike. The files' own reader and writer are @paperboatlab/ui/pbr/node.
export * from "./resultsLayout.ts";
export {
  endState,
  madeBy,
  resultsFacts,
  type ResultsFacts,
  type ResultsState,
  sourceState,
  viewNamed,
} from "./resultsFacts.ts";
export { isLive, type LiveColumn, LiveResults, type PlainRun } from "./resultsLive.ts";
export {
  describeResults,
  type ResultsCell,
  type ResultsColumn,
  type ResultsRecord,
  type ResultsSignal,
  type ResultsTable,
} from "./resultsShape.ts";
export type { Results } from "./resultsRead.ts";
export { createResults, openResults, RemoteResults, RemoteResultsWriter, type ResultsThin } from "./resultsRemote.ts";
export type {
  ResultsEvent,
  ResultsLogLine,
  ResultsParameter,
  ResultsTableWriter,
  ResultsValue,
} from "./resultsWrite.ts";
export { type CsvSignal, csvHeader, signalsCsv } from "./csv.ts";
export {
  type MatParameter,
  type MatSignal,
  type MatValue,
  matName,
  resultsMat,
  writeMat,
} from "./mat.ts";
export {
  drawnFigure,
  figureSvg,
  padded,
  resultsFigure,
  type ResultsFigureOptions,
  resultsSvg,
  type ResultsSvgOptions,
  SVG_INKS,
  type SvgAxis,
  type SvgFigure,
  type SvgInks,
  type SvgSeries,
  type SvgSize,
} from "./svg.ts";
