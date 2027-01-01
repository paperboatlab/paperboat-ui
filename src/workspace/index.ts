// The one file workflow (plans/2026-11-26_11-05_one_file_workflow.md): the Start page, the File menu, the
// workspace well, the dialogs, the shell client and the shared store's shapes.
export {
  AskOpen,
  ChangedOnDisk,
  isAbsolute,
  NotAHub,
  Start,
  StartOpening,
  StartRecent,
  StartRow,
  TypedPath,
  Unsaved,
  useOpening,
  usePickSave,
  WorkspaceWell,
  type PickSave,
} from "./Workspace.tsx";
export {
  addRecent,
  baseName,
  dropRecent,
  fileMenu,
  hasShell,
  inPaperboatWindow,
  parseRecent,
  recentFor,
  recentMenu,
  shell,
  tilde,
  under,
  untilde,
  when,
  RECENT_MAX,
  type FileMenuOptions,
  type RecentEntry,
  type RecentKind,
  type RecentStore,
  type Shell,
  type Workspace,
} from "./workspaceModel.ts";
export { Morph, openAnywhere, openElsewhere, openInApp, reloadAt, type MorphTarget } from "./MorphView.tsx";
export { AppSwitcher, focusFiles, HubFiles, switchEmpty } from "./HubFiles.tsx";
export {
  hubCommands,
  inRoot,
  switchItems,
  FILES_CHORD,
  SWITCH_CHORD,
  type AppSession,
  type SwitchItem,
} from "./switch.ts";
export {
  arrival,
  backOf,
  CLICK_MODES,
  fileClick,
  isInstalled,
  notInstalledWords,
  type ClickMode,
  type FileClick,
  fullRect,
  openInItem,
  isOpenMode,
  isPbr,
  isKeepMinutes,
  keepMinutesOf,
  morphUrl,
  ownerFor,
  ownerOf,
  resultsOwner,
  wayOut,
  withoutMorph,
  KEEP_MINUTES,
  KEEP_MINUTES_MAX,
  OPEN_MODES,
  type AppEntry,
  type BackTo,
  type OpenMode,
} from "./morph.ts";
export {
  browserSettingsIO,
  httpSettingsIO,
  legacyPatch,
  loadSettings,
  parseSettings,
  settingPatch,
  takes,
  useSettings,
  type LoadedSettings,
  type SettingsIO,
} from "./settings.ts";
export { eventSocket, type EventSocket } from "./eventSocket.ts";
export {
  eventStream,
  heardServer,
  onServerReplaced,
  serverFetch,
  serverReplaced,
  serverStopped,
  SERVER_HEADER,
  watchServer,
  type Listen,
  type ServerHello,
} from "./server.ts";
export { AccessEnded } from "./AccessEnded.tsx";
export { OtherPlace } from "./OtherPlace.tsx";
export { ServerGone } from "./ServerGone.tsx";
export { useUnsavedFiles } from "./useUnsavedFiles.ts";
export { isOpening, type Opening } from "../hub/hubModel.ts";
export { SETTINGS, type SettingSpec, type SharedSettings } from "../settings/settingsSchema.ts";
export { sharedHubPage, useSharedHub, HubPeople, type SharedHub } from "./SharedHub.tsx";
export { PeopleMenu, type PeopleMenuRow } from "../people/PeopleMenu.tsx";
