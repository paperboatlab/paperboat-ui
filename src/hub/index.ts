// The hub in every app (paperboat#16): the Settings pane, the picker over the workspace's hub,
// the parts of a hub's view (its head, counts and Overview cards), and the top-bar Hub pill.
// The bar's workspace well is the workflow's WorkspaceWell (`@paperboatlab/ui/workspace`).
export {
  HubMark,
  HubSettings,
  OpenFile,
  OpenHubSettings,
  PickRow,
  SaveFile,
  type HubSettingsValues,
} from "./Hub.tsx";
export { HubButton, type HubButtonProps } from "./HubButton.tsx";
export { HubHead, HubStats, type HubHeadProps, type HubHolds } from "./HubView.tsx";
export { HubWindow, type HubData, type HubWindowProps } from "./HubWindow.tsx";
// A hub on a server: the Hubs window's groups, the People tab, Invite… and the one client that asks the hub
export { HubList, type HubListRow } from "./HubList.tsx";
export { HubPeopleTab } from "./People.tsx";
export { HubGone } from "./HubGone.tsx";
export { hubGoneWords } from "./goneWords.js";
export { CopyLinkKey, copyText, HubInvite } from "./Invitation.tsx";
export { useHubPeople, type HubPeopleOptions, type HubPeopleState } from "./useHubPeople.ts";
export { hubPeople, HubRefusal, type HubPeopleClient } from "./hubPeople.ts";
export {
  isHost,
  peopleCount,
  type Access,
  type HubInvitation,
  type HubPeopleData,
  type HubPerson,
  type InvitationAsk,
  type InvitationDays,
} from "./peopleModel.ts";
// What a link that invites says, in the Launcher as on the page it opens in a browser (join-server.js)
export { inviteWords } from "./inviteWords.js";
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
  hubGroups,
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
