// @paperboatlab/ui/pbr: the Paperboat container (`.pbr`, paperboat docs/pbr/container.md) in TypeScript, held byte for
// byte to the conformance fixtures (test/fixtures/pbr, pinned to a paperboat commit). No React; runs in a page and in
// Node alike. Its first kind, results, is @paperboatlab/ui/results.
//
// It reads and writes whole files. It does not edit one: edits, their marks and Undo go through the pbr service
// (`pbr/client.ts`), so that every app marks them the same way. A file that was edited is read with its marks, and
// writing it again keeps them.
export { PbrError, type PbrReason } from "./error.ts";
export { formatDouble, parseDouble, readDouble } from "./numbers.ts";
export { CsvParser, csvCell, csvLine, parseCsv, type CsvCell } from "./csv.ts";
export {
  CONTAINER_LAYOUT,
  MANIFEST_MAX,
  byUtf8,
  readManifest,
  tomlDate,
  tomlDouble,
  tomlString,
  writeManifest,
  type ManifestLayout,
  type TomlTable,
  type TomlValue,
} from "./manifest.ts";
export { Sha256, sha256Hex } from "./sha256.ts";
export {
  blobBytes,
  memoryBytes,
  rangeStream,
  urlBytes,
  type PbrBytes,
  type PbrFolder,
  type PbrFolderEntry,
} from "./bytes.ts";
export {
  CONTAINER_VERSION,
  Pbr,
  parseVersion,
  pbrHead,
  readPbr,
  sourceState,
  type PbrHash,
  type PbrInput,
  type PbrPart,
  type ReadPbrOptions,
} from "./container.ts";
export { checkClashes, checkPath, pathProblem } from "./paths.ts";
export { crc32, readZipDirectory, writeZip, zipEntryStream, type ZipEntry, type ZipSource } from "./zip.ts";
export {
  isTextType,
  memoryStore,
  PbrWriter,
  rewritePbr,
  type MemoryStore,
  type PbrChange,
  type PbrPartInfo,
  type PbrPartWriter,
  type PbrStore,
  type PbrWritten,
} from "./write.ts";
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
