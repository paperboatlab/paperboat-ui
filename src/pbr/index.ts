// @paperboatlab/ui/pbr: the Paperboat container (`.pbr`, paperboat docs/pbr/container.md) in TypeScript, held byte for
// byte to the conformance fixtures (test/fixtures/pbr, pinned to a paperboat commit). No React; runs in a page and in
// Node alike. Its first kind, results, is @paperboatlab/ui/results.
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
