// @paperboatlab/ui/results: the results kind of the Paperboat container (paperboat docs/pbr/results.md), on
// @paperboatlab/ui/pbr: `readResults` (tables row by row or whole, events, parameters, the log), `ResultsWriter`, and
// `LiveResults`, a running simulation's results with a reader's shape; `openResults` and `createResults`, a file read
// and written through the pbr service; import and export (CSV, MAT, a subset, an SVG).
// No React; runs in a page and in Node alike. Held to the conformance fixtures in test/fixtures/pbr.
export * from "./resultsLayout.ts";
export { isLive, type LiveColumn, LiveResults } from "./resultsLive.ts";
export {
  describeResults,
  readResults,
  Results,
  type ResultsCell,
  type ResultsColumn,
  type ResultsRecord,
  type ResultsSignal,
  type ResultsTable,
} from "./resultsRead.ts";
export { createResults, openResults, RemoteResults, RemoteResultsWriter, type ResultsThin } from "./resultsRemote.ts";
export {
  COPY_LIMIT,
  LOG_FIRST,
  LOG_LAST,
  ResultsWriter,
  type ResultsEvent,
  type ResultsLogLine,
  type ResultsParameter,
  type ResultsTableWriter,
  type ResultsValue,
} from "./resultsWrite.ts";
export { type CsvSignal, csvHeader, csvResults, signalsCsv } from "./csv.ts";
export {
  type Dsres,
  type DsresVariable,
  dsresResults,
  type MatParameter,
  type MatSignal,
  type MatValue,
  matName,
  readDsres,
  unitOf,
  resultsMat,
  writeMat,
} from "./mat.ts";
export { resultsSubset, type ResultsSubsetOptions } from "./resultsExport.ts";
export {
  drawnFigure,
  figureSvg,
  padded,
  resultsSvg,
  type ResultsSvgOptions,
  SVG_INKS,
  type SvgAxis,
  type SvgFigure,
  type SvgInks,
  type SvgSeries,
  type SvgSize,
} from "./svg.ts";
