// The types of exportFiles.js (`@paperboatlab/ui/export/files`): the docs export's node half, Node only, in plain JavaScript.
/// <reference types="node" />

/** The files that differ from `dir`'s: changed, missing, or there but no longer made (a .json only). */
export function staleExport(dir: string, files: Record<string, string>): string[];

/** Writes `files` to `dir` (and removes a .json there it no longer makes), or with `check` only says what is stale.
 *  Returns the process's exit code. */
export function writeExport(dir: string, files: Record<string, string>, check: boolean): number;

/** An app's `npm run docs:export`: bundles `entry` (TypeScript that exports `files`, docsExport's result, made from the
 *  page's own modules) with esbuild as the browser gets them, runs it, and writes or checks `<root>/docs/export/`, or
 *  `dir` (a repository with two apps' exports: paperboat's CLI and its Launcher). */
export function runDocsExport(o: { root: string; entry: string; dir?: string; check?: boolean }): Promise<number>;
