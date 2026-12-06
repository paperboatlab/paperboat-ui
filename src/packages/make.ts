// Make a package's words (paperboat#259, P7): the licence it starts with and the dialog's title. Pure: the dialog is
// MakePackageDialog.tsx, and `paperboat package make` does the work.

/** The kinds that are code: what they become is MIT by default. Every other (models, subsystems, templates) is
 *  CC-BY-4.0 (RFC §6.5). */
const CODE = new Set(["julia-package", "toolkit", "runtime", "python-package"]);

/** The licence Make starts with for these add-on kinds: "CC-BY-4.0", "MIT", or "CC-BY-4.0 AND MIT" for a mix. */
export function defaultLicence(kinds: string[]): string {
  const code = kinds.some((k) => CODE.has(k)), other = kinds.some((k) => !CODE.has(k));
  return code && other ? "CC-BY-4.0 AND MIT" : code ? "MIT" : "CC-BY-4.0";
}

/** The licences the dialog offers; a user package is always free. */
export const LICENCES = ["CC-BY-4.0 AND MIT", "CC-BY-4.0", "MIT", "Apache-2.0", "GPL-3.0-only", "CC0-1.0"] as const;

/** Why `name` can't be a package's, in the CLI's words: exactly what `paperboat package make` takes (a-z, 0-9 and -,
 *  at most 64, as paperboat/lib's kPackageName), so Make is never on for a name that then fails (review of
 *  paperboat#339). "" while there is none yet; null when it is one. */
export function packageNameWhy(name: string): string | null {
  if (!name) return "";
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(name) ? null : `${name} isn't a package name: a-z, 0-9 and -`;
}

/** "Make a package" (the Launcher), "Make a package from 2 files" (an app's selection). */
export function makeTitle(files: number): string {
  return files ? `Make a package from ${files} file${files === 1 ? "" : "s"}` : "Make a package";
}
