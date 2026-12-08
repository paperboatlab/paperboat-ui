// The one file workflow (plans/2026-11-26_11-05_one_file_workflow.md): the Start page, the File menu, the
// workspace well, the dialogs, the shell client and the shared store's shapes.
export { AskOpen, isAbsolute, NotAHub, Start, TypedPath, Unsaved, useOpening, WorkspaceWell } from "./Workspace.tsx";
export {
  addRecent, baseName, dropRecent, fileMenu, hasShell, isOpening, parseRecent, recentFor, recentMenu, shell, tilde, when, RECENT_MAX,
  type FileMenuOptions, type Opening, type RecentEntry, type RecentKind, type RecentStore, type Shell, type Workspace,
} from "./workspace.ts";
export { Morph, openAnywhere, openElsewhere, openInApp, reloadAt, type MorphTarget } from "./Morph.tsx";
export { AppSwitcher, focusFiles, HubFiles, switchEmpty } from "./HubFiles.tsx";
export { hubCommands, inRoot, switchItems, FILES_CHORD, SWITCH_CHORD, type AppSession, type SwitchItem } from "./switch.ts";
export { arrival, backOf, fullRect, openInItem, isOpenMode, isKeepMinutes, keepMinutesOf, morphUrl, ownerOf, wayOut, withoutMorph, KEEP_MINUTES, KEEP_MINUTES_MAX, OPEN_MODES, type AppEntry, type BackTo, type OpenMode } from "./morph.ts";
export { eventStream, heardServer, httpSettingsIO, legacyPatch, loadSettings, onServerReplaced, parseSettings, serverFetch, serverReplaced, serverStopped, SERVER_HEADER, watchServer, settingPatch, takes, useSettings, SETTINGS, type Listen, type LoadedSettings, type ServerHello, type SettingSpec, type SettingsIO, type SharedSettings } from "./settings.ts";
export { ServerGone } from "./ServerGone.tsx";
