// The file tree (brand.html §14), shared by every app with files: Articula's Modelica packages and
// classes, Julix's and Malachite's scripts and folders. It owns only the interaction state (collapse,
// menu, drop); the host owns the entries and the mutations. Icons by file type (§11), from the registry.
// Deep folders (paperboat-ui#359): the indent narrows past the third level, with guide lines; a band at the top
// names the folders a deep row's holders scrolled away (its crumbs go back up); names are cut in the middle, and a
// row's tooltip has its path. Folders start closed but for the open file's, kept open per `keep` on this machine,
// and single-folder chains are one row, each name in it a folder of its own to drop on, drag, open a menu on or reach
// with ← → (paperboat-ui#476). A folder may show an emoji of its own (`FileEntry.icon`, paperboat-ui#358).
// The people who have a file open (`FileEntry.people`) show as small discs beside its name, before its badge or warning.
import {
  forwardRef,
  Fragment,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { onMac } from "../commands/keys.ts";
import { inWindow, useInWindow } from "../dialogs/inWindow.ts";
import { Icon } from "../icons/Icon.tsx";
import { Menu, type MenuEntry, type MenuItem } from "../menus/Menu.tsx";
import { EmojiPicker } from "./EmojiPicker.tsx";
import { PersonDisc } from "../people/PersonDisc.tsx";
import { keepPage, runDrop, type TreeDrops } from "./drop.ts";
import { pageZoom } from "../theme/scale.ts";
import { moveTogether, trashTogether } from "./history.ts";
import { FileIcon } from "../icons/FileIcon.tsx";
import {
  type ChooseHow,
  bandChain,
  choose,
  compactFolders,
  DEEP,
  type DropSpot,
  dropSpot,
  dropTarget,
  type FileEntry,
  type FilePerson,
  holdersOf,
  movedTurned,
  staleTurned,
  indentOf,
  isShut,
  joinedIn,
  keepOpen,
  keptOpen,
  parentsOf,
  reorderOk,
  graphemes,
  midCut,
  splitName,
  type TreeRow,
  visible,
  within,
} from "./tree.ts";

export type { FileEntry, FilePerson };

/** The menu at the pointer (screen pixels), kept in the window. */
function PointerMenu({
  at,
  own,
  ...box
}: { at: { x: number; y: number }; own?: boolean } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useInWindow(ref, at);
  return (
    <div ref={ref} className={`file-menu${own ? " own" : ""}`} onPointerDown={(e) => e.stopPropagation()} {...box} />
  );
}

export type FileLabels = {
  newFile?: string;
  newFolder?: string;
  open?: string;
  rename?: string;
  duplicate?: string;
  delete?: string;
  copyPath?: string;
  setIcon?: string;
  resetIcon?: string;
  collapseAll?: string;
  empty?: string;
};

/** How a file opens: `keep` false for a look (a click, Enter: a preview tab), true for a double click (a kept tab). */
export type OpenWay = { keep: boolean };

export type FileActions = {
  /** A file's row was clicked or took Enter (keep: false), or was double-clicked (keep: true): openTab's `keep`.
   *  A host that ignores the second argument opens on the click, as before. */
  onOpen?: (entry: FileEntry, how?: OpenWay) => void;
  /** A folder's row was pressed (it also opens or closes): a picker choosing where to save. */
  onFolder?: (entry: FileEntry) => void;
  onNewFile?: (parent?: FileEntry) => void;
  onNewFolder?: (parent?: FileEntry) => void;
  onRename?: (entry: FileEntry) => void;
  onDuplicate?: (entry: FileEntry) => void;
  /** Move to trash (Delete, ⌘ Backspace on a Mac, the menu). With several rows chosen (`onSelect`) and the key or the
   *  menu on one of them, it is called for each, a folder and what it holds once; the steps it records
   *  (`useFileHistory`) are one, with one toast and one Undo. */
  onDelete?: (entry: FileEntry) => void;
  /** Several rows to the trash at once, in place of `onDelete` for each: for an app with a rule about the whole set
   *  (Articula keeps one document open). */
  onDeleteMany?: (entries: FileEntry[]) => void;
  onCopyPath?: (entry: FileEntry) => void;
  /** Move `source` into `target`; no target means the workspace root. With several rows chosen (`onSelect`) and one of
   *  them dragged, it is called for each, a folder and what it holds once; the steps it records (`useFileHistory`) are
   *  one. */
  onMove?: (source: FileEntry, target?: FileEntry) => void;
  /** Files dropped from outside the page onto `target` (a folder's row or name, or the folder of the row they fell on;
   *  none: the root). The host reads them (`data` for a dropped directory's entries, while this call runs). Without it
   *  the tree takes none. */
  onDropFiles?: (files: File[], target: FileEntry | undefined, data: DataTransfer) => void;
  /** A drop between rows: put `source` on the line `before` or `after` `row` (the host's own order, Malachite's
   *  toctree). Given it, a row's edges take a drop as a line between rows (a folder's middle still takes the file
   *  into it, through `onMove`); without it, a drop only moves into folders, as before. */
  onReorder?: (source: FileEntry, row: FileEntry, side: "before" | "after") => void;
  /** Ctrl Z with the focus in the tree: the last file step back (`useFileHistory`). */
  onUndo?: () => void;
  /** Ctrl Shift Z with the focus in the tree: the file step again. */
  onRedo?: () => void;
  /** A folder's own icon was picked (an emoji), or reset (undefined): the host keeps it (a hub's
   *  `.paperboat/icons.toml`) and passes it back as `FileEntry.icon`. Given it, the tree's own menu has Set icon… and
   *  Reset icon; an app's own `menu` adds them with `folderIconItems`. */
  onSetIcon?: (entry: FileEntry, icon: string | undefined) => void;
};

export type FileTreeHandle = {
  openNewMenu: (x: number, y: number) => void;
  /** Close every folder (the head's Collapse all). */
  collapseAll: () => void;
  /** Open the emoji picker under a folder's row (its menu's Set icon…). */
  pickIcon: (entry: FileEntry) => void;
  /** A rename or move the host made (its undo too): the open folders at or under `from` stay open at `to`. */
  moved: (from: string, to: string) => void;
};

/** A folder's Set icon… and, once it has one, Reset icon, for an app's own tree menu (`menu`): next to Rename. */
export function folderIconItems(
  entry: FileEntry | undefined,
  tree: FileTreeHandle | null | undefined,
  onSetIcon: ((entry: FileEntry, icon: string | undefined) => void) | undefined,
  labels: FileLabels = {},
): MenuItem[] {
  if (!entry || entry.kind !== "folder" || entry.ghost || !onSetIcon || !tree) return [];
  const items: MenuItem[] = [{ id: "set-icon", label: labels.setIcon ?? "Set icon…", run: () => tree.pickIcon(entry) }];
  if (entry.icon)
    items.push({ id: "reset-icon", label: labels.resetIcon ?? "Reset icon", run: () => onSetIcon(entry, undefined) });
  return items;
}

/** Whether a key press is typing in a field (a rename, a search): the tree's keys leave it alone. */
const typingIn = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** ⌘ Backspace, the Mac's way to the trash (the key marked "delete" there sends Backspace). */
export const isDeleteKey = (
  e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean },
  mac: boolean,
) => mac && e.key === "Backspace" && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;

type OpenMenu = { entry?: FileEntry; x: number; y: number };
const NONE: ReadonlySet<string> = new Set();
/** How long a drag from outside is held over a closed folder before it opens. */
const SPRING = 700;
const TIP_MS = 400; // a pointer resting on a row: its tooltip

/**
 * The band over a deep tree (paperboat-ui#359): its first line the root's name, `…` for the folders it has no room for
 * (a menu of them), then the folders above; its second line the folder the rows in view are in. Each crumb is a button
 * that goes up to its folder; the root's goes back to the top. It lies over the rows, which never move for it.
 */
const Band = forwardRef<
  HTMLElement,
  {
    chain: readonly FileEntry[];
    rootName: string;
    onCrumb: (folder: FileEntry) => void;
    onTop: () => void;
  }
>(function Band({ chain, rootName, onCrumb, onTop }, ref) {
  const inner = chain[chain.length - 1];
  const above = chain.slice(0, -1);
  // how many of the folders above go under `…`, from the outermost: as few as leave the first line room
  const [hidden, setHidden] = useState(0);
  // and, with one folder left beside it, how many characters that one keeps
  const [lastN, setLastN] = useState(14);
  const [more, setMore] = useState(false);
  const line = useRef<HTMLDivElement>(null);
  const inLine = useRef<HTMLDivElement>(null);
  const moreKey = useRef<HTMLButtonElement>(null);
  // the folder you're in, cut to its line: the line less its step in, the crumb's padding, border, icon and gap
  const [innerCut, setInnerCut] = useState<string | undefined>(undefined);
  useLayoutEffect(() => {
    const l = line.current;
    if (l && l.scrollWidth > l.clientWidth + 1) {
      if (hidden < above.length - 1) setHidden(hidden + 1);
      else if (lastN > 6) setLastN(lastN - 1);
    }
    const i = inLine.current;
    const cut =
      (i && fitIn(inner.name, i.clientWidth - 10 - 12 - 2 - 14 - 4, i.querySelector(".file-crumb"))) || undefined;
    if (cut !== innerCut) setInnerCut(cut);
  });
  const sep = (
    <span className="file-crumb-sep" aria-hidden="true">
      /
    </span>
  );
  const crumb = (f: FileEntry, here = false, cut?: string) => (
    <button
      type="button"
      className={`file-crumb${here ? " here" : ""}`}
      aria-label={here ? `${f.name} (the folder you are in)` : `Up to ${f.name}`}
      onClick={() => onCrumb(f)}
    >
      {here && <Icon name="folder-opened" />}
      <CutName name={f.name} cut={cut} className="file-crumb-nm" />
    </button>
  );
  return (
    <nav ref={ref} className="file-band" aria-label="Where you are">
      <div ref={line} className="file-band-line">
        <button type="button" className="file-crumb root" aria-label={`Back to the top of ${rootName}`} onClick={onTop}>
          <span className="file-crumb-nm">{rootName}</span>
        </button>
        {sep}
        {hidden > 0 && (
          <>
            <button
              ref={moreKey}
              type="button"
              className="file-crumb more"
              aria-haspopup="menu"
              aria-expanded={more}
              aria-label={`${hidden} more folder${hidden > 1 ? "s" : ""}`}
              onClick={() => setMore(!more)}
            >
              …
            </button>
            {sep}
          </>
        )}
        {above.slice(hidden).map((f, i, shown) => (
          <span key={f.path} className="file-crumb-at">
            {crumb(
              f,
              false,
              ((n) => (f.name.length > n ? midCut(f.name, n) : undefined))(i === shown.length - 1 ? lastN : 14),
            )}
            {sep}
          </span>
        ))}
      </div>
      <div ref={inLine} className="file-band-line in">
        {crumb(inner, true, innerCut)}
      </div>
      {more && hidden > 0 && (
        <Menu
          className="file-crumb-menu"
          label="Folders above"
          triggerRef={moreKey}
          head="Folders above"
          items={above.slice(0, hidden).map((f) => ({
            id: f.path,
            label: midCut(f.name, 26),
            icon: "folder-opened" as const,
            run: () => onCrumb(f),
          }))}
          onClose={() => {
            setMore(false);
            // Esc or a press outside: back to `…`; a pick has put the focus on its folder's row
            const at = document.activeElement;
            if (!at || at === document.body || moreKey.current?.closest("nav")?.contains(at)) moreKey.current?.focus();
          }}
        />
      )}
    </nav>
  );
});

/**
 * A name drawn to be cut in the middle. Measured (`cut`, from `midCut`): the cut name, the whole one its accessible
 * name. Not yet measured: the head shortens with "…" in CSS and the tail (the extension) stays.
 */
/** The element that scrolls the tree: the tree itself when its host bounds it, else the nearest ancestor that
 *  scrolls (a panel body), else the tree. */
function scrollerOf(el: HTMLElement): HTMLElement {
  if (el.scrollHeight > el.clientHeight + 1) return el;
  const view = el.ownerDocument.defaultView;
  for (let p = el.parentElement; p && view; p = p.parentElement) {
    const o = view.getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return el;
}

/** Where the view starts in the tree's own content (its rows' offsetTop): its scrollTop when it scrolls itself, else
 *  how far its top has scrolled out of the ancestor that scrolls it (0 while it is all below that one's top). */
function viewTop(el: HTMLElement): number {
  const s = scrollerOf(el);
  if (s === el) return el.scrollTop;
  return Math.max(0, s.getBoundingClientRect().top - el.getBoundingClientRect().top);
}

/** Scroll the tree's view by `dy` CSS pixels, in whichever element scrolls it. */
function scrollBy(el: HTMLElement, dy: number) {
  const s = scrollerOf(el);
  s.scrollTop = Math.max(0, s.scrollTop + dy);
}

function CutName({ name, cut, className = "nm" }: { name: string; cut?: string; className?: string }) {
  if (cut)
    return (
      <span className={className} aria-label={name}>
        <span className="nm-head">{cut}</span>
      </span>
    );
  const [head, tail] = splitName(name);
  return (
    // two spans read as two words ("start-h ere.md"): the whole name is its label
    <span className={className} aria-label={tail ? name : undefined}>
      {/* the head gives way to the tail (monospace: its length in ch) */}
      <span className="nm-head" style={tail ? { maxWidth: `calc(100% - ${tail.length}ch)` } : undefined}>
        {head}
      </span>
      {tail && <span className="nm-tail">{tail}</span>}
    </span>
  );
}

// text widths in the row's own font (CJK, emoji and accents included), by a canvas; 0 where nothing is laid out (jsdom)
let pen: CanvasRenderingContext2D | null | undefined;
/** The width of `text` in `el`'s font, in CSS pixels. */
function textWidth(text: string, el: Element): number {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  if (!view) return 0;
  if (pen === undefined) pen = doc.createElement("canvas").getContext?.("2d") ?? null;
  const font = view.getComputedStyle(el).font;
  if (pen) {
    pen.font = font;
    return pen.measureText(text).width;
  }
  const m = doc.createElement("span");
  m.style.cssText = "position:absolute;visibility:hidden;white-space:pre;left:0;top:0";
  m.style.font = font;
  m.textContent = text;
  el.append(m);
  const w = m.getBoundingClientRect().width;
  m.remove();
  return w;
}

/**
 * The name as it fits in `room` pixels of `el`'s font: cut in the middle (graphemes whole, the extension kept), or
 * undefined when it fits whole. `more`: the tail longer by that many characters (two siblings told apart).
 */
function fitIn(name: string, room: number, el: Element | null | undefined, more = 0): string | undefined {
  if (!el || room <= 0) return undefined;
  const fits = (t: string) => textWidth(t, el) <= room - 0.5;
  if (!more && fits(name)) return undefined;
  // the longest cut that fits: binary search on its length in characters
  let lo = 2,
    hi = graphemes(name).length - (more ? 0 : 1),
    best = midCut(name, 2, more);
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = midCut(name, mid, more);
    if (fits(t)) {
      best = t;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best === name ? undefined : best;
}

// a joined row's names each have 2 px of padding a side (files.css)
const NAME_PAD = 4;

/**
 * A joined row's names as they fit in `room` pixels: each cut in the middle to the same most characters, so a short one
 * stays whole, and what is left over going to the last, the row's own folder. Undefined when they fit whole.
 */
function fitNames(names: readonly string[], room: number, el: Element): string[] | undefined {
  if (room <= 0) return undefined;
  const between = names.length * NAME_PAD + (names.length - 1) * textWidth("/", el);
  const fits = (t: readonly string[]) => t.reduce((w, n) => w + textWidth(n, el), between) <= room - 0.5;
  if (fits(names)) return undefined;
  const cut = (n: number) => names.map((name) => midCut(name, n));
  let lo = 3,
    hi = Math.max(...names.map((n) => graphemes(n).length)) - 1,
    most = 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (fits(cut(mid))) {
      most = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const best = cut(most),
    last = names[names.length - 1];
  for (let n = graphemes(last).length; n > most; n--) {
    const longer = [...best.slice(0, -1), midCut(last, n)];
    if (fits(longer)) return longer;
  }
  return best;
}

/** A joined row's name, `a/b/c`: each folder's its own part, to drop on, drag, open a menu on or reach with ← →. */
function JoinedName({
  row,
  cuts,
  mark,
}: {
  row: TreeRow & { chain: readonly FileEntry[] };
  cuts?: readonly string[];
  /** The classes of a folder's name: the drop, the menu, the keys. */
  mark: (folder: FileEntry, i: number) => string;
}) {
  return (
    // labelled whole: its parts would read as "a / b", or cut
    <span className="nm pb-join" aria-label={row.name}>
      {row.chain.map((f, i) => (
        <Fragment key={f.path}>
          {i > 0 && <span className="pb-join-sep">/</span>}
          <span className={`pb-join-name${mark(f, i)}`} data-folder={f.path}>
            <span className="pb-join-text">{cuts?.[i] ?? f.name}</span>
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** The folder of a joined row that an event's target is the name of (none: the rest of the row). */
function namedIn(row: TreeRow, target: EventTarget | null): FileEntry | undefined {
  if (!row.chain || !target) return undefined;
  const el = "closest" in target ? (target as Element) : (target as Node).parentElement; // a text node
  const path = el?.closest("[data-folder]")?.getAttribute("data-folder");
  return row.chain.find((f) => f.path === path);
}

/** A folder's name in a joined row, as drawn. */
const nameEl = (row: Element, path: string) =>
  [...row.querySelectorAll("[data-folder]")].find((n) => n.getAttribute("data-folder") === path);

/** The folder a row stands for, as the host gave it: a joined row's last. */
const ownOf = (row: TreeRow): FileEntry => row.chain?.[row.chain.length - 1] ?? row;

function TypeIcon({ entry, open }: { entry: FileEntry; open: boolean }) {
  if (entry.kind === "folder" && entry.icon)
    return (
      <span className="file-emoji" aria-hidden="true">
        {entry.icon}
      </span>
    );
  return <FileIcon name={entry.name} kind={entry.kind} open={open} container={entry.container} />;
}

export const FileTree = forwardRef<
  FileTreeHandle,
  {
    entries: readonly FileEntry[];
    active?: string;
    actions: FileActions;
    labels?: FileLabels;
    ariaLabel?: string;
    /** The app's own file menu (REBRAND "File menu": the shared groups, its own group under its name, an
     *  unavailable item greyed with why); without it the tree offers the actions it was given. `chosen`: the rows
     *  it acts on, the chosen ones when the press was on one of them, else the row pressed. The tree takes over the
     *  item with id `trash` or `delete` where it has `onDelete` or `onDeleteMany`: it calls those in place of the
     *  item's `run`, and with several rows it counts them in the label and moves them all. */
    menu?: (entry?: FileEntry, chosen?: FileEntry[]) => MenuEntry[];
    /** The chosen rows changed (Shift and Ctrl or Cmd click, Shift ↑ ↓, Space, Ctrl A; a plain press or Escape
     *  lets them go: []). Only a tree given it chooses several rows (a picker of one file doesn't). A plain press opens
     *  a file as before and chooses nothing more. */
    onSelect?: (chosen: FileEntry[]) => void;
    /** Folders start closed (the default), but those holding `active`, whose row is scrolled into view: a tree of a big
     *  hub draws only what it shows (paperboat-ui#129, #359). False: every folder starts open, as before. */
    closed?: boolean;
    /** Where the tree keeps its open folders on this machine, never in the hub: one key a hub or plain folder (its
     *  id, its path). Without it they are kept for the visit only. */
    keep?: string;
    /** The hub's or folder's name: the first crumb of the band, which goes back to the top. */
    rootName?: string;
    /** Join a chain of folders that each hold only the next into one row (`a/b/c`), as VS Code's compact folders.
     *  On by default. */
    compact?: boolean;
    /** Reveal in Files (a tab's menu, a link): a new object for each request. The tree opens the folders down to
     *  `path` (those the user shut too), chooses its row, scrolls it into view and gives it the focus; a path it
     *  doesn't list yet waits for the entries that hold it. Showing the panel is the app's (its panel fit's `set`). */
    reveal?: { path: string };
    /** Takes files and folders dropped from outside the page (a file manager, the desktop, a picture out of a
     *  browser): the app says only how one file is written. The folder under the pointer takes them, else the top; a
     *  closed one opens under the held drag; a name that is there gets the next free one; a long drop shows how far it
     *  is, with Stop; the end says what was added, with Undo (one step of Files' history), and chooses and shows it.
     *  Leave it out where nothing may be written: nothing lights up and the pointer says so. In place of
     *  `actions.onDropFiles`. */
    drops?: TreeDrops;
  }
>(function FileTree(
  {
    entries: all,
    active,
    actions,
    labels = {},
    ariaLabel = "Workspace",
    menu: menuFor,
    onSelect,
    closed = true,
    reveal,
    keep,
    rootName,
    compact = true,
    drops,
  },
  ref,
) {
  // the rows as drawn: single-folder chains joined into one row
  const entries = useMemo<readonly TreeRow[]>(() => (compact ? compactFolders(all) : all), [all, compact]);
  // the folders turned from how they start: in a closed tree the open ones (those kept on this machine and those
  // holding the open file), else the shut ones
  const [turned, setCollapsed] = useState<ReadonlySet<string>>(() =>
    closed ? new Set([...(keptOpen(keep) ?? []), ...holdersOf(active)]) : new Set(),
  );
  const shut = (path: string) => isShut(path, closed, NONE, turned);
  // kept on this machine as they turn; another hub or folder (a new `keep`) starts from what it kept
  const keptFor = useRef(keep);
  useEffect(() => {
    if (closed && keptFor.current === keep) keepOpen(keep, turned);
  }, [turned, closed, keep]);
  useEffect(() => {
    if (keptFor.current === keep) return;
    keptFor.current = keep;
    setWanted([]);
    setCollapsed(closed ? new Set([...(keptOpen(keep) ?? []), ...holdersOf(active)]) : new Set());
  }, [keep]); // eslint-disable-line react-hooks/exhaustive-deps
  // Folders gone from the entries (renamed or deleted elsewhere) leave the turned set, so the kept state and the tree
  // agree; the last ones dropped are remembered, so a rename the host reports late (`moved`) still carries them.
  const dropped = useRef<ReadonlySet<string>>(NONE);
  useEffect(() => {
    const gone = staleTurned(turned, all);
    if (!gone.length) return;
    dropped.current = new Set(gone);
    setCollapsed((prev) => {
      const next = new Set(prev);
      for (const p of gone) next.delete(p);
      return next;
    });
  }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const moved = (from: string, to: string) => {
    const back = movedTurned(dropped.current, from, to);
    setCollapsed((prev) => {
      const next = movedTurned(prev, from, to);
      return back === dropped.current ? next : new Set([...next, ...[...back].filter((p) => !dropped.current.has(p))]);
    });
  };
  const movedRef = useRef(moved);
  movedRef.current = moved;
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  // the folder whose emoji picker is open, under its row
  const [picking, setPicking] = useState<{ entry: FileEntry; x: number; y: number } | null>(null);
  // the folder a drag would land in ("" = the root), the line between rows it would land on, and the paths dragged
  const [drop, setDrop] = useState<string | null>(null);
  // a drag from outside is over the tree: the top lights too, when that is where it would go
  const [outside, setOutside] = useState(false);
  // what a drop added, to be chosen and brought into view as the app lists it: those still to come, and the rows of
  // those that have
  const [wanted, setWanted] = useState<readonly string[]>([]);
  const arrived = useRef<readonly string[]>([]);
  // the closed folder a drag from outside is held over, and when it opens
  const spring = useRef<{ path: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [line, setLine] = useState<{ path: string; side: Exclude<DropSpot, "into"> } | null>(null);
  const dragged = useRef<readonly string[] | null>(null);
  const [dragging, setDragging] = useState<readonly string[]>([]);
  // the name of a joined row the pointer went down on: what a drag from there moves
  const pressed = useRef<string | undefined>(undefined);
  // the name the keys act on in a joined row, when not its last; and what a screen reader hears as it changes
  const [at, setAt] = useState<{ row: string; folder: string } | null>(null);
  const [said, setSaid] = useState("");
  const parents = useMemo(() => parentsOf(entries), [entries]);
  // the entries as the host gave them: what a joined row's names stand for, and where a move or a drop really goes
  const byPath = useMemo(() => new Map(all.map((e) => [e.path, e])), [all]);
  const holders = useMemo(() => parentsOf(all), [all]);
  /** The row that draws `path`: its own, or the joined row it is a name of. */
  const rowOf = (path: string) => entries.find((r) => r.path === path || r.chain?.some((f) => f.path === path));
  const current = (row: TreeRow) =>
    (at?.row === row.path && row.chain?.find((f) => f.path === at.folder)) || ownOf(row);
  const setName = (row: TreeRow, folder: FileEntry | undefined) =>
    setAt(folder && folder.path !== row.path ? { row: row.path, folder: folder.path } : null);
  // each row's place among its folder's rows (aria-level, aria-setsize, aria-posinset: the depth is announced)
  const places = useMemo(() => {
    const kids = new Map<string, FileEntry[]>();
    for (const e of entries) {
      const k = parents.get(e.path)?.path ?? "";
      kids.set(k, [...(kids.get(k) ?? []), e]);
    }
    const out = new Map<string, { at: number; of: number }>();
    for (const list of kids.values()) list.forEach((e, i) => out.set(e.path, { at: i + 1, of: list.length }));
    return out;
  }, [entries, parents]);
  const rows = visible(entries, shut);
  // a row in view past the third level: the narrow indent's guide lines show
  const deep = rows.some((r) => r.depth >= DEEP);
  const DND = "application/x-paperboat-file";
  // the rows chosen (paths, in the tree's order) and the one the next Shift press runs from
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const anchor = useRef<string | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  // the row with the focus: its folder's guide line is drawn a shade darker
  const [focused, setFocused] = useState<string | null>(null);
  const picked = useMemo(() => new Set(chosen), [chosen]);
  const entriesOf = (paths: readonly string[]) =>
    paths
      .map((p) => entries.find((e) => e.path === p))
      .filter((e) => !!e)
      .map(ownOf);
  const setPicked = (next: readonly string[]) => {
    setWanted([]);
    if (next.length === chosen.length && next.every((p, i) => p === chosen[i])) return;
    setChosen(next);
    onSelect?.(entriesOf(next));
  };
  const pick = (path: string, how: ChooseHow) => {
    const r = choose(rows, chosen, anchor.current, path, how);
    anchor.current = r.anchor;
    setPicked(r.chosen);
  };
  const multi = !!onSelect;
  const rowEls = () =>
    box.current?.querySelectorAll<HTMLElement>("[role=treeitem]") ?? ([] as unknown as NodeListOf<HTMLElement>);
  const focusRow = (i: number) => rowEls()[i]?.focus();
  // A row Delete took (or the menu's Delete…) leaves the tree with nowhere to put the focus: once it is gone, the row
  // now in its place (else the last) takes it, so Ctrl Z in the tree brings it back at once (paperboat-ui#232).
  // Only while nothing else took the focus meanwhile (a question the app asked, a click elsewhere).
  const refocus = useRef<{ paths: string[]; index: number } | null>(null);
  // the rows Delete on `entry` takes: the chosen ones when it is one of them, else it alone; what a folder that goes
  // too holds goes with it, once. A chosen row in a folder since shut stays: it isn't seen
  const canDelete = !!(actions.onDelete || actions.onDeleteMany);
  const inside = (e: FileEntry, folder: FileEntry) =>
    e.path.startsWith(`${folder.path}/`) || e.path.startsWith(`${folder.path}#`);
  const goingWith = (entry: FileEntry) => {
    const some = (picked.has(entry.path) ? rows.filter((r) => picked.has(r.path)).map(ownOf) : [entry]).filter(
      (e) => !e.ghost,
    );
    const folders = some.filter((e) => e.kind === "folder");
    return some.filter((e) => !folders.some((f) => inside(e, f)));
  };
  const deleting = (entry: FileEntry) => {
    const going = goingWith(entry);
    if (!going.length) return;
    // where the focus goes once they are gone: the place of the row pressed, among those that stay
    const from = rows.indexOf(rowOf(entry.path)!);
    const above = rows.slice(0, from).filter((r) => !going.some((g) => r.path === g.path || inside(r, g)));
    refocus.current = { paths: going.map((e) => e.path), index: above.length };
    trashTogether(refocus.current.paths);
    if (actions.onDeleteMany && (going.length > 1 || !actions.onDelete)) actions.onDeleteMany(going);
    else for (const e of going) actions.onDelete?.(e);
    if (picked.has(entry.path)) {
      anchor.current = undefined;
      setPicked([]);
    }
  };
  // Ctrl Z and Ctrl Shift Z are the steps' undo and redo (never Ctrl Y: the shortcut registry), and the tree's own:
  // no canvas or window hears them too
  const stepped = (e: ReactKeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "z") return;
    const run = e.shiftKey ? actions.onRedo : actions.onUndo;
    if (!run) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  };
  useLayoutEffect(() => {
    const r = refocus.current;
    if (!r) return;
    const left = r.paths.filter((p) => byPath.has(p));
    if (left.length === r.paths.length) return; // none gone (yet: the app's trash is a round trip)
    const at = document.activeElement;
    const lost = !at || at === document.body || !at.isConnected;
    if (lost && rows.length) focusRow(Math.min(r.index, rows.length - 1));
    else if (lost) box.current?.focus(); // the last row: the tree holds the focus itself, for Ctrl Z
    // the rest still to go: followed while the focus stays in the tree
    refocus.current = left.length && (lost || box.current?.contains(at)) ? { paths: left, index: r.index } : null;
  }, [entries]); // eslint-disable-line react-hooks/exhaustive-deps

  // A joined row that comes apart (a second entry in one of its folders) was open there: that folder stays open, the
  // rest of the row as it was (paperboat-ui#476). Not across another hub or folder (`keep`).
  const joined = useRef<{ keep?: string; paths: ReadonlySet<string> }>(undefined);
  useLayoutEffect(() => {
    if (!entries.length) return;
    const was = joined.current;
    joined.current = { keep, paths: joinedIn(entries) };
    if (!was || was.keep !== keep) return;
    const parted = entries.filter((e) => e.kind === "folder" && was.paths.has(e.path));
    if (!parted.length) return;
    setCollapsed((prev) => {
      const next = new Set(prev);
      for (const { path } of parted)
        if (isShut(path, closed, NONE, next)) {
          if (next.has(path)) next.delete(path);
          else next.add(path);
        }
      return next;
    });
  }, [entries, keep]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reveal in Files: open the folders holding the path, choose it, then (once its row is drawn) scroll to it and focus it
  const revealed = useRef<{ path: string } | undefined>(undefined);
  // the row to scroll into view once it is drawn: at first the open file's (it is revealed, its folders open)
  const showing = useRef<string | null>(active ?? null);
  const focusShown = useRef(false);
  /** Open the folders down to `path` (those the user shut too). */
  const openHolders = (path: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      let changed = false;
      // the rows holding it (a compact row is one), up from its own folder
      const holders: string[] = [];
      for (let f = parents.get(path); f; f = parents.get(f.path)) holders.push(f.path);
      for (const f of holders)
        if (isShut(f, closed, NONE, next)) {
          if (next.has(f)) next.delete(f);
          else next.add(f);
          changed = true;
        }
      return changed ? next : prev;
    });
  // The open file, however it was opened (a link, search, the graph, back and forward, a new file, a class loaded
  // after the tree): its folders open and its row comes into view, without the focus, as VS Code's autoReveal
  // (paperboat-ui#361). Once for each file: a folder the user shuts afterwards stays shut.
  const autoShown = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!active || autoShown.current === active || !entries.some((e) => e.path === active)) return;
    autoShown.current = active;
    openHolders(active);
    if (showing.current === null) showing.current = active;
  });
  useEffect(() => {
    const row = reveal && rowOf(reveal.path);
    if (!reveal || !row || revealed.current === reveal) return;
    revealed.current = reveal;
    openHolders(row.path);
    anchor.current = row.path;
    setPicked([row.path]);
    setAt(reveal.path === row.path ? null : { row: row.path, folder: reveal.path });
    showing.current = row.path;
    focusShown.current = true;
  });
  useEffect(() => {
    const p = showing.current;
    const i = p === null ? -1 : rows.findIndex((r) => r.path === p);
    if (i < 0) return;
    showing.current = null;
    const row = rowEls()[i];
    if (focusShown.current) row?.focus({ preventScroll: true });
    focusShown.current = false;
    row?.scrollIntoView?.({ block: "nearest" });
  });

  useEffect(() => keepPage(), []);
  useEffect(() => unspring, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wanted.length) return;
    const there = wanted.filter((p) => rowOf(p));
    if (!there.length) return;
    const found = there.map((p) => rowOf(p)!.path);
    for (const path of found) openHolders(path);
    if (!arrived.current.length) showing.current = found[0];
    arrived.current = [...new Set([...arrived.current, ...found])];
    anchor.current = arrived.current[0];
    setPicked(arrived.current);
    // the rest as they come: the app's list may lag
    setWanted(wanted.filter((p) => !there.includes(p)));
  }, [wanted, entries]); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(
    ref,
    () => ({
      openNewMenu: (x, y) => setMenu({ x, y }),
      collapseAll: () => collapseRef.current(),
      pickIcon: (entry) => pickIconRef.current(entry),
      moved: (from, to) => movedRef.current(from, to),
    }),
    [],
  );
  const collapseAll = () => {
    setCollapsed(closed ? new Set() : new Set(entries.filter((e) => e.kind === "folder").map((e) => e.path)));
    if (box.current) scrollBy(box.current, -viewTop(box.current));
  };
  const pickIcon = (entry: FileEntry) => {
    const row = rowOf(entry.path);
    const el = row && rowEls()[rows.indexOf(row)];
    if (!el) return;
    const name = nameEl(el, entry.path);
    const r = el.getBoundingClientRect();
    setMenu(null);
    const x = name ? name.getBoundingClientRect().left : r.left + 8 + indentOf(row.depth);
    const z = pageZoom(),
      place = inWindow(
        { left: x, top: r.bottom },
        { width: 300 * z, height: 380 * z },
        { width: innerWidth, height: innerHeight },
      );
    setPicking({ entry, x: place.left / z, y: place.top / z });
  };
  const collapseRef = useRef(collapseAll);
  collapseRef.current = collapseAll;
  const pickIconRef = useRef(pickIcon);
  pickIconRef.current = pickIcon;

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", close);
    };
  }, [menu]);

  const close = () => setMenu(null);
  const toggle = (path: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  // ── drag and drop: the tree's own rows, and files from outside the page ──
  /** The folder a drop on `row` goes to (undefined: the root): the one whose name it is on, else as the row says. */
  const folderAt = (row: TreeRow | undefined, name: FileEntry | undefined) =>
    name ?? (row && (row.kind === "folder" ? ownOf(row) : holders.get(row.path)));
  /** A drop from outside passes a row that is a file, though it unfolds, to the folder that file is in. */
  const onDisk = (folder: FileEntry | undefined) => {
    while (folder?.inFile) folder = holders.get(folder.path);
    return folder;
  };
  /** The dragged entries that would move there: none when the drop isn't allowed or would change nothing. */
  const landing = (folder: FileEntry | undefined, sources: readonly string[]) =>
    sources.some((s) => within(holders, folder, s))
      ? []
      : sources.filter((s) => dropTarget(all, holders, folder, s).ok);
  // a line beside a joined row is beside its first folder, where the line is drawn
  const lineRow = (row: TreeRow) => row.chain?.[0] ?? row;
  // over a row: on its edges (with onReorder) the line before or after it, else the folder that holds it takes the
  // drop (the row itself when it is a folder). One entry only takes a line, and a name before the last takes none.
  const spotOf = (e: DragEvent, row: TreeRow | undefined, sources: readonly string[]): DropSpot => {
    if (!row || !actions.onReorder || sources.length !== 1) return "into";
    const name = namedIn(row, e.target);
    if (name && name.path !== row.path) return "into";
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const spot = dropSpot(row, e.clientY - r.top, r.height, true);
    // its own joined row: a line there would pull a name out of it
    if (spot === "into" || row.chain?.some((f) => f.path === sources[0])) return "into";
    return reorderOk(all, holders, lineRow(row), sources[0]) ? spot : "into";
  };
  const unspring = () => {
    if (spring.current) clearTimeout(spring.current.timer);
    spring.current = null;
  };
  /** Opens the folder's row, if it is shut. */
  const openRow = (path: string) =>
    setCollapsed((prev) => {
      if (!isShut(path, closed, NONE, prev)) return prev;
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  const springOn = (row: TreeRow | undefined) => {
    const path = row && row.kind === "folder" && shut(row.path) ? row.path : undefined;
    if (spring.current?.path === path) return;
    unspring();
    if (path === undefined) return;
    spring.current = { path, timer: setTimeout(() => openRow(path), SPRING) };
  };
  const over = (e: DragEvent, row: TreeRow | undefined) => {
    const own = e.dataTransfer.types.includes(DND);
    const sources = own ? dragged.current : null;
    const takes = drops || actions.onDropFiles;
    if (!sources && (own || !takes || !e.dataTransfer.types.includes("Files"))) return;
    e.stopPropagation();
    setOutside(!sources);
    springOn(sources ? undefined : row);
    const spot = sources ? spotOf(e, row, sources) : "into";
    if (row && spot !== "into") {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDrop(null);
      if (line?.path !== row.path || line.side !== spot) setLine({ path: row.path, side: spot });
      return;
    }
    setLine(null);
    const under = folderAt(row, row && namedIn(row, e.target));
    const folder = sources ? under : onDisk(under);
    if (sources && !landing(folder, sources).length) {
      setDrop(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = sources ? "move" : "copy";
    setDrop(folder?.path ?? "");
  };
  const take = (data: DataTransfer, folder: FileEntry | undefined) => {
    const taken = all.filter((e) => !e.ghost && holders.get(e.path)?.path === folder?.path).map((e) => e.name);
    // open at once, so what comes is seen coming
    const row = folder && rowOf(folder.path);
    if (row) openRow(row.path);
    const into = { path: folder?.path ?? "", name: folder?.name ?? rootName ?? "the top folder", taken };
    void runDrop(drops!, data, into).then((paths) => {
      arrived.current = [];
      setWanted(paths);
    });
  };
  const land = (e: DragEvent, row: TreeRow | undefined) => {
    e.preventDefault();
    e.stopPropagation();
    const data = e.dataTransfer.getData(DND);
    const sources = dragged.current ?? (data ? [data] : null);
    dragged.current = null;
    setDrop(null);
    setLine(null);
    setDragging([]);
    setOutside(false);
    unspring();
    const under = folderAt(row, row && namedIn(row, e.target));
    const folder = sources ? under : onDisk(under);
    if (!sources) {
      if (drops) return take(e.dataTransfer, folder);
      const files = [...(e.dataTransfer.files ?? [])];
      if (files.length) actions.onDropFiles?.(files, folder, e.dataTransfer);
      return;
    }
    const spot = spotOf(e, row, sources);
    if (row && spot !== "into") {
      const from = byPath.get(sources[0]);
      if (from) actions.onReorder?.(from, lineRow(row), spot);
      return;
    }
    const moving = landing(folder, sources)
      .map((s) => byPath.get(s))
      .filter((f) => !!f);
    if (!moving.length || !actions.onMove) return;
    moveTogether(moving.map((f) => f.path));
    for (const from of moving) actions.onMove(from, folder);
    if (sources.length > 1) {
      // their paths have changed
      anchor.current = undefined;
      setPicked([]);
    }
  };

  // an app's Rename may move too: what it moves is no part of a drag its question left open
  const rename = (entry: FileEntry) => {
    moveTogether([]);
    actions.onRename?.(entry);
  };
  const parentOf = (entry?: FileEntry) => (entry?.kind === "folder" ? entry : undefined);
  const menuAt = (entry: FileEntry | undefined, x: number, y: number) => setMenu({ entry, x, y });
  // a ghost's press: its menu, under the row (a ghost has nothing to open)
  const ghostMenu = (entry: FileEntry, el: HTMLElement) => {
    if (!menuFor) return;
    const r = el.getBoundingClientRect();
    menuAt(entry, r.left + 8 + indentOf(entry.depth), r.bottom);
  };

  // ── the band: the folders holding the first row in view, once the innermost is on the third level or deeper ──
  const [band, setBand] = useState<readonly FileEntry[]>([]);
  const bandBox = useRef<HTMLElement>(null);
  const [bandH, setBandH] = useState(0);
  const measure = () => {
    const el = box.current;
    if (!el) return;
    const els = rowEls();
    const top = viewTop(el);
    const topRow = (below: number) => {
      // the first row whose bottom is under `below` (rows are in order: a binary search)
      let lo = 0,
        hi = els.length - 1,
        at = -1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (els[mid].offsetTop + els[mid].offsetHeight > below) {
          at = mid;
          hi = mid - 1;
        } else lo = mid + 1;
      }
      return at < 0 ? undefined : rows[at];
    };
    const shown = bandBox.current?.offsetHeight ?? 0;
    let chain = bandChain(parents, topRow(top + shown));
    if (!chain.length && shown) chain = bandChain(parents, topRow(top));
    setBand((was) => (was.length === chain.length && was.every((f, i) => f.path === chain[i].path) ? was : chain));
  };
  const frame = useRef(0);
  const onScroll = () => {
    setTip(null);
    clearTimeout(frame.current);
    frame.current = window.setTimeout(measure, 16); // a frame's time: once a frame at most while scrolling
  };
  useEffect(() => () => clearTimeout(frame.current), []);
  // The tree scrolls itself when its host bounds its height; a host that doesn't (the tree as tall as its rows, in a
  // panel body that scrolls) has an ancestor scroll it. The band, its scroll padding and Up to a folder follow
  // whichever scrolls (paperboat-ui#361: Malachite's and Julix's Files never showed the band).
  const [outer, setOuter] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const s = el ? scrollerOf(el) : null;
    const o = s && s !== el ? s : null;
    if (o !== outer) setOuter(o);
  });
  const onScrollRef = useRef(onScroll);
  onScrollRef.current = onScroll;
  useEffect(() => {
    if (!outer) return;
    const on = () => onScrollRef.current();
    outer.addEventListener("scroll", on, { passive: true });
    return () => outer.removeEventListener("scroll", on);
  }, [outer]);
  useEffect(() => {
    if (!outer) return;
    const was = outer.style.scrollPaddingTop;
    outer.style.scrollPaddingTop = bandH ? `${bandH + 4}px` : was;
    return () => {
      outer.style.scrollPaddingTop = was;
    };
  }, [outer, bandH]);
  // rows came or went (a folder opened, the host's entries): the band again
  useLayoutEffect(measure, [rows.length, entries]); // eslint-disable-line react-hooks/exhaustive-deps
  // the band came or went: its own height changes which row is first in view, so once more
  useLayoutEffect(() => {
    const h = band.length ? (bandBox.current?.offsetHeight ?? 0) : 0;
    if (h !== bandH) {
      setBandH(h);
      measure();
    }
  }, [band]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── names cut in the middle to the room their row has (the tree's width, the row's indent and badge) ──
  const [fit, setFit] = useState<ReadonlyMap<string, string>>(new Map());
  const [fitted, setFitted] = useState<ReadonlyMap<string, readonly string[]>>(new Map());
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    document.fonts?.ready.then(() => !gone && setWidth(-1)); // measured again in the fonts it draws with
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => {
      gone = true;
      ro.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    const els = rowEls();
    const next = new Map<string, string>();
    const names = new Map<string, string[]>(); // the joined rows'
    const room = new Map<string, { nm: Element; w: number }>();
    els.forEach((r, i) => {
      const e = rows[i];
      const nm = r.querySelector(".nm");
      if (!e || !nm) return;
      if (e.chain) {
        const cuts = fitNames(
          e.chain.map((f) => f.name),
          nm.clientWidth - 4, // its own padding (files.css)
          nm,
        );
        if (cuts) names.set(e.path, cuts);
        return;
      }
      room.set(e.path, { nm, w: nm.clientWidth });
      const cut = fitIn(e.name, nm.clientWidth, nm);
      if (cut) next.set(e.path, cut);
    });
    // two rows of one folder never read the same: a longer tail (less head) until they differ, while it fits
    const byLabel = new Map<string, FileEntry[]>();
    for (const e of rows) {
      if (!next.has(e.path)) continue;
      const k = `${parents.get(e.path)?.path ?? ""}\n${next.get(e.path)}`;
      byLabel.set(k, [...(byLabel.get(k) ?? []), e]);
    }
    for (const same of byLabel.values()) {
      if (same.length < 2) continue;
      for (let more = 1; more <= 24; more++) {
        const cuts = same.map((e) => {
          const r = room.get(e.path)!;
          return fitIn(e.name, r.w, r.nm, more) ?? e.name;
        });
        if (new Set(cuts).size === cuts.length) {
          same.forEach((e, i) => next.set(e.path, cuts[i]));
          break;
        }
      }
    }
    setFit((was) => (was.size === next.size && [...next].every(([p, c]) => was.get(p) === c) ? was : next));
    setFitted((was) =>
      was.size === names.size && [...names].every(([p, c]) => was.get(p)?.join("/") === c.join("/")) ? was : names,
    );
  }, [rows.length, entries, width, deep]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Up to a folder: its row just under the band, chosen and with the focus (a crumb, the hidden folders' menu). */
  const goTo = (f: FileEntry) => {
    const el = box.current;
    const i = rows.findIndex((r) => r.path === f.path);
    const row = rowEls()[i];
    if (!el || !row) return;
    // the band the folder would show under: its own holders', when the innermost is deep enough
    const under = bandChain(parents, f).length ? (bandBox.current?.offsetHeight ?? 0) : 0;
    scrollBy(el, row.offsetTop - viewTop(el) - under - 2);
    anchor.current = f.path;
    setPicked([f.path]);
    row.focus({ preventScroll: true });
    measure();
  };
  const toTop = () => {
    const el = box.current;
    if (!el) return;
    scrollBy(el, -viewTop(el));
    focusRow(0);
    measure();
  };

  // ── the tooltip: a row's name and path, after the pointer rests on it (the kit's tooltip, never the native title) ──
  const [tip, setTip] = useState<{ entry: FileEntry; left: number; top: number } | null>(null);
  const tipTimer = useRef(0);
  useEffect(() => () => clearTimeout(tipTimer.current), []);
  const tipOn = (entry: FileEntry, el: HTMLElement) => {
    clearTimeout(tipTimer.current);
    tipTimer.current = window.setTimeout(() => {
      if (!el.isConnected || dragged.current) return;
      const r = el.getBoundingClientRect(),
        z = pageZoom();
      setTip({ entry, left: Math.max(8, (r.left + 8 + indentOf(entry.depth)) / z), top: r.bottom / z + 4 });
    }, TIP_MS);
  };
  const tipOff = () => {
    clearTimeout(tipTimer.current);
    setTip(null);
  };

  // guide lines, once a row in view is deep: one a level, the focused row's own folder a shade darker
  const focusedEntry = focused ? rows.find((r) => r.path === focused) : undefined;
  const hereFolder =
    focusedEntry &&
    (focusedEntry.kind === "folder" && !shut(focusedEntry.path)
      ? focusedEntry.path
      : parents.get(focusedEntry.path)?.path);
  const guides = (entry: FileEntry) => {
    if (!deep || entry.depth === 0) return null;
    const out = [];
    for (let f = parents.get(entry.path); f; f = parents.get(f.path))
      out.push(
        <span
          key={f.path}
          className={`file-guide${f.path === hereFolder ? " here" : ""}`}
          style={{ left: 8 + indentOf(f.depth) + 7 }}
          aria-hidden="true"
        />,
      );
    return out;
  };

  // the menu's Move to trash, an app's own item too: with several rows it counts and moves them all, and the focus goes
  // on to the row in their place, as after the Del key
  const many = (entry: FileEntry | undefined) => (entry && picked.has(entry.path) ? goingWith(entry) : []);
  const manyWords = (n: number, one: string) => (n > 1 ? `Move ${n} items to trash` : one);
  const ownMenu = (entry: FileEntry | undefined) => {
    const items = menuFor!(
      entry,
      entry && !picked.has(entry.path) ? [entry] : entriesOf(chosen.length ? chosen : entry ? [entry.path] : []),
    );
    if (!entry || !canDelete || !goingWith(entry).length) return items;
    return items.map((m) =>
      typeof m === "object" && "id" in m && (m.id === "trash" || m.id === "delete")
        ? { ...m, label: manyWords(many(entry).length, m.label), run: () => deleting(entry) }
        : m,
    );
  };

  const item = (label: string, run: () => void, danger = false, keys?: string) => (
    <button
      type="button"
      role="menuitem"
      className={danger ? "danger" : ""}
      onClick={() => {
        run();
        close();
      }}
    >
      {label}
      {keys && <kbd className="menu-shortcut">{keys}</kbd>}
    </button>
  );

  return (
    <div
      ref={box}
      tabIndex={-1} // not in Tab's order: it takes the focus once its last row is gone
      className={`files-tree${deep ? " deep" : ""}${outer ? " outer" : ""}${outside && drop === "" ? " drop-root" : ""}`}
      style={bandH && !outer ? { scrollPaddingTop: bandH + 4 } : undefined}
      onScroll={onScroll}
      onPointerLeave={tipOff}
      onPointerDown={tipOff}
      onKeyDown={(e) => {
        tipOff();
        if (e.target === e.currentTarget) stepped(e); // a row hears its own
        // Ctrl A is the tree's: every row where the app takes several, else nothing. Never the window's text
        const all = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a";
        if (!all || typingIn(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        if (multi) setPicked(rows.map((r) => r.path));
      }}
      onDragEnter={(e) => over(e, undefined)}
      onDragOver={(e) => over(e, undefined)}
      onDrop={(e) => land(e, undefined)}
      onDragLeave={(e) => {
        // out of the tree: no line stays drawn where the drop would no longer land
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setLine(null);
          setDrop(null);
          setOutside(false);
          unspring();
        }
      }}
      onDragEnd={() => {
        dragged.current = null;
        setDrop(null);
        setLine(null);
        setDragging([]);
      }}
    >
      <div className="file-band-dock">
        {band.length > 0 && (
          <Band
            ref={bandBox}
            chain={band}
            rootName={rootName ?? ariaLabel}
            onCrumb={goTo}
            onTop={toTop}
            key={band.map((f) => f.path).join("\n")}
          />
        )}
      </div>
      {rows.length === 0 && <p className="files-empty">{labels.empty ?? "No files here yet."}</p>}
      <div role="tree" className="files-rows" aria-label={ariaLabel} aria-multiselectable={multi || undefined}>
        {rows.map((entry) => {
          const here = entry.path === active || picked.has(entry.path);
          const open = entry.kind === "folder" && !shut(entry.path);
          const name = current(entry);
          const gone = dragging.some((p) => p === entry.path || entry.chain?.some((f) => f.path === p));
          return (
            <button
              key={entry.path}
              type="button"
              role="treeitem"
              aria-expanded={entry.kind === "folder" ? open : undefined}
              aria-level={entry.depth + 1}
              aria-setsize={places.get(entry.path)?.of}
              aria-posinset={places.get(entry.path)?.at}
              aria-selected={here}
              data-path={entry.path}
              className={`file-row${here ? " on" : ""}${entry.ghost ? " ghost" : ""}${gone ? " dragged" : ""}${drop && drop === entry.path ? " drop-target" : ""}${drop && entry.path !== drop && within(parents, parents.get(entry.path), drop) ? " drop-inside" : ""}`}
              style={{ paddingLeft: 8 + indentOf(entry.depth) }}
              aria-description={name.path === entry.name ? undefined : name.path}
              onPointerEnter={(e) => tipOn(entry, e.currentTarget)}
              onPointerLeave={tipOff}
              onFocus={() => {
                setFocused(entry.path);
                if (at && at.row !== entry.path) setAt(null);
                setSaid("");
              }}
              draggable={!entry.ghost && !!(actions.onMove || actions.onReorder)}
              onPointerDown={(e) => {
                pressed.current = namedIn(entry, e.target)?.path;
              }}
              onDragStart={(e) => {
                if (entry.ghost || !(actions.onMove || actions.onReorder)) return;
                tipOff();
                const grabbed = entry.chain?.find((f) => f.path === pressed.current);
                const one = grabbed ?? ownOf(entry);
                // a chosen row takes the chosen ones with it
                const sources = picked.has(one.path) ? goingWith(one).map((f) => f.path) : [one.path];
                dragged.current = sources;
                setDragging(sources);
                e.dataTransfer.setData(DND, one.path);
                e.dataTransfer.effectAllowed = "move";
                // dragged by a name of a joined row: that name is what goes, not the row
                const text = grabbed && nameEl(e.currentTarget, grabbed.path);
                if (text) e.dataTransfer.setDragImage?.(text, 8, 8);
              }}
              // `dragenter` as well: a drop let go as the drag comes onto a row is lost unless the row has taken it
              onDragEnter={(e) => over(e, entry)}
              onDragOver={(e) => over(e, entry)}
              onDrop={(e) => land(e, entry)}
              onClick={(e) => {
                if (entry.ghost) {
                  pick(entry.path, "one");
                  ghostMenu(entry, e.currentTarget);
                  return;
                }
                if (multi && (e.shiftKey || e.ctrlKey || e.metaKey)) {
                  setAt(null);
                  pick(entry.path, e.shiftKey ? "range" : "toggle");
                  return;
                }
                const on = namedIn(entry, e.target);
                const byKeys = !on && !e.detail; // Space's own click keeps the keys' name
                if (!byKeys) setName(entry, on);
                pick(entry.path, "one");
                if (entry.kind === "folder") {
                  toggle(entry.path);
                  actions.onFolder?.(on ?? (byKeys ? name : ownOf(entry)));
                } else actions.onOpen?.(entry, { keep: false });
              }}
              onDoubleClick={
                entry.kind === "file" && !entry.ghost && actions.onOpen
                  ? () => actions.onOpen!(entry, { keep: true })
                  : undefined
              }
              onKeyDown={(e) => {
                const mod = e.ctrlKey || e.metaKey,
                  k = e.key.toLowerCase(),
                  i = rows.indexOf(entry);
                // ← → in a joined row go between its names first (as VS Code's compact folders)
                const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
                const beside = step && !mod && !e.altKey && !e.shiftKey ? entry.chain : undefined;
                const to = beside?.[beside.findIndex((f) => f.path === name.path) + step];
                if (beside && to) {
                  e.preventDefault();
                  e.stopPropagation();
                  setName(entry, to);
                  setSaid(`${to.name}, folder ${beside.indexOf(to) + 1} of ${beside.length} in ${entry.name}`);
                  return;
                }
                if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !mod && !e.altKey) {
                  const to = rows[i + (e.key === "ArrowDown" ? 1 : -1)];
                  if (!to) return;
                  e.preventDefault();
                  e.stopPropagation(); // the tree moved: a card's own arrows (HubFiles before) would move again
                  // a plain arrow only moves; Shift with nothing chosen yet runs from the row it starts on
                  if (e.shiftKey && multi) {
                    if (!chosen.length || !rows.some((r) => r.path === anchor.current)) anchor.current = entry.path;
                    pick(to.path, "range");
                  }
                  focusRow(i + (e.key === "ArrowDown" ? 1 : -1));
                } else if (multi && !typingIn(e.target) && !e.altKey && !e.shiftKey && e.key === " ") {
                  // Space alone chooses the row or lets it go again, on every system (julix#142: Ctrl Space is a
                  // Mac's input-source switch); Ctrl Space does the same where it reaches the page
                  e.preventDefault();
                  pick(entry.path, "toggle");
                } else if (e.key === "Escape" && chosen.length) {
                  e.preventDefault();
                  e.stopPropagation(); // letting go of the rows is all it does
                  anchor.current = undefined; // and of the run's start: a Ctrl press next starts afresh
                  setPicked([]);
                } else if (mod && !e.altKey && k === "z") {
                  stepped(e);
                } else if (e.key === "Delete" && !mod && !e.altKey && canDelete && !entry.ghost) {
                  // only Del: Backspace goes up a level (paperboat-ui#359)
                  e.preventDefault();
                  deleting(name);
                } else if (isDeleteKey(e, onMac()) && canDelete && !entry.ghost && !typingIn(e.target)) {
                  // a Mac keyboard has no Del: ⌘ Backspace moves to the trash, as in Finder (paperboat-ui#398)
                  e.preventDefault();
                  deleting(name);
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (entry.ghost) ghostMenu(entry, e.currentTarget);
                  else if (entry.kind === "folder") toggle(entry.path);
                  else actions.onOpen?.(entry, { keep: false });
                } else if (e.key === "F2" && actions.onRename && !entry.ghost) {
                  e.preventDefault();
                  rename(name);
                } else if (e.key === "ArrowRight" && entry.kind === "folder" && shut(entry.path)) {
                  e.preventDefault();
                  toggle(entry.path);
                } else if (e.key === "ArrowLeft" && !mod && !e.altKey && entry.kind === "folder" && !shut(entry.path)) {
                  e.preventDefault();
                  toggle(entry.path);
                } else if ((e.key === "ArrowLeft" || e.key === "Backspace") && !mod && !e.altKey && !e.shiftKey) {
                  // up to the folder that holds the row (Left closes an open folder first)
                  const up = parents.get(entry.path);
                  if (!up) return;
                  e.preventDefault();
                  e.stopPropagation();
                  focusRow(rows.indexOf(up));
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (entry.ghost) {
                  ghostMenu(entry, e.currentTarget);
                  return;
                }
                // on a name, that folder's menu; the Menu key (no right button, no Ctrl click) is for the keys' name
                const keys = e.button !== 2 && !e.ctrlKey;
                const on = namedIn(entry, e.target) ?? (keys ? name : ownOf(entry));
                setName(entry, on);
                if (!picked.has(entry.path)) pick(entry.path, "one");
                menuAt(on, e.clientX, e.clientY);
              }}
            >
              {guides(entry)}
              {line?.path === entry.path && (
                <span
                  className={`file-drop-line ${line.side}`}
                  style={{ left: 28 + indentOf(entry.depth) }}
                  aria-hidden="true"
                />
              )}
              <span className="caret">
                {entry.kind === "folder" && <Icon name={open ? "chevron-down" : "chevron-right"} />}
              </span>
              <span className="file-icon">{entry.glyph ?? <TypeIcon entry={entry} open={open} />}</span>
              {entry.chain ? (
                <JoinedName
                  row={{ ...entry, chain: entry.chain }}
                  cuts={fitted.get(entry.path)}
                  mark={(f) =>
                    `${f.path === name.path ? " at" : ""}${f.path === name.path && f.path !== entry.path ? " up" : ""}${drop === f.path ? " drop-target" : ""}${menu?.entry?.path === f.path ? " menu-for" : ""}`
                  }
                />
              ) : (
                <CutName name={entry.name} cut={fit.get(entry.path)} />
              )}
              {entry.people?.length ? (
                <span className="file-people">
                  {entry.people.map(({ id, ...person }, index) => (
                    <PersonDisc key={id ?? `${person.name}:${index}`} {...person} small />
                  ))}
                </span>
              ) : null}
              {entry.warn ? (
                <span className="file-warn" title={entry.warn}>
                  <Icon name="warning" />
                  {entry.warn}
                </span>
              ) : (
                <span className="k">{entry.badge ?? ""}</span>
              )}
            </button>
          );
        })}
      </div>
      {/* not a status role: an app has its own, and this one only speaks the name ← → landed on */}
      <span className="pb-said" aria-live="polite" aria-atomic="true">
        {said}
      </span>
      {tip && (
        <div className="bar-tip file-tip" role="tooltip" style={{ left: tip.left, top: tip.top }}>
          <b>{tip.entry.name}</b>
          {tip.entry.path !== tip.entry.name && <span>{tip.entry.path}</span>}
        </div>
      )}
      {picking && actions.onSetIcon && (
        <EmojiPicker
          current={picking.entry.icon}
          style={{ left: picking.x, top: picking.y }}
          onPick={(emoji) => actions.onSetIcon?.(picking.entry, emoji)}
          onReset={picking.entry.icon ? () => actions.onSetIcon?.(picking.entry, undefined) : undefined}
          onClose={() => setPicking(null)}
        />
      )}

      {menu && menuFor && (
        // its presses stay in it: the tree closes the menu on a press anywhere in the document, which would take the item
        // away before its click (as the tree's own menu below does)
        <PointerMenu at={menu} own>
          {menu.entry && (
            <div className="file-menu-head">
              {menu.entry.glyph ?? <TypeIcon entry={menu.entry} open={false} />}
              {menu.entry.name}
            </div>
          )}
          <Menu
            label={menu.entry ? `${menu.entry.name}: actions` : "New"}
            items={ownMenu(menu.entry)}
            onClose={close}
          />
        </PointerMenu>
      )}
      {menu && !menuFor && (
        <>
          <div className="file-menu-scrim" onPointerDown={close} />
          <PointerMenu at={menu} role="menu" aria-label="File actions">
            {actions.onNewFile && item(labels.newFile ?? "New file…", () => actions.onNewFile?.(parentOf(menu.entry)))}
            {actions.onNewFolder &&
              item(labels.newFolder ?? "New folder…", () => actions.onNewFolder?.(parentOf(menu.entry)))}
            {menu.entry &&
              actions.onOpen &&
              menu.entry.kind === "file" &&
              item(labels.open ?? "Open", () => actions.onOpen?.(menu.entry!, { keep: false }))}
            {menu.entry && actions.onRename && <hr />}
            {menu.entry && actions.onRename && item(labels.rename ?? "Rename…", () => rename(menu.entry!))}
            {menu.entry?.kind === "folder" &&
              !menu.entry.ghost &&
              actions.onSetIcon &&
              item(labels.setIcon ?? "Set icon…", () => {
                const entry = menu.entry!;
                // after the menu has closed: its own close would take the picker with it
                setTimeout(() => pickIcon(entry));
              })}
            {menu.entry?.kind === "folder" &&
              menu.entry.icon &&
              actions.onSetIcon &&
              item(labels.resetIcon ?? "Reset icon", () => actions.onSetIcon?.(menu.entry!, undefined))}
            {menu.entry &&
              actions.onDuplicate &&
              menu.entry.kind === "file" &&
              item(labels.duplicate ?? "Duplicate…", () => actions.onDuplicate?.(menu.entry!))}
            {menu.entry && actions.onCopyPath && <hr />}
            {menu.entry &&
              actions.onCopyPath &&
              item(labels.copyPath ?? "Copy path", () => actions.onCopyPath?.(menu.entry!))}
            {/* Move to trash last, as in every app's menu */}
            {menu.entry && canDelete && <hr />}
            {menu.entry &&
              canDelete &&
              item(
                manyWords(many(menu.entry).length, labels.delete ?? "Delete…"),
                () => deleting(menu.entry!),
                true,
                onMac() ? "⌘ Backspace" : "Delete",
              )}
          </PointerMenu>
        </>
      )}
    </div>
  );
});
