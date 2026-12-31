// @paperboatlab/ui: the Paperboat look (agent-docs/rebrand) as React components. Load the styles once:
//   import "@paperboatlab/ui/tokens.css"; import "@paperboatlab/ui/ui.css";
// No app logic here: an app's own canvas, notebooks or pages live in the app.
export { AppMark, setMarkBase } from "./icons/AppMark.tsx";
export { PaperboatLogo } from "./icons/PaperboatLogo.tsx";
export { APPS, FRAMES, FOLD_MS, frameAt, restMs, splashFrame, type App } from "./icons/fold.ts";
export { copyText, newId } from "./plainHttp.ts";
/** The lower-case hex SHA-256 of these bytes, worked out in the page: what `crypto.subtle.digest` would give, which a
 *  page over plain http has not. */
export { sha256Hex } from "./pbr/sha256.ts";
export { Console, ConsoleWindow, logText, type ConsoleWindowTab, type Log } from "./feedback/Console.tsx";
export { useFollowEnd } from "./feedback/followEnd.tsx";
export { Dialog, type DialogType } from "./dialogs/Dialog.tsx";
export { DialogList, DialogSide, DialogWork } from "./dialogs/windowSlots.tsx";
export { AskDialog, type Ask } from "./dialogs/AskDialog.tsx";
export { FloatingWindow } from "./dialogs/floating.tsx";
export { ChoiceList, type Choice, type ChoiceFind } from "./controls/ChoiceList.tsx";
export { type DropPlace, type GripPressed, placeAt, pressGrip } from "./controls/gripDrag.ts";
export { ItemList, type ItemListProps, type ListItem } from "./controls/ItemList.tsx";
export { moveItems, type ItemPress } from "./controls/itemListModel.ts";
export {
  PictureCard,
  PictureCardGroup,
  useCardPicks,
  type PictureCardProps,
  type PictureCardState,
} from "./controls/PictureCard.tsx";
export { About } from "./help/About.tsx";
export { appName, builtOn, versionInfo, KIT_CREDITS, FONT_CREDITS, type Credit } from "./help/aboutModel.ts";
export { Icon } from "./icons/Icon.tsx";
export { ICONS, type IconName } from "./icons/iconSet.ts";
export { Key, RemoveKey, type KeyProps } from "./controls/Key.tsx";
export { FindField } from "./controls/FindField.tsx";
export { hubsWindow, WindowKeys, windowControls, type WindowControls } from "./layout/WindowKeys.tsx";
export { Menu, MenuKey, type MenuEntry, type MenuItem } from "./menus/Menu.tsx";
export {
  ActionMenu,
  ActionKey,
  type ActionKeyProps,
  type ActionMenuProps,
  type ActionPoint,
} from "./menus/ActionMenu.tsx";
export { SplitKey } from "./menus/SplitKey.tsx";
export { MenuBar, menuEntries } from "./menus/MenuBar.tsx";
export { ariaKeys, BAR_FITS, fitBar, iconsOnly, splitTitle, tipOf, useBarFit } from "./menus/barFit.ts";
export { tipsRef } from "./menus/tips.ts";
export {
  Popover,
  placeFloat,
  useFloat,
  type FloatAlign,
  type FloatOptions,
  type FloatPlace,
  type FloatSide,
} from "./dialogs/Popover.tsx";
export { CursorIndicator, type CursorIndicatorProps } from "./dialogs/CursorIndicator.tsx";
export {
  CURSOR_GAP,
  CURSOR_MARGIN,
  normalizeCursorAnchor,
  placeCursor,
  resolveCursorBadges,
  type CursorAlign,
  type CursorAnchor,
  type CursorBadge,
  type CursorGlyphStyle,
  type CursorPlace,
  type CursorPlacement,
  type CursorPoint,
  type CursorRect,
  type CursorTone,
} from "./dialogs/cursorIndicatorModel.ts";
export {
  FormatBar,
  type FormatBarEntry,
  type FormatBarItem,
  type FormatBarProps,
  type FormatBarRect,
  type FormatBarSeparator,
  type FormatBarStyle,
} from "./dialogs/FormatBar.tsx";
export { Panel, usePanelWidth, type PanelContent } from "./layout/Panel.tsx";
export { usePanelShown } from "./layout/panelShown.ts";
export { ToolBar } from "./layout/ToolBar.tsx";
export { Split } from "./layout/Split.tsx";
export {
  resolveSize,
  keySize,
  maxSize,
  SPLIT_SNAP,
  SPLIT_STEP,
  SPLIT_STEP_BIG,
  type SplitLimits,
} from "./layout/splitModel.ts";
export { PanelsKey, type PaneRect, type PanelChoice } from "./layout/PanelsKey.tsx";
export {
  focusCollapse,
  focusCommand,
  focusHeld,
  focusRestore,
  isFocusKey,
  useFocusMode,
  FOCUS_CHORD,
  FOCUS_KEYS,
  type PanelsHidden,
} from "./layout/focusMode.ts";
export { fitPanels, openedOrder, panelOverlayOpen, usePanelFit, RAIL_BREAK, SLIM_WIDTH } from "./layout/panelFit.ts";
export { Pill, Tag, type PillState } from "./controls/Pill.tsx";
export { NameTags } from "./controls/NameTags.tsx";
export { textPointers, type TextPointer } from "./people/textPointers.ts";
export { PersonDisc, type PersonState } from "./people/PersonDisc.tsx";
export { seriesColor } from "./theme/drawTokens.ts";
export { PeopleMenu, type PeopleMenuRow } from "./people/PeopleMenu.tsx";
export { filePeople, peopleRows, type PersonAt } from "./people/peopleRows.ts";
export { INITIALS_MAX, PERSON_COLORS, personColor, personInitials } from "./people/personModel.ts";
export { Rail, type RailItem } from "./layout/Rail.tsx";
export { PageRail, type PageRailItem } from "./layout/PageRail.tsx";
export { Dock, DebugDock, DEBUG_KEYS, type DockProps, type DebugDockProps } from "./runtimes/Dock.tsx";
export {
  Notch,
  NotchChip,
  NotchError,
  NotchKey,
  NotchRider,
  NotchSep,
  NotchTime,
  NotchWell,
  useTicker,
  type NotchProps,
  type NotchAvoid,
  type NotchHandle,
  type NotchWellState,
} from "./runtimes/Notch.tsx";
export {
  NOTCH_SIZE,
  NOTCH_IDLE_MS,
  NOTCH_SIDE,
  NOTCH_SPIN_RING,
  notchControl,
  notchDrops,
  notchGeometry,
  notchPath,
  notchTimer,
  type NotchSize,
  type NotchEdge,
  type NotchGeometry,
  type NotchPeek,
  type NotchOwner,
  type NotchPlace,
} from "./runtimes/notchModel.ts";
export { Search, type SearchItem } from "./commands/Search.tsx";
export { NOT_INSTALLED, type Picked } from "./commands/panel.ts";
export { Spinner, useAfter } from "./icons/Spinner.tsx";
export { Splash } from "./icons/Splash.tsx";
export { GLYPH_FRAMES, GLYPH_FALLBACK, GLYPH_FRAME_MS, glyphFrame } from "./glyphs.ts";
export { Segmented, Tabs, Switch } from "./controls/controls.tsx";
export { Slider } from "./controls/Slider.tsx";
export { Select, type SelectOption } from "./controls/Select.tsx";
export { PickKey, type PickOption } from "./controls/PickKey.tsx";
export { ColorKey, ColorWheel, type ColorChange, type ReadyColor } from "./controls/ColorWheel.tsx";
export { colorTone, parseColor } from "./controls/colorModel.ts";
export { colorOf } from "./controls/colorOf.ts";
export { Notifications, Toasts, useToasts, type Note, type Toast } from "./feedback/Toasts.tsx";
export { RuntimeMark, RuntimesKey, type RuntimesKeyProps } from "./runtimes/RuntimesKey.tsx";
export {
  runtimeIcon,
  runtimeLine,
  runtimeLogo,
  runtimesLabel,
  runtimesSummary,
  sessionRuntime,
  STATE_WORDS,
  type Runtime,
  type RuntimeSession,
  type RuntimeState,
  type RuntimesSummary,
} from "./runtimes/runtimes.ts";
export { useRuntimesPeek } from "./runtimes/runtimesPeek.ts";
export {
  createEngineNotices,
  engineEventOf,
  engineName,
  engineNews,
  leaseEvent,
  resetEngineNotices,
  runtimeTitle,
  type EngineEvent,
  type EngineNoticeOptions,
  type EngineNotices,
} from "./runtimes/engineNotices.ts";
export { useEngineNotices } from "./runtimes/useEngineNotices.ts";
export { clockTime, shortWhen, type ShortWhenOptions, type WhenDate } from "./values/when.ts";
export { ago, copiedToast, failedToast, record, LOG_MAX, type ToastNews } from "./feedback/toastModel.ts";
export { firstLine } from "./feedback/details.ts";
export { applyTheme } from "./theme/themeTransition.ts";
export { isTheme, ThemePicker, ThemePreview, THEMES, useTheme, useThemeVersion, type Theme } from "./theme/theme.tsx";
export {
  AppSettings,
  ChoiceCards,
  GeneralSettings,
  Settings,
  SettingRow,
  SettingsNav,
  SettingsSection,
  ScaleSetting,
  ShortcutList,
  ThemeSetting,
  type SettingsPage,
} from "./settings/Settings.tsx";
export { settingItems, type FindableSetting } from "./settings/settingItems.ts";
export { TransferDialog, TransferPreview, type TransferTarget } from "./transfer/Transfer.tsx";
export * from "./transfer/transferModel.ts";
export { applyScale, isScale, pageZoom, placeIn, SCALES, useScale, type Placed, type Scale } from "./theme/scale.ts";
export { useDismiss, useFocusReturn } from "./dialogs/dismiss.tsx";
export { useInWindow } from "./dialogs/inWindow.ts";
export { tickets, useTickets } from "./hooks/useTickets.ts";
export { dialogOpen } from "./dialogs/modal.ts";
export * from "./commands/commands.ts";
export { oneRowPerId, type RowWords } from "./commands/commandWords.ts";
export { commandItems, exampleFooter, firstSteps, type CommandItemsOptions } from "./commands/commandItems.ts";
export type { ListRow, Use } from "./commands/listItems.ts";
export { usePaperboatRows, type PaperboatRowsOptions } from "./commands/usePaperboatRows.ts";
export { commandsHeld, holdKeys, holdWindow } from "./menus/holdKeys.ts";
export type { HeldKeys } from "./menus/holdKeys.ts";
// commands.ts's `Menu` (a menu of the bar) is shadowed by the Menu component above: export it by another name.
export type { Menu as CommandMenu } from "./commands/commands.ts";
export { download } from "./controls/download.ts";
export { DraftKeys } from "./controls/DraftKeys.tsx";
export { LiveStatus } from "./controls/LiveStatus.tsx";
export { CommandLine } from "./controls/CommandLine.tsx";
export { NumberField, parseNumber } from "./controls/NumberField.tsx";
export { TextField } from "./controls/TextField.tsx";
export { composing } from "./controls/composing.ts";
export { Banner } from "./feedback/Banner.tsx";
export { NoConnection } from "./feedback/NoConnection.tsx";
export { ExampleBanner } from "./offers/ExampleBanner.tsx";
export { WebPageBar } from "./offers/WebPageBar.tsx";
export { PAGE_ROUTE, isWebPage, openInBrowser, pageUrl, webPageItem } from "./offers/webPage.ts";
export {
  ExampleOffer,
  type ExampleOfferAdapter,
  type ExampleOfferProps,
  type ExampleOfferStep,
} from "./offers/ExampleOffer.tsx";
export { AppOffer } from "./offers/AppOffer.tsx";
export { appOffer, type NeedsApp } from "./offers/appOfferModel.ts";
export { OfferAdds, PackageOffer, type OfferRow } from "./offers/PackageOffer.tsx";
export {
  copyExampleTo,
  exampleCopied,
  exampleNotCopied,
  useExampleOffer,
  type OfferedExample,
} from "./offers/useExampleOffer.ts";
export {
  indexRows,
  markedInName,
  searchRows,
  type SearchFound,
  type SearchHit,
  type SearchIndex,
  type SearchRow,
  type SearchStep,
} from "./commands/searchEngine.ts";
export { formatBytes, formatNumber, minus, MINUS, readNumber } from "./values/format.ts";
export { rank } from "./commands/rank.ts";
export { indexAhead } from "./commands/searchList.ts";
export { parseToml, patchToml, formatToml, type TomlTable, type TomlValue } from "./settings/toml.ts";
export { readStored, writeStored } from "./settings/storage.ts";
export { HelpWindow, sanitizeHtml } from "./help/Help.tsx";
export * from "./help/helpModel.ts";
export { DocsScope, HelpScope, useDocs, useHelpId, useLearnMore } from "./help/HelpScope.tsx";
export * from "./feedback/catalogue.ts";
export { appDocs } from "./help/appDocs.ts";
export { guideItems, type GuidePage } from "./help/guideItems.ts";
export { catalogue, type Catalogue, type Said } from "./messages-server.js";
export * from "./help/docs.ts";
export * from "./help/guideHelp.ts";
export { MessageCard, MessageList } from "./feedback/Messages.tsx";
export * from "./feedback/messagesModel.ts";
export { VariableEditor } from "./values/ValueTable.tsx";
export { VariableList, VariableGroup, VariableRow } from "./values/VariableList.tsx";
export { typeLine, valueText } from "./values/variables.ts";
export * from "./values/valueTableModel.ts";
export { compareVersions, newerRelease } from "./offers/versions.ts";
export { mathHtml, loadMath, mathLoaded, INLINE_MATH, type MathRender } from "./values/math.ts";
