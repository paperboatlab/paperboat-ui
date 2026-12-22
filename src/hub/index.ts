// The hub in every app (paperboat#16): the connect dialog, the Settings pane, the picker over the workspace's hub,
// the Hub Overview cards (paperboat-ui#514), and the top-bar Hub pill.
// The bar's workspace well is the workflow's WorkspaceWell (`@paperboatlab/ui/workspace`).
export { ConnectHub, HubMark, HubSettings, OpenFile, PickRow, SaveFile, type HubSettingsValues } from "./Hub.tsx";
export { HubButton, type HubButtonProps } from "./HubButton.tsx";
export {
  HubFileTypes,
  HubOverview,
  HubRecentModifications,
  type HubFileTypesProps,
  type HubOverviewProps,
  type HubRecentModificationsProps,
} from "./HubOverview.tsx";
export {
  byParent,
  describeHubButton,
  folderOf,
  HUB_OWN,
  MISSING_FOLDER,
  NOT_A_HUB,
  PLACE_NAMES,
  hubStatus,
  hubTrouble,
  hubWhere,
  opens,
  pickable,
  recentHubPlaceLabel,
  saveName,
  type Hub,
  type HubButtonModel,
  type HubPlace,
  type RecentHubItem,
  type RemoteHubStatus,
} from "./hubModel.ts";
export {
  computePieSlices,
  disambiguateRecentPaths,
  HUB_FILE_CATEGORIES,
  HUB_FILE_CATEGORY_META,
  type DisambiguatedRecentModification,
  type HubFileCategory,
  type HubFileTypeCounts,
  type HubPieResult,
  type HubPieSlice,
  type HubRecentModification,
} from "./hubOverviewModel.ts";
