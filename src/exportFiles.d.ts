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
export function runDocsExport(o: {
  root: string;
  entry: string;
  dir?: string;
  check?: boolean;
  /** A C++ server's messages: `file` (from `root`) is written as cppMessages makes it, from messages.json, and checked. */
  cpp?: { file: string; namespace: string; source: string };
}): Promise<number>;

/** The docs version a build opens: `version` (package.json's) when the commit is that release's tag, else "next". */
export function docsVersion(root: string, version?: string): string;

/** A C++ server's messages header: the catalogue's `server` messages, and `say(id, values)` throwing a `Said`. */
export function cppMessages(o: {
  namespace: string;
  source: string;
  messages: readonly { id: string; from: string; title: string }[];
}): string;
