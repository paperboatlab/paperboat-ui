// A file's icon and colour by its type (brand.html §11): classic Codicons, our formats and languages in
// their app's muted accent, the rest a muted type colour (--file-* tokens).
import type { IconName } from "./iconSet.ts";

export type FileTone =
  | "simplicial"
  | "articula"
  | "julix"
  | "malachite"
  | "folder"
  | "amber"
  | "green"
  | "steel"
  | "rose"
  | "slate";

/** Pictures, videos and sounds by extension: what an app shows as media, and what has the media icon. */
export const IMAGE_EXTS: ReadonlySet<string> = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "bmp"]);
export const VIDEO_EXTS: ReadonlySet<string> = new Set(["mp4", "m4v", "webm", "mov", "ogv"]);
export const AUDIO_EXTS: ReadonlySet<string> = new Set(["mp3", "m4a", "wav", "ogg", "oga", "flac"]);

/** 3D mesh files by extension: what the stage draws (`meshFiles`), and what has the mesh icon. */
export const MESH_EXTS: ReadonlySet<string> = new Set(["stl", "obj", "ply", "glb", "gltf"]);

/** A path's extension, lower case, from its last name only ("v1.2/README" has none); a dotfile (".gitignore") has none. */
export function extOf(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

/** Whether a path is a picture, a video or a sound, by its extension; null for anything else. */
export function mediaOf(path: string): "image" | "video" | "audio" | null {
  const e = extOf(path);
  return IMAGE_EXTS.has(e) ? "image" : VIDEO_EXTS.has(e) ? "video" : AUDIO_EXTS.has(e) ? "audio" : null;
}

const BY_EXT: Record<string, [IconName, FileTone]> = {
  psf: ["mark-simplicial", "simplicial"],
  pst: ["file-zip", "simplicial"], // a station package is an archive (the registry's file-zip), a .psf the flow's mark
  mnb: ["mark-malachite", "malachite"], // our formats: their mark
  mo: ["file-code", "articula"],
  fmu: ["file-zip", "articula"],
  jl: ["file-code", "julix"],
  mx: ["notebook", "julix"],
  py: ["file-code", "steel"],
  toml: ["settings-gear", "slate"],
  json: ["json", "amber"],
  csv: ["table", "green"],
  md: ["markdown", "steel"],
  pdf: ["file-pdf", "rose"],
  html: ["file-code", "steel"],
  ...Object.fromEntries(
    [...IMAGE_EXTS, ...VIDEO_EXTS, ...AUDIO_EXTS].map((e): [string, [IconName, FileTone]] => [
      e,
      ["file-media", "rose"],
    ]),
  ), // pictures, videos, sounds
  ...Object.fromEntries([...MESH_EXTS].map((e): [string, [IconName, FileTone]] => [e, ["file-mesh", "steel"]])),
  zip: ["file-zip", "slate"],
};

/** A Paperboat container's icon by its manifest's `kind` (paperboat docs/pbr/container.md 6.1: every new kind is `.pbr`,
 *  and the manifest, the zip's first entry, says which). A kind not listed here is a Paperboat file. */
const BY_CONTAINER: Record<string, [IconName, FileTone]> = {
  results: ["file-results", "steel"],
};

/** The icon and colour for a file or folder. A `.pbr` takes its icon from `container`, its manifest's `kind` as the
 *  host read it (`pbrHead` in @paperboatlab/ui/pbr); unread, it is results, the container's one kind in 1.0. */
export function fileIconFor(
  name: string,
  kind: "file" | "folder",
  open = false,
  container?: string,
): { icon: IconName; tone: FileTone } {
  if (kind === "folder") return { icon: open ? "folder-opened" : "folder", tone: "folder" };
  const ext = extOf(name);
  const [icon, tone] =
    ext === "pbr"
      ? (BY_CONTAINER[container ?? "results"] ?? ["mark-paperboat", "slate"])
      : (BY_EXT[ext] ?? ["file", "slate"]);
  return { icon, tone };
}
