// @paperboatlab/ui: the Paperboat look (agent-docs/rebrand) as React components. Load the styles once:
//   import "@paperboatlab/ui/tokens.css"; import "@paperboatlab/ui/ui.css";
// No app logic here: an app's own canvas, notebooks or pages live in the app.
export { AppMark } from "./AppMark.tsx";
export { APPS, FRAMES, FOLD_MS, frameAt, restMs, splashFrame, type App } from "./fold.ts";
export { Console, ConsoleWindow, logText, type ConsoleWindowTab, type Log } from "./Console.tsx";
export { Dialog } from "./Dialog.tsx";
export { AskDialog, type Ask } from "./AskDialog.tsx";
export { ChoiceList, type Choice, type ChoiceFind } from "./ChoiceList.tsx";
export { About } from "./About.tsx";
export { appName, builtOn, versionInfo, KIT_CREDITS, FONT_CREDITS, type Credit } from "./about.ts";
export { Icon } from "./Icon.tsx";
export { ICONS, type IconName } from "./icons.ts";
export { Key, RemoveKey, type KeyProps } from "./Key.tsx";
export { WindowKeys, windowControls, type WindowControls } from "./WindowKeys.tsx";
export { Menu, MenuKey, type MenuEntry, type MenuItem } from "./Menu.tsx";
export { SplitKey } from "./SplitKey.tsx";
export { MenuBar, menuEntries } from "./Menus.tsx";
export { ariaKeys, BAR_FITS, fitBar, iconsOnly, splitTitle, tipOf, useBarFit } from "./barFit.ts";
export {
  Popover,
  placeFloat,
  useFloat,
  type FloatAlign,
  type FloatOptions,
  type FloatPlace,
  type FloatSide,
} from "./Popover.tsx";
export { Panel } from "./Panel.tsx";
export { Split } from "./Split.tsx";
export { resolveSize, keySize, maxSize, SPLIT_SNAP, SPLIT_STEP, SPLIT_STEP_BIG, type SplitLimits } from "./split.ts";
export { PanelsKey, type PaneRect, type PanelChoice } from "./PanelsKey.tsx";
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
} from "./focusMode.ts";
export { fitPanels, openedOrder, panelOverlayOpen, usePanelFit, RAIL_BREAK, SLIM_WIDTH } from "./panelFit.ts";
export { Pill, Tag, type PillState } from "./Pill.tsx";
export { Rail, type RailItem } from "./Rail.tsx";
export { PageRail, type PageRailItem } from "./PageRail.tsx";
export { Dock, DebugDock, DEBUG_KEYS, type DockProps, type DebugDockProps } from "./Dock.tsx";
export {
  Notch,
  NotchChip,
  NotchError,
  NotchKey,
  NotchSep,
  NotchTime,
  useTicker,
  type NotchProps,
  type NotchAvoid,
  type NotchHandle,
} from "./Notch.tsx";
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
  type NotchPlace,
} from "./notch.ts";
export { Search, type SearchItem } from "./Search.tsx";
export { Spinner } from "./Spinner.tsx";
export { Splash } from "./Splash.tsx";
export { GLYPH_FRAMES, GLYPH_FALLBACK, GLYPH_FRAME_MS, glyphFrame } from "./glyphs.ts";
export { Segmented, Tabs, Switch } from "./controls.tsx";
export { Select, type SelectOption } from "./Select.tsx";
export { Notifications, Toasts, useToasts, type Note, type Toast } from "./Toasts.tsx";
export { RuntimeMark, RuntimesKey, type RuntimesKeyProps } from "./RuntimesKey.tsx";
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
} from "./runtimes.ts";
export { useRuntimesPeek } from "./runtimesPeek.ts";
export { ago, copiedToast, failedToast, record, LOG_MAX, type ToastNews } from "./toast.ts";
export { applyTheme } from "./themeTransition.ts";
export { isTheme, ThemePicker, ThemePreview, THEMES, useTheme, type Theme } from "./theme.tsx";
export {
  AppSettings,
  GeneralSettings,
  OpenSetting,
  Settings,
  SettingRow,
  SettingsSection,
  ScaleSetting,
  ShortcutList,
  ThemeSetting,
  type SettingsPage,
} from "./Settings.tsx";
export { TransferDialog, TransferPreview, type TransferTarget } from "./Transfer.tsx";
export * from "./transfer.ts";
export { applyScale, isScale, pageZoom, SCALES, useScale, type Scale } from "./scale.ts";
export { useDismiss, useFocusReturn } from "./dismiss.tsx";
export * from "./commands.ts";
export { commandsHeld, holdKeys, holdWindow } from "./holdKeys.ts";
// commands.ts's `Menu` (a menu of the bar) is shadowed by the Menu component above: export it by another name.
export type { Menu as CommandMenu } from "./commands.ts";
export { NumberField, parseNumber } from "./NumberField.tsx";
export { ExampleBanner } from "./ExampleBanner.tsx";
export { WebPageBar } from "./WebPageBar.tsx";
export { PAGE_ROUTE, isWebPage, openInBrowser, pageUrl, webPageItem } from "./webPage.ts";
export { ExampleOffer } from "./ExampleOffer.tsx";
export { OfferAdds, PackageOffer, type OfferRow } from "./PackageOffer.tsx";
export { fuzzy } from "./fuzzy.ts";
export { formatBytes, formatNumber, minus, MINUS } from "./format.ts";
export { rank } from "./rank.ts";
export { parseToml, patchToml, formatToml, type TomlTable, type TomlValue } from "./toml.ts";
export { readStored, writeStored } from "./storage.ts";
export { HelpWindow, sanitizeHtml } from "./Help.tsx";
export * from "./help.ts";
export { DocsScope, HelpScope, useDocs, useHelpId, useLearnMore } from "./HelpScope.tsx";
export * from "./catalogue.ts";
export { appDocs } from "./appDocs.ts";
export { catalogue, type Catalogue, type Said } from "./messages-server.js";
export * from "./docs.ts";
export { MessageCard, MessageList } from "./Messages.tsx";
export * from "./messages.ts";
export { VariableEditor } from "./ValueTable.tsx";
export { VariableList, VariableGroup, VariableRow } from "./VariableList.tsx";
export { typeLine, valueText } from "./variables.ts";
export * from "./valueTable.ts";
export { compareVersions, newerRelease } from "./versions.ts";
export { mathHtml, loadMath, mathLoaded, INLINE_MATH, type MathRender } from "./math.ts";
