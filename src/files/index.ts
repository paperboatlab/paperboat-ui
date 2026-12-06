// The file tree (§14) and the rail around it, for every app with files.
export { FileRail } from "./FileRail.tsx";
export { FileTree } from "./FileTree.tsx";
export type { FileActions, FileEntry, FileLabels, FileTreeHandle } from "./FileTree.tsx";
export { extOf, fileIconFor, mediaOf, AUDIO_EXTS, IMAGE_EXTS, VIDEO_EXTS, type FileTone } from "./types.ts";
export { dropTarget, parentsOf } from "./tree.ts";
