// @paperboatlab/ui/pbr: the Paperboat container (`.pbr`, paperboat docs/pbr/container.md) in TypeScript, held byte for
// byte to the conformance fixtures (test/fixtures/pbr, pinned to a paperboat commit). No React; runs in a page and in
// Node alike. Its first kind, results, is @paperboatlab/ui/results.
export { PbrError, type PbrReason } from "./error.ts";
export { formatDouble, parseDouble, readDouble } from "./numbers.ts";
