// @paperboatlab/ui/pbr: the Paperboat container (`.pbr`, paperboat docs/pbr/container.md) as a page works with it: the
// client of paperboatd's pbr service, which reads, writes and edits the files, and the text forms of their values. No
// React. The reader and writer of the files themselves are @paperboatlab/ui/pbr/node, for Node tools with no
// paperboatd; a page carries neither. Its first kind, results, is @paperboatlab/ui/results.
export { PbrError, type PbrReason } from "./error.ts";
export { formatDouble, parseDouble, readDouble } from "./numbers.ts";
export { CsvParser, csvCell, csvFileRows, csvLine, parseCsv, type CsvCell } from "./csv.ts";
export { byUtf8, tomlDate, type ManifestLayout, type TomlTable, type TomlValue } from "./manifest.ts";
export { parseVersion } from "./version.ts";
export {
  PBR_EVENTS,
  PbrServiceError,
  pbrClient,
  type PbrClient,
  type PbrClientOptions,
  type PbrEvent,
  type PbrEventName,
  type PbrEventSource,
  type PbrFile,
  type PbrWriting,
} from "./client.ts";
export { readFrames, writeFrame, type Frame, type FrameColumn } from "./frames.ts";
export type * from "./answers.ts";
