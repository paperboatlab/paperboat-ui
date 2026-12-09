// A part's path, as the container allows it (paperboat docs/pbr/container.md 1.2): UTF-8 in NFC, relative, `/`
// between names, no name a system can't hold, no two paths that differ only by case. A reader refuses a container that
// breaks one, naming the path; a writer refuses to write one.
import { PbrError } from "./error.ts";

const utf8 = new TextEncoder();
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it refuses
const BAD_CHAR = /[\\:<>"|?*\u0000-\u001f\u007f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

/** Why a path breaks the rules, or undefined when it keeps them. */
export function pathProblem(path: string): string | undefined {
  if (path === "") return "an empty path";
  if (path.normalize("NFC") !== path) return "not in Unicode NFC";
  if (utf8.encode(path).length > 255) return "longer than 255 bytes";
  if (path.startsWith("/")) return "absolute";
  const bad = BAD_CHAR.exec(path);
  if (bad) return `holds ${JSON.stringify(bad[0])}`;
  for (const name of path.split("/")) {
    if (name === "" || name === "." || name === "..") return `holds the name ${JSON.stringify(name)}`;
    if (RESERVED.test(name)) return `holds ${name}, a name Windows reserves`;
    if (name.endsWith(" ") || name.endsWith("."))
      return `holds ${JSON.stringify(name)}, which ends in a space or a dot`;
  }
  return undefined;
}

/** Throws a `PbrError` (`path`) for a path that breaks the rules. */
export function checkPath(path: string): void {
  const problem = pathProblem(path);
  if (problem) throw new PbrError("path", `the part ${JSON.stringify(path)}: ${problem}`);
}

/** Throws a `PbrError` (`path`) when two paths are the same, or differ only by case (Unicode's default lower-case
 * mapping, as `toLowerCase`). */
export function checkClashes(paths: Iterable<string>): void {
  const seen = new Map<string, string>();
  for (const p of paths) {
    const key = p.toLowerCase();
    const other = seen.get(key);
    if (other !== undefined)
      throw new PbrError(
        "path",
        other === p
          ? `the part ${JSON.stringify(p)} is in the container twice`
          : `the parts ${JSON.stringify(other)} and ${JSON.stringify(p)} differ only by case`,
      );
    seen.set(key, p);
  }
}
