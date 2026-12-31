// A hub (REBRAND "Hub", paperboat#16): Malachite's store for one piece of work, in a folder on this
// computer or on a cloud. The kit only draws hubs; the app reads them (`$PAPERBOAT_HOME/hubs.toml`)
// and does what the user picks. Words, never Git: sync state is synced / syncing / offline / can't sync.
import { findInList } from "../commands/rank.ts";
import { fold } from "../commands/searchEngine.ts";
import type { FileEntry } from "../files/FileTree.tsx";

/** Where a hub's folder is: this computer, a folder a sync client keeps, a remote hub someone shares from their
 *  computer, or a hub on a server, which people join with links. */
export type HubPlace = "local" | "remote" | "server" | "google-drive" | "onedrive" | "dropbox" | "icloud";

/** A hub that is reached over the network, and so has an address and a connection. */
const away = (place: HubPlace) => place === "remote" || place === "server";

/** Connection status for a hub reached over the network. */
export type RemoteHubStatus = "available" | "connecting" | "unavailable";

export const PLACE_NAMES: Record<HubPlace, string> = {
  local: "Local",
  remote: "Remote",
  server: "Server",
  "google-drive": "Google Drive",
  onedrive: "OneDrive",
  dropbox: "Dropbox",
  icloud: "iCloud Drive",
};

export type Hub = {
  id: string;
  name: string;
  place: HubPlace;
  /** Where it lives, as the user knows it: `~/hubs/tank-lab`, `My Drive/Paperboat/pump-rig`, or remote host/path. */
  path: string;
  /** Host/address for a remote hub or one on a server (`example.org:4100`). Falls back to `path` when omitted. */
  address?: string;
  /** Availability status for a remote hub or one on a server (`available`, `connecting`, `unavailable`). */
  remoteStatus?: RemoteHubStatus;
  /** A cloud hub's sync state, in words: "synced 12:01", "syncing 3 files", "offline: kept here, syncs later", "can't sync: sign in again". */
  sync?: { state: "synced" | "syncing" | "offline" | "error"; text: string };
  /** The folder can't be used as a hub: it is gone (moved or deleted outside Paperboat) when this is all there is; with
   *  `notHub` or `problem` it is there (`paperboat hub list --json` gives `missing` with one of them). */
  missing?: boolean;
  /** The folder is there and has no `.paperboat/hub.toml`: it isn't a hub. */
  notHub?: boolean;
  /** The folder's `hub.toml` can't be read: why, in words (`hub list --json`'s `problem`). */
  problem?: string;
  /** Conflict copies a sync client left ("a (conflicted copy).md"): files to look at and merge. */
  conflicts?: number;
};

/** Where a hub lives, in one line: "Local · ~/hubs/tank-lab", "Remote · example.org:4100". */
export const hubWhere = (h: Hub) => `${PLACE_NAMES[h.place]} · ${away(h.place) ? h.address || h.path : h.path}`;

/** What a hub whose folder is gone says, in the bar's well and the top-bar pill. */
export const MISSING_FOLDER = "can't find the folder";
/** What a folder that is there but is no hub says, in the same places. */
export const NOT_A_HUB = "isn't a hub";

/**
 * Why a hub can't be used, in words, or null when it can: it isn't a hub (`notHub`), its hub.toml can't be read (the
 * `problem`, as given), or its folder is gone (`missing` alone). Never "can't find the folder" for a folder that is there.
 */
export function hubTrouble(h: Pick<Hub, "missing" | "notHub" | "problem">): string | null {
  if (h.notHub) return NOT_A_HUB;
  if (h.problem) return h.problem;
  return h.missing ? MISSING_FOLDER : null;
}

/** What the bar says after the hub's name: nothing when all is well (synced/available is in the menu or pill). */
export function hubStatus(h: Hub): { text: string; bad?: boolean; busy?: boolean } | null {
  const trouble = hubTrouble(h);
  if (trouble) return { text: trouble, bad: true };
  if (h.conflicts) return { text: h.conflicts === 1 ? "1 conflict copy" : `${h.conflicts} conflict copies`, bad: true };
  if (away(h.place)) {
    switch (h.remoteStatus) {
      case "connecting":
        return { text: "connecting", busy: true };
      case "unavailable":
        return { text: "unavailable", bad: true };
      case "available":
        return null;
    }
  }
  switch (h.sync?.state) {
    case "syncing":
      return { text: h.sync.text, busy: true };
    case "error":
      return { text: "can't sync", bad: true };
    case "offline":
      return { text: "offline" };
    default:
      return null;
  }
}

/** A recently connected hub entry shown in HubButton's hover/focus peek popover. */
export type RecentHubItem = {
  id: string;
  name: string;
  place: HubPlace;
  address?: string;
  path?: string;
  connectedAt?: Date | number | string;
};

/** Resolved display state for the top-bar Hub pill. */
export type HubButtonModel = {
  connected: boolean;
  kind: "disconnected" | "local" | "server" | "remote";
  name?: string;
  placeLabel?: string;
  address?: string;
  status?: RemoteHubStatus;
  missing?: boolean;
  title: string;
};

/** Place label for a hub in the Hub pill and recent hubs peek. */
export function recentHubPlaceLabel(hub: Pick<Hub, "place" | "address" | "path"> | RecentHubItem): string {
  if (hub.place === "local" || hub.place === "server") return hub.place;
  if (hub.place === "remote") return hub.address || hub.path || "remote";
  return PLACE_NAMES[hub.place];
}

/** Compute the top-bar Hub pill's text, status, and accessible tooltip/label from the connected hub. */
export function describeHubButton(hub?: Hub | null, missingOverride?: boolean): HubButtonModel {
  if (!hub) {
    return {
      connected: false,
      kind: "disconnected",
      title: "Connect to a hub",
    };
  }
  // the app's `missing` says it outright: the hub's own words if it has them, else the folder is gone
  const trouble =
    missingOverride === undefined ? hubTrouble(hub) : missingOverride ? (hubTrouble(hub) ?? MISSING_FOLDER) : null;
  const isMissing = trouble !== null;
  if (away(hub.place)) {
    const address = hub.address || hub.path;
    const status: RemoteHubStatus =
      hub.remoteStatus ??
      (isMissing
        ? "unavailable"
        : hub.sync?.state === "syncing"
          ? "connecting"
          : hub.sync?.state === "error" || hub.sync?.state === "offline"
            ? "unavailable"
            : "available");
    if (hub.place === "server") {
      // its name and "server"; the connection only when something is wrong with it
      const words = `${hub.name} · server${status === "available" ? "" : ` · ${status}`}`;
      return {
        connected: true,
        kind: "server",
        name: hub.name,
        placeLabel: "server",
        address,
        status,
        missing: isMissing,
        title: address ? `${words} (${address})` : words,
      };
    }
    const title = address ? `${hub.name} · ${address} · ${status}` : `${hub.name} · remote · ${status}`;
    return {
      connected: true,
      kind: "remote",
      name: hub.name,
      address,
      status,
      missing: isMissing,
      title,
    };
  }
  const placeLabel = hub.place === "local" ? "local" : PLACE_NAMES[hub.place];
  const where = `${hub.name} · ${placeLabel}`;
  // the words the pill shows come first and together, so its spoken name holds what the eye reads; the folder after
  const shown = trouble ? `${where} · ${trouble}` : where;
  const title = hub.path ? `${shown} (${hub.path})` : shown;
  return {
    connected: true,
    kind: "local",
    name: hub.name,
    placeLabel,
    missing: isMissing,
    title,
  };
}

/** A Hubs window's list in its groups, those that hold a hub: this computer (cloud folders too), servers, remote. */
export function hubGroups<T extends { place: HubPlace }>(hubs: readonly T[]): { label: string; hubs: T[] }[] {
  return [
    { label: "This computer", hubs: hubs.filter((h) => !away(h.place)) },
    { label: "Server", hubs: hubs.filter((h) => h.place === "server") },
    { label: "Remote hubs", hubs: hubs.filter((h) => h.place === "remote") },
  ].filter((g) => g.hubs.length > 0);
}

/** The folder Paperboat keeps for a hub's own files: never shown in a tree. */
export const HUB_OWN = ".paperboat";

const ext = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");

/** Whether an app opens this file (`types` are extensions without the dot). */
export const opens = (name: string, types: readonly string[]) => types.includes(ext(name));

/** The file name Save as writes: the name typed, with the app's first type unless it has one of its types. That one is
 *  written as the app writes it (`new.PSF` is new.psf: an app's server may take no other spelling, simplicial#609), but a
 *  file that is `there` already keeps its name, as saving replaces it. The type "" is a file with no ending, a
 *  LICENSE: the name is as typed. */
export function saveName(name: string, types: readonly string[], there: (name: string) => boolean = () => false) {
  const n = name.trim();
  if (n === "" || types[0] === "") return n;
  if (!opens(n, types)) return `${n}.${types[0]}`;
  return there(n) ? n : n.slice(0, n.lastIndexOf(".") + 1) + ext(n);
}

/**
 * The rows of a hub's tree for a picker (entries in tree order, as FileTree takes them):
 * `.paperboat/` never; by default only the files the app opens and the folders that hold some;
 * `all` keeps every file; `find` keeps the files it finds by name (and the folders on their way).
 */
export function pickable(entries: readonly FileEntry[], types: readonly string[], all = false, find = ""): FileEntry[] {
  const needle = find.trim();
  const has = named(
    entries.filter((e) => e.kind === "file" && (all || opens(e.name, types))),
    needle,
  );
  const keep = new Set<string>();
  const parentsOf = (path: string) => {
    const out: string[] = [];
    for (let i = path.indexOf("/"); i !== -1; i = path.indexOf("/", i + 1)) out.push(path.slice(0, i));
    return out;
  };
  for (const e of entries) {
    if (e.path === HUB_OWN || e.path.startsWith(`${HUB_OWN}/`)) continue;
    if (e.kind === "folder") {
      if (all && !needle) keep.add(e.path);
      continue;
    }
    if (!all && !opens(e.name, types)) continue;
    if (!has(e)) continue;
    keep.add(e.path);
    for (const p of parentsOf(e.path)) keep.add(p);
  }
  return entries.filter((e) => keep.has(e.path));
}

/** Which of `files` `find` keeps: those whose name has every word typed, in whole or from its start, or starts with
 *  all of it (the one search's rules: a typo is forgiven, a piece from the middle of a word is not found). */
function named(files: readonly FileEntry[], find: string): (e: FileEntry) => boolean {
  if (!fold(find)) return () => true;
  const found = findInList(
    files.map((e) => [e.name, ""] as const),
    find,
  ).filter((f) => f.whole || f.step < 4);
  const paths = new Set(found.map((f) => files[f.row.i].path));
  return (e) => paths.has(e.path);
}

/** A file's folder in the hub ("" at the top). */
export const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

/**
 * The picker's "By station" view (FileEntry `parent`): each parent (a file the app opens that belongs under
 * nothing) with the entries under it, and the orphans (`parent: null`, or a parent that isn't in the hub).
 * `find` keeps the entries it finds by name, and a parent whose children it does.
 */
export function byParent(
  entries: readonly FileEntry[],
  types: readonly string[],
  find = "",
): { parents: { entry: FileEntry; children: FileEntry[] }[]; orphans: FileEntry[] } {
  const files = pickable(entries, types).filter((e) => e.kind === "file");
  const has = named(files, find);
  const tops = files.filter((e) => e.parent === undefined);
  const known = new Set(tops.map((e) => e.path));
  const under = (p: string) => files.filter((e) => e.parent === p);
  const parents = tops
    .map((entry) => ({ entry, children: has(entry) ? under(entry.path) : under(entry.path).filter(has) }))
    .filter((g) => has(g.entry) || g.children.length > 0);
  const orphans = files.filter(
    (e) => (e.parent === null || (typeof e.parent === "string" && !known.has(e.parent))) && has(e),
  );
  return { parents, orphans };
}

/** A workspace on its way (`useOpening`): what was chosen (a recent entry's path or a hub's id, so that entry
 *  shows it), and for a long open what is happening (`detail`, "Indexing 4 812 files") and how to stop it. A
 *  failure ends it: `error`, said where the open was asked. */
export type Opening = {
  name: string;
  path?: string;
  hub?: string;
  detail?: string;
  onCancel?: () => void;
  error?: string;
};

/** Whether `o` is the open of this entry (a recent row, a hub of the list). */
export const isOpening = (
  o: Opening | null | undefined,
  e: { kind?: string; path?: string; hub?: string; id?: string },
): boolean =>
  !!o && ((!!o.hub && (o.hub === e.id || (e.kind === "hub" && o.hub === e.hub))) || (!!o.path && o.path === e.path));
