// @paperboatlab/ui/board: the Board (julix#224 stage 1, moved from Simplicial): a grid of equal cells, sizes and the
// automatic order, kept places, Arrange, tabs, the empty state; removable cards and a drop target when an app turns
// them on; the switch to the Board and back. The layout is plain data in and out (layout.ts); what a card shows is the
// app's, in the kit's Instrument frame (@paperboatlab/ui/plot). Styles: board.css, in ui.css.
//
// And a folder's Boards (paperboat-ui#378, moved from Julix): kept in files (@paperboatlab/ui/board/file), shown in
// place of the app's work, filled by dragging out of its panel, their cards pinned to a run. `useFolderBoards` holds
// them, `FolderBoard` draws the one on view.
export { ArrangeKey, Board, BoardText, fitColumns, GAP, ROW } from "./Board.tsx";
export type { BoardDrop, BoardPage, BoardProps, BoardWords, Removed } from "./Board.tsx";
export { BoardGone } from "./BoardGone.tsx";
export { textBoards } from "./boardStore.ts";
export type { BoardNews, BoardRefusal, BoardStore, BoardFileText, BoardTexts, TextRefusal } from "./boardStore.ts";
export { BoardSwitch, BoardTabs, boardTabs } from "./BoardTabs.tsx";
export { BoardKey, FolderBoard, PinnedRun } from "./FolderBoard.tsx";
export type { CardAt, FolderBoardProps } from "./FolderBoard.tsx";
export { keptLayout, kitCards, putBack, takeOff } from "./folderBoardModel.ts";
export type { BoardCards, OwnFields } from "./folderBoardModel.ts";
export {
  CELLS,
  DEFAULT_COLUMNS,
  MAX_COLUMNS,
  MAX_ROW,
  SIZES,
  SIZE_LABEL,
  addDecoration,
  addTab,
  arrange,
  autoOrder,
  cellsOf,
  defaultSize,
  dropCell,
  editDecoration,
  freshTabName,
  gridColumns,
  layoutOf,
  moveDecoration,
  moveInstrument,
  moveToTab,
  placeCard,
  readLayout,
  removeDecoration,
  removeTab,
  renameTab,
  resizeDecoration,
  resizeInstrument,
  rowsOf,
  setSettings,
  sizeOfSpan,
  spanInstrument,
  tabIsEmpty,
  withoutCard,
} from "./layout.ts";
export type { Arranged, BoardCard, BoardLayout, CardSettings, DecoKind, Placed, PlacedDeco, Size } from "./layout.ts";
export { tokenMs } from "./motion.ts";
export { formatText, inlineInText, mapTexts, renameInText, textUsing } from "./text.ts";
export type { TextPart } from "./text.ts";
export { useFolderBoards } from "./useFolderBoards.ts";
export type { FolderBoards, FolderBoardsOptions, KeptRun } from "./useFolderBoards.ts";
