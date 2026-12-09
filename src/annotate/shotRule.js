// What a server accepts from Screenshot and annotate's Save (screenshotModel.ts names the files): plain JavaScript with no
// imports (its types are shotRule.d.ts), so a page, a Node server (`writeShots` in app-server.js) and the C++ servers'
// copies follow one rule. A file is `screenshots/<name>.webp`, `.png` or `.scene.toml` in the open folder: the name of
// letters, digits, _ . - (not starting with a dot), bytes of that kind (PNG's or WebP's signature; a scene is text with
// no NUL), at most SHOT_MAX. Where it may go (never into an example, never through a link) is the server's to check.

/** The most a screenshot file may hold: 32 MiB (a 4K window as PNG is well under it). */
export const SHOT_MAX = 32 << 20;

/** The folder Save writes into, in the open folder. */
export const SHOTS_DIR = "screenshots";

const SHOT_PATH = /^screenshots\/(?!\.)[\w.-]+\.(webp|png|scene\.toml)$/;

/** The kind of file a screenshot path names (`webp`, `png` or `scene.toml`), or null when it isn't one Save writes. */
export function shotPathKind(path) {
  return SHOT_PATH.exec(path)?.[1] ?? null;
}

/** Whether `path` is one Save writes: `screenshots/<name>.webp|.png|.scene.toml`. */
export function isShotPath(path) {
  return shotPathKind(path) !== null;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const at = (bytes, from, text) => [...text].every((ch, i) => bytes[from + i] === ch.charCodeAt(0));

/** The kind `bytes` are when they are what `path` names (and no bigger than SHOT_MAX), else null. */
export function shotKind(path, bytes) {
  const kind = shotPathKind(path);
  if (!kind || bytes.length > SHOT_MAX) return null;
  const ok =
    kind === "png"
      ? PNG.every((b, i) => bytes[i] === b)
      : kind === "webp"
        ? bytes.length >= 12 && at(bytes, 0, "RIFF") && at(bytes, 8, "WEBP")
        : !bytes.includes(0);
  return ok ? kind : null;
}
