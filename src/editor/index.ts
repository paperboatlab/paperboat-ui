// @paperboatlab/ui/editor: the code editor, its languages (one folder each) and its theme collection.
export {
  Editor,
  DEFAULT_EDITOR_SETTINGS,
  reloadText,
  type EditorPos,
  type EditorProps,
  type EditorSettings,
} from "./Editor.tsx";
export { fileText } from "./lineEndings.ts";
export { DocStates, DOC_LIMITS, type DocLimits, type Kept, type Snapshot } from "./history.ts";
export * from "./language.ts";
export * from "./lang/index.ts";
export * from "./themes/index.ts";
export { highlightRanges } from "./highlight.ts";
export { gitGutter, gitMarks, type GitKind } from "./gitGutter.ts";
export { EditorSettingsPane } from "./EditorSettingsPane.tsx";
export { KEYMAPS, editorKeyCommands } from "./settings.ts";
export {
  editorFromToml,
  editorOf,
  editorPatch,
  useEditorSettings,
  useAppConfig,
  readConfig,
  configTemplate,
  type ConfigStore,
  type ConfigFile,
  type AppConfig,
} from "./useEditorSettings.ts";
export {
  tabMenu,
  tabsToClose,
  afterClose,
  orderTabs,
  revealDelta,
  openTab,
  keepTab,
  keepCommand,
  type TabClose,
  type TabSet,
  type TabActions,
  type TabStrip,
  type OpenHow,
} from "./tabs.ts";
export { TabMenu } from "./TabMenu.tsx";
export { EditorTabs, type EditorTab, type EditorTabsProps } from "./EditorTabs.tsx";
export { livePreview, type Embed, type LivePreviewOptions } from "./livePreview.ts";
export {
  CURSOR_MODES,
  EMPTY_CURSOR_MODE,
  cursorIndicatorPropsOf,
  cursorModeBridge,
  helixModeInfo,
  useCursorMode,
  vimModeInfo,
  type CursorModeInfo,
  type CursorModeKind,
  type CursorModeSnapshot,
  type EditorKeymap,
} from "./cursorMode.ts";
