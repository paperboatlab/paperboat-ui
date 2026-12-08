// The node half of the docs export (docs/export.md), in plain JavaScript (Node won't strip a package's types; its types
// are exportFiles.d.ts; `@paperboatlab/ui/export/files`): every app's `npm run docs:export [-- --check]` is this, given the
// module that makes its files. It writes them to docs/export/, or with --check (CI) writes nothing and fails when one
// differs from what the code makes now, is missing, or is a JSON file there that the code no longer makes.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The files that differ from `dir`'s: changed, missing, or there but no longer made (a .json only). */
export function staleExport(dir, files) {
  const changed = Object.entries(files).filter(([name, text]) => { try { return fs.readFileSync(path.join(dir, name), "utf8") !== text; } catch { return true; } }).map(([n]) => n);
  const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith(".json") && !(n in files)) : [];
  return [...changed, ...extra];
}

/** Writes `files` to `dir` (and removes a .json there it no longer makes), or with `check` only says what is stale.
 *  Returns the process's exit code. */
export function writeExport(dir, files, check) {
  const stale = staleExport(dir, files);
  if (check) {
    if (stale.length) { console.error(`docs/export is stale (${stale.join(", ")}): run npm run docs:export and commit it`); return 1; }
    console.log("docs/export is as the code makes it");
    return 0;
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const n of stale.filter((n) => !(n in files))) fs.rmSync(path.join(dir, n));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  console.log(`docs/export: ${Object.keys(files).join(", ")}`);
  return 0;
}

/** An app's `npm run docs:export`: bundles `entry` (TypeScript that exports `files`, docsExport's result, made from the
 *  page's own modules) with esbuild as the browser gets them (CSS, fonts and images left out), runs it, and writes or
 *  checks `<root>/docs/export/`, or `dir` (a repository with two apps' exports: paperboat's CLI and its Launcher). */
export async function runDocsExport({ root, entry, dir = path.join(root, "docs", "export"), check = process.argv.includes("--check") }) {
  const { build } = await import("esbuild");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "docs-export-"));
  let files;
  try {
    const out = path.join(tmp, "export.mjs");
    await build({
      stdin: { contents: entry, resolveDir: root, loader: "ts" }, bundle: true, platform: "node", format: "esm", outfile: out, jsx: "automatic",
      loader: { ".css": "empty", ".woff2": "empty", ".woff": "empty", ".ttf": "empty", ".png": "empty", ".svg": "empty" }, logLevel: "error",
    });
    ({ files } = await import(pathToFileURL(out).href));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  return writeExport(dir, files, check);
}
