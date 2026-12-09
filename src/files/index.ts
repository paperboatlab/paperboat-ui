// The file tree (§14) and the rail around it, for every app with files.
export { FileRail } from "./FileRail.tsx";
export { FileTree } from "./FileTree.tsx";
export type { FileActions, FileEntry, FileLabels, FileTreeHandle, OpenWay } from "./FileTree.tsx";
export { extOf, fileIconFor, mediaOf, AUDIO_EXTS, IMAGE_EXTS, VIDEO_EXTS, type FileTone } from "../icons/fileTypes.ts";
export { choose, dropSpot, dropTarget, parentsOf, reorderOk, type ChooseHow, type DropSpot } from "./tree.ts";
export {
  FileHistory,
  FILE_STEPS,
  editUndoLabels,
  fileStepMenu,
  stepLabel,
  trackUndoFocus,
  undoFocus,
  useFileHistory,
  type FileFollow,
  type FileHistoryOptions,
  type FileOpReason,
  type FileOps,
  type FileStep,
  type Made,
  type Moved,
  type Stamp,
  type Trashed,
} from "./history.ts";
export { FilesMoreKey, Trash, TrashDialog, keptWords, trashMenuItem, type TrashItem } from "./Trash.tsx";
