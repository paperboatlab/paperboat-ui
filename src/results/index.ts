// @paperboatlab/ui/results: the results kind of the Paperboat container (paperboat docs/pbr/results.md), on
// @paperboatlab/ui/pbr: `readResults` (tables row by row or whole, events, parameters, the log) and `ResultsWriter`.
// No React; runs in a page and in Node alike. Held to the conformance fixtures in test/fixtures/pbr.
export * from "./resultsLayout.ts";
export {
  readResults,
  Results,
  type ResultsCell,
  type ResultsColumn,
  type ResultsRecord,
  type ResultsSignal,
  type ResultsTable,
} from "./resultsRead.ts";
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
