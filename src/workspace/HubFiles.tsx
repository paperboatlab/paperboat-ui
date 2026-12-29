// The hub's files and its other apps, drawn (paperboat-ui#129): focusFiles for an app with its own Files panel, the
// HubFiles flyout for one without (Simplicial), and AppSwitcher (Switch app…, Alt A). switch.ts has the rules (the file is HubFiles.tsx: switch.ts and Switch.tsx would be one file on a case-blind disk).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useGivesWay } from "../dialogs/giveWay.ts";
import {
  FileTree,
  type FileActions,
  type FileEntry,
  type FilePerson,
  type FileTreeHandle,
} from "../files/FileTree.tsx";
import type { TreeDrops } from "../files/drop.ts";
import { FilesHeadKeys } from "../files/FilesHead.tsx";
import type { MenuEntry } from "../menus/Menu.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key } from "../controls/Key.tsx";
import { TileMark } from "../icons/TileMark.tsx";
import { Search, type SearchItem } from "../commands/Search.tsx";
import type { SwitchItem } from "./switch.ts";

/**
 * Focus the page's file tree (its open row, else its first): the well's name, Files, in an app with a Files panel, once
 * the app has shown it. A panel that was hidden shows a render or two later, its rows drawn again: for a few frames
 * the focus goes back to the tree while it is still where the key left it (and not somewhere the user has put it).
 */
export function focusFiles(root: ParentNode = document, frames = 12, from = document.activeElement) {
  const at = document.activeElement;
  if (at === from || at === document.body || !at?.isConnected) {
    const tree = [...root.querySelectorAll<HTMLElement>(".files-tree")].find(
      (t) => t.offsetWidth > 0 && t.offsetHeight > 0,
    );
    const row =
      tree && (tree.querySelector<HTMLElement>(".file-row.on") ?? tree.querySelector<HTMLElement>(".file-row"));
    row?.focus();
    if (row && document.activeElement === row) from = row; // a row of a panel still hidden takes no focus: try again
  }
  if (frames > 0) requestAnimationFrame(() => focusFiles(root, frames - 1, from));
}

/**
 * The workspace's files as a card over the bay, for an app without a Files panel (the well's name, Show files).
 * Render it inside the bay. While it is open it sets `--hub-fly-w` on the bay, so the canvas tools step past it, and
 * tells a Notch there to measure again (`pb:avoid`): put `.hub-fly` in the Notch's `avoid`. Picking a file closes it,
 * unless `onOpen` says it shows in a window over the view.
 */
export function HubFiles({
  open,
  onClose,
  load,
  name,
  active,
  people,
  onOpen,
  menu,
  onSelect,
  actions,
  drops,
  more,
  version,
  keep,
  trigger = ".ws-well",
}: {
  open: boolean;
  onClose: () => void;
  /** The workspace's files and folders, in tree order (a server's listing as FileEntry rows). */
  load: () => Promise<FileEntry[]>;
  /** The workspace's name, in the card's head. */
  name: string;
  /** The file open now. */
  active?: string;
  /** Live people by file path, overlaid onto loaded rows while the card is open (falling back to each row's own
   *  `people` when not overridden). Updating it refreshes row discs in place without calling `load` again. */
  people?: Readonly<Record<string, readonly FilePerson[]>>;
  /** A file picked: open it here or in its app (`openAnywhere`). Return true when it shows in a window over the view
   *  (`useFilePreview`'s `open`): the card then stays open, with the focus. */
  onOpen: (path: string) => unknown;
  /** The app's menu on its rows (FileTree's `menu`, with the chosen rows): Make a package from these…. */
  menu?: (entry?: FileEntry, chosen?: FileEntry[]) => MenuEntry[];
  /** Several rows chosen (FileTree's `onSelect`): given, the card chooses them with Shift and Ctrl or Cmd. */
  onSelect?: (chosen: FileEntry[]) => void;
  /** What else its tree does (FileTree's `actions`): Move to trash with Delete, and `useFileHistory`'s undo and redo. */
  actions?: Omit<FileActions, "onOpen">;
  /** Files and folders dropped on the card's tree from outside are copied in (FileTree's `drops`); its `added` lists the
   *  files again (`version`). */
  drops?: TreeDrops;
  /** What goes in the head's ⋯ after Collapse all: `fileStepMenu`'s undo and redo, the trash (`trashMenuItem`). */
  more?: MenuEntry[];
  /** Another value lists the files again while the card is open: after a file went to the trash or came back. */
  version?: number;
  /** Keeps which folders are open on this machine (FileTree's `keep`): the workspace's id. */
  keep?: string;
  /** The key that opens it (the well's name): a press there toggles, and the focus goes back to it. */
  trigger?: string;
}) {
  const card = useRef<HTMLElement>(null);
  const tree = useRef<FileTreeHandle>(null);
  const key = useRef<HTMLElement | null>(null);
  key.current = typeof document === "undefined" ? null : document.querySelector<HTMLElement>(trigger);
  // the last listing shows at once on the next open, while the server lists again
  const [rows, setRows] = useState<FileEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const entries = useMemo(() => {
    if (!rows || !people) return rows;
    let changed = false;
    const next = rows.map((entry) => {
      const live = Object.hasOwn(people, entry.path) ? people[entry.path] : undefined;
      if (live === undefined || live === entry.people) return entry;
      changed = true;
      return { ...entry, people: live };
    });
    return changed ? next : rows;
  }, [rows, people]);
  /** Closed by Esc, its own key or a pick: the focus goes back to that key (a press elsewhere keeps it there). */
  const close = (back: boolean) => {
    onClose();
    if (back) key.current?.focus();
  };
  useDismiss(card, (why) => close(why === "escape"), { enabled: open, triggerRef: key, under: true });
  useGivesWay(card, open);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(null);
    load().then(
      (r) => live && setRows(r),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [open, version]); // eslint-disable-line react-hooks/exhaustive-deps
  // the focus goes to the tree as the card opens; files listed again leave it where it is, unless its row went with them
  const focused = useRef(false);
  useEffect(() => {
    if (open && rows && (!focused.current || document.activeElement === document.body))
      focusFiles(card.current ?? undefined);
    focused.current = open && !!rows;
  }, [open, rows]);

  // its room in the bay: what steps past it, and the Notch measuring again
  useLayoutEffect(() => {
    const bay = card.current?.closest<HTMLElement>(".bay");
    if (!open || !bay || !card.current) return;
    bay.style.setProperty("--hub-fly-w", `${card.current.offsetWidth}px`);
    bay.setAttribute("data-hub-fly", "");
    bay.dispatchEvent(new Event("pb:avoid"));
    return () => {
      bay.style.removeProperty("--hub-fly-w");
      bay.removeAttribute("data-hub-fly");
      bay.dispatchEvent(new Event("pb:avoid"));
    };
  }, [open]);

  if (!open) return null;
  return (
    <aside ref={card} className="hub-fly panel" aria-label={`Files: ${name}`}>
      <div className="hub-fly-head">
        <Icon name="folder" />
        <b>{name}</b>
        {rows && !error && <FilesHeadKeys actions={more} collapseAll={() => tree.current?.collapseAll()} />}
        <Key
          size="sm"
          kind="quiet"
          round
          className="files-key"
          icon="hide-left"
          label="Close (Esc)"
          onClick={() => close(true)}
        />
      </div>
      {error ? (
        <p className="files-empty">Couldn't list the files: {error}</p>
      ) : !entries ? (
        <p className="files-empty">Listing the files…</p>
      ) : (
        <FileTree
          ref={tree}
          entries={entries}
          active={active}
          closed
          keep={keep}
          rootName={name}
          ariaLabel={`Files: ${name}`}
          menu={menu}
          onSelect={onSelect}
          drops={drops}
          actions={{
            ...actions,
            onOpen: (e) => {
              if (e.kind === "file" && onOpen(e.path) !== true) close(true);
            },
          }}
        />
      )}
      <p className="hub-fly-foot">↑ ↓ · ← up · Enter opens it · Esc</p>
    </aside>
  );
}

/** What an empty Switch app… says: why there is nothing (no other app on this workspace yet; an example keeps no recent
 *  files) and how something comes (QA of Morph mode, E5: it said "Nothing matches “”"). */
export const switchEmpty = (example = false) =>
  example
    ? "No other app is open on this example yet, and an example keeps no recent files. Open another app's file from Files: that app shows here."
    : "No other app is open on this workspace yet, and no file of it was opened lately. Open another app's file from Files: that app shows here.";

/**
 * Switch app… (Alt A, and Ctrl K): this workspace's running apps and its recent files (`switchItems`), each with its
 * app's mark, in the command search's look. Choosing one runs `onApp` (a running app: morph to its `url`) or
 * `onFile` (a file: `openAnywhere` with what it hands on). Empty, it says why (`example`: the workspace is an example, which keeps none).
 */
export function AppSwitcher({
  items,
  labels,
  example,
  onApp,
  onFile,
  onClose,
}: {
  items: readonly SwitchItem[];
  /** An app's label by its manifest name ("Julix"); the name itself when unknown. */
  labels: Readonly<Record<string, string>>;
  /** The workspace is an example: the empty list says it keeps no recent files. */
  example?: boolean;
  onApp: (item: Extract<SwitchItem, { kind: "app" }>) => void;
  /** A recent file picked: Switch app… named it, so it goes to its app (`openAnywhere`'s `explicit`). */
  onFile: (path: string, how: { explicit: true }) => void;
  onClose: () => void;
}) {
  const label = (app?: string) => (app ? (labels[app] ?? app) : "");
  const rows: SearchItem[] = items.map((it) =>
    it.kind === "app"
      ? {
          id: `app:${it.app}`,
          group: "Running",
          glyph: <TileMark app={it.app} url={it.url} />,
          label: label(it.app),
          detail: it.file,
          run: () => onApp(it),
        }
      : {
          id: `file:${it.path}`,
          group: "Recent",
          glyph: <TileMark app={it.app} />,
          label: it.path.split("/").pop()!,
          detail: [it.path.includes("/") ? it.path : "", label(it.app)].filter(Boolean).join(" · "),
          run: () => onFile(it.path, { explicit: true }),
        },
  );
  return (
    <Search
      items={rows}
      placeholder="Switch to an app or a recent file"
      empty={switchEmpty(example)}
      onClose={onClose}
    />
  );
}
