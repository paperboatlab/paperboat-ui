// @paperboatlab/ui/diff: the shared diff viewer (paperboat-ui#349), for an app that shows what changed between two
// texts (a saved copy beside the current one). Data in, no app logic: DiffView draws rows, diffModel.ts makes them.
// diff.css (in ui.css) holds the styles; the diff roles are in tokens.css.
export { DiffView, type DiffProps } from "./DiffView.tsx";
export {
  collapseSame,
  diffLines,
  diffStats,
  numberRows,
  splitItems,
  splitRows,
  type DiffDisplayItem,
  type DiffKind,
  type DiffMode,
  type DiffRow,
  type SplitDisplayItem,
  type SplitPair,
} from "./diffModel.ts";
