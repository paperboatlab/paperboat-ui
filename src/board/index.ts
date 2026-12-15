// @paperboatlab/ui/board: the Board (julix#224 stage 1, moved from Simplicial): a grid of equal cells, sizes and the
// automatic order, kept places, Arrange, tabs, the empty state; removable cards and a drop target when an app turns
// them on; the switch to the Board and back. The layout is plain data in and out (layout.ts); what a card shows is the
// app's, in the kit's Instrument frame (@paperboatlab/ui/plot). Styles: board.css, in ui.css.
export { ArrangeKey, Board, BoardText, fitColumns, GAP, ROW } from "./Board.tsx";
export type { BoardDrop, BoardProps, BoardWords, Removed } from "./Board.tsx";
export { BoardGone } from "./BoardGone.tsx";
export { BoardSwitch, BoardTabs, boardTabs } from "./BoardTabs.tsx";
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
