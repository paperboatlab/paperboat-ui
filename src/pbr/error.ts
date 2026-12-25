// What the pbr library throws when a container can't be read or written as the spec says (paperboat
// docs/pbr/container.md): one class, with a one-word reason an app can switch on and a message a person can read.

/** Why a container was refused: the words the conformance fixtures use (`not-container`, `path`, `link`, `method`,
 * `version`), the library's own for what else goes wrong (`import`: a CSV or MAT file that can't become one), and the
 * pbr service's codes for what only it refuses (api.md 1.4, `PbrServiceError`). */
export type PbrReason =
  | "not-container"
  | "path"
  | "link"
  | "method"
  | "version"
  | "zip"
  | "manifest"
  | "number"
  | "csv"
  | "missing"
  | "io"
  | "import"
  | "refused"
  | "conflict"
  | "exists"
  | "hash"
  | "limit"
  | "invalid";

/** An error of the pbr library: `reason` is one word, `needs` the container version a newer file names. */
export class PbrError extends Error {
  readonly reason: PbrReason;
  readonly needs?: string;
  constructor(reason: PbrReason, message: string, needs?: string) {
    super(message);
    this.name = "PbrError";
    this.reason = reason;
    if (needs !== undefined) this.needs = needs;
  }
}
