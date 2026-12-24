// @paperboatlab/ui/pbr/node: the whole TypeScript library of the Paperboat container and its results kind, held byte
// for byte to the conformance fixtures (test/fixtures/pbr, pinned to a paperboat commit), for Node tools that work with
// no paperboatd: a static renderer, a script, a test. It has what @paperboatlab/ui/pbr and /results have, and the
// reader and writer of the files.
//
// It reads and writes whole files. It does not edit one: edits, their marks and Undo go through the pbr service
// (`pbrClient`), so that every app marks them the same way. A file that was edited is read with its marks, and writing
// it again keeps them.
export * from "./index.ts";
export {
  CONTAINER_LAYOUT,
  MANIFEST_MAX,
  readManifest,
  tomlDouble,
  tomlString,
  writeManifest,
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
export * from "../results/index.ts";
export { readResults, Results } from "../results/resultsRead.ts";
export { COPY_LIMIT, LOG_FIRST, LOG_LAST, ResultsWriter } from "../results/resultsWrite.ts";
export { csvResults } from "../results/csvImport.ts";
export { type Dsres, type DsresVariable, dsresResults, readDsres, unitOf } from "../results/dsres.ts";
export { resultsSubset, type ResultsSubsetOptions } from "../results/resultsExport.ts";
