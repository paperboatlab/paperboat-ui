// The file tree (brand.html §14), shared by every app with files: Articula's Modelica packages and
// classes, Julix's and Malachite's scripts and folders. It owns only the interaction state (collapse,
// menu, drop); the host owns the entries and the mutations. Icons by file type (§11), from the registry.
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";

import { Icon } from "../icons/Icon.tsx";
import { Menu, type MenuEntry } from "../menus/Menu.tsx";
import { pageZoom } from "../theme/scale.ts";
import { fileIconFor } from "../icons/fileTypes.ts";
import {
  type ChooseHow,
  choose,
  type DropSpot,
  dropSpot,
  dropTarget,
  type FileEntry,
  holdersOf,
  isShut,
  parentsOf,
  reorderOk,
  visible,
  within,
} from "./tree.ts";

export type { FileEntry };

/** A menu at the pointer (screen pixels), kept on screen; `w`, `h` its room in the page's pixels. */
const placed = ({ x, y }: { x: number; y: number }, w: number, h: number, z = pageZoom()) => ({
  left: Math.min(x / z, innerWidth / z - w),
  top: Math.min(y / z, innerHeight / z - h),
});

export type FileLabels = {
  newFile?: string;
  newFolder?: string;
  open?: string;
  rename?: string;
  duplicate?: string;
  delete?: string;
  copyPath?: string;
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
  onDelete?: (entry: FileEntry) => void;
  onCopyPath?: (entry: FileEntry) => void;
  /** Move `source` into `target`; no target means the workspace root. */
  onMove?: (source: FileEntry, target?: FileEntry) => void;
  /** A drop between rows: put `source` on the line `before` or `after` `row` (the host's own order, Malachite's
   *  toctree). Given it, a row's edges take a drop as a line between rows (a folder's middle still takes the file
   *  into it, through `onMove`); without it, a drop only moves into folders, as before. */
  onReorder?: (source: FileEntry, row: FileEntry, side: "before" | "after") => void;
  /** Ctrl Z with the focus in the tree: the last file step back (`useFileHistory`). */
  onUndo?: () => void;
  /** Ctrl Shift Z with the focus in the tree: the file step again. */
  onRedo?: () => void;
};

export type FileTreeHandle = { openNewMenu: (x: number, y: number) => void };

type OpenMenu = { entry?: FileEntry; x: number; y: number };

function TypeIcon({ entry, open }: { entry: FileEntry; open: boolean }) {
  const { icon, tone } = fileIconFor(entry.name, entry.kind, open, entry.container);
  return (
    <span style={{ color: `var(--file-${tone})`, display: "inline-flex" }}>
      <Icon name={icon} />
    </span>
  );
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
     *  it acts on, the chosen ones when the press was on one of them, else the row pressed. */
    menu?: (entry?: FileEntry, chosen?: FileEntry[]) => MenuEntry[];
    /** The chosen rows changed (Shift and Ctrl or Cmd click, Shift ↑ ↓, Ctrl Space, Ctrl A; a plain press or Escape
     *  lets them go: []). Only a tree given it chooses several rows (a picker of one file doesn't). A plain press opens
     *  a file as before and chooses nothing more. */
    onSelect?: (chosen: FileEntry[]) => void;
    /** Folders start closed, but those holding `active`: a tree of a big hub draws only what it shows (paperboat-ui#129). */
    closed?: boolean;
    /** Reveal in Files (a tab's menu, a link): a new object for each request. The tree opens the folders down to
     *  `path` (those the user shut too), chooses its row, scrolls it into view and gives it the focus; a path it
     *  doesn't list yet waits for the entries that hold it. Showing the panel is the app's (its panel fit's `set`). */
    reveal?: { path: string };
  }
>(function FileTree(
  { entries, active, actions, labels = {}, ariaLabel = "Workspace", menu: menuFor, onSelect, closed = false, reveal },
  ref,
) {
  // the folders turned from how they start (open, or closed with `closed`)
  const [turned, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [holding] = useState(() => holdersOf(active));
  const shut = (path: string) => isShut(path, closed, holding, turned);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  // the folder a drag would land in ("" = the root), the line between rows it would land on, and the path dragged
  const [drop, setDrop] = useState<string | null>(null);
  const [line, setLine] = useState<{ path: string; side: Exclude<DropSpot, "into"> } | null>(null);
  const dragged = useRef<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const parents = useMemo(() => parentsOf(entries), [entries]);
  const rows = visible(entries, shut);
  const DND = "application/x-paperboat-file";
  // the rows chosen (paths, in the tree's order) and the one the next Shift press runs from
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const anchor = useRef<string | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const picked = useMemo(() => new Set(chosen), [chosen]);
  const entriesOf = (paths: readonly string[]) =>
    paths.map((p) => entries.find((e) => e.path === p)).filter((e): e is FileEntry => !!e);
  const setPicked = (next: readonly string[]) => {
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
  const focusRow = (i: number) => box.current?.querySelectorAll<HTMLElement>("[role=treeitem]")[i]?.focus();
  // A row Delete took (or the menu's Delete…) leaves the tree with nowhere to put the focus: once it is gone, the row
  // now in its place (else the last) takes it, so Ctrl Z in the tree brings it back at once (paperboat-ui#232).
  // Only while nothing else took the focus meanwhile (a question the app asked, a click elsewhere).
  const refocus = useRef<{ path: string; index: number } | null>(null);
  const deleting = (entry: FileEntry) => {
    refocus.current = { path: entry.path, index: rows.indexOf(entry) };
    actions.onDelete?.(entry);
  };
  useLayoutEffect(() => {
    const r = refocus.current;
    if (!r || rows.some((x) => x.path === r.path)) return; // not gone (yet: the app's trash is a round trip)
    refocus.current = null;
    const at = document.activeElement;
    if (at && at !== document.body && at.isConnected) return;
    if (rows.length) focusRow(Math.min(r.index, rows.length - 1));
  }, [entries]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reveal in Files: open the folders holding the path, choose it, then (once its row is drawn) scroll to it and focus it
  const revealed = useRef<{ path: string } | undefined>(undefined);
  const showing = useRef<string | null>(null);
  useEffect(() => {
    if (!reveal || revealed.current === reveal || !entries.some((e) => e.path === reveal.path)) return;
    revealed.current = reveal;
    setCollapsed((prev) => {
      const next = new Set(prev);
      for (const f of holdersOf(reveal.path))
        if (isShut(f, closed, holding, next)) {
          if (next.has(f)) next.delete(f);
          else next.add(f);
        }
      return next;
    });
    anchor.current = reveal.path;
    setPicked([reveal.path]);
    showing.current = reveal.path;
  });
  useEffect(() => {
    const p = showing.current;
    const i = p === null ? -1 : rows.findIndex((r) => r.path === p);
    if (i < 0) return;
    showing.current = null;
    const row = box.current?.querySelectorAll<HTMLElement>("[role=treeitem]")[i];
    row?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: "nearest" });
  });

  useImperativeHandle(
    ref,
    () => ({
      openNewMenu: (x, y) => setMenu({ x, y }),
    }),
    [],
  );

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

  const move = (source: string, target?: FileEntry) => {
    if (!actions.onMove) return;
    const from = entries.find((e) => e.path === source);
    if (from) actions.onMove(from, target);
  };

  // over a row: on its edges (with onReorder) the line before or after it, else the folder that holds it takes the
  // drop (the row itself when it is a folder)
  const spotOf = (e: DragEvent, row: FileEntry | undefined, source: string): DropSpot => {
    if (!row || !actions.onReorder) return "into";
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const spot = dropSpot(row, e.clientY - r.top, r.height, true);
    return spot !== "into" && !reorderOk(entries, parents, row, source) ? "into" : spot;
  };
  const over = (e: DragEvent, row: FileEntry | undefined) => {
    if (!dragged.current || !e.dataTransfer.types.includes(DND)) return;
    e.stopPropagation();
    const spot = spotOf(e, row, dragged.current);
    if (row && spot !== "into") {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDrop(null);
      if (line?.path !== row.path || line.side !== spot) setLine({ path: row.path, side: spot });
      return;
    }
    setLine(null);
    const t = dropTarget(entries, parents, row, dragged.current);
    if (!t.ok) {
      setDrop(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDrop(t.folder?.path ?? "");
  };
  const land = (e: DragEvent, row: FileEntry | undefined) => {
    e.preventDefault();
    e.stopPropagation();
    const source = dragged.current ?? e.dataTransfer.getData(DND);
    dragged.current = null;
    setDrop(null);
    setLine(null);
    setDragging(null);
    if (!source) return;
    const spot = spotOf(e, row, source);
    if (row && spot !== "into") {
      const from = entries.find((x) => x.path === source);
      if (from) actions.onReorder?.(from, row, spot);
      return;
    }
    const t = dropTarget(entries, parents, row, source);
    if (t.ok) move(source, t.folder);
  };

  const parentOf = (entry?: FileEntry) => (entry?.kind === "folder" ? entry : undefined);
  const menuAt = (entry: FileEntry | undefined, x: number, y: number) => setMenu({ entry, x, y });
  // a ghost's press: its menu, under the row (a ghost has nothing to open)
  const ghostMenu = (entry: FileEntry, el: HTMLElement) => {
    if (!menuFor) return;
    const r = el.getBoundingClientRect();
    menuAt(entry, r.left + 8 + entry.depth * 14, r.bottom);
  };

  const item = (label: string, run: () => void, danger = false) => (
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
    </button>
  );

  return (
    <div
      ref={box}
      className="files-tree"
      role="tree"
      aria-label={ariaLabel}
      aria-multiselectable={multi || undefined}
      onDragOver={(e) => over(e, undefined)}
      onDrop={(e) => land(e, undefined)}
      onDragLeave={(e) => {
        // out of the tree: no line stays drawn where the drop would no longer land
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setLine(null);
          setDrop(null);
        }
      }}
      onDragEnd={() => {
        dragged.current = null;
        setDrop(null);
        setLine(null);
        setDragging(null);
      }}
    >
      {rows.length === 0 && <p className="files-empty">{labels.empty ?? "No files here yet."}</p>}
      {rows.map((entry) => {
        const here = entry.path === active || picked.has(entry.path);
        const open = entry.kind === "folder" && !shut(entry.path);
        return (
          <button
            key={entry.path}
            type="button"
            role="treeitem"
            aria-expanded={entry.kind === "folder" ? open : undefined}
            aria-selected={here}
            className={`file-row${here ? " on" : ""}${entry.ghost ? " ghost" : ""}${dragging === entry.path ? " dragged" : ""}${drop && drop === entry.path ? " drop-target" : ""}${drop && entry.path !== drop && within(parents, parents.get(entry.path), drop) ? " drop-inside" : ""}`}
            style={{ paddingLeft: 8 + entry.depth * 14 }}
            title={entry.path}
            draggable={!entry.ghost && !!(actions.onMove || actions.onReorder)}
            onDragStart={(e) => {
              if (entry.ghost || !(actions.onMove || actions.onReorder)) return;
              dragged.current = entry.path;
              setDragging(entry.path);
              e.dataTransfer.setData(DND, entry.path);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => over(e, entry)}
            onDrop={(e) => land(e, entry)}
            onClick={(e) => {
              if (entry.ghost) {
                pick(entry.path, "one");
                ghostMenu(entry, e.currentTarget);
                return;
              }
              if (multi && (e.shiftKey || e.ctrlKey || e.metaKey)) {
                pick(entry.path, e.shiftKey ? "range" : "toggle");
                return;
              }
              pick(entry.path, "one");
              if (entry.kind === "folder") {
                toggle(entry.path);
                actions.onFolder?.(entry);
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
              } else if (multi && mod && !e.altKey && !e.shiftKey && e.key === " ") {
                e.preventDefault();
                pick(entry.path, "toggle");
              } else if (multi && mod && !e.altKey && !e.shiftKey && k === "a") {
                e.preventDefault();
                e.stopPropagation(); // the tree's rows, not the page's text
                setPicked(rows.map((r) => r.path));
              } else if (e.key === "Escape" && chosen.length) {
                e.preventDefault();
                e.stopPropagation(); // letting go of the rows is all it does
                anchor.current = undefined; // and of the run's start: a Ctrl press next starts afresh
                setPicked([]);
              } else if (mod && !e.altKey && k === "z") {
                // never Ctrl Y (the shortcut registry)
                const run = e.shiftKey ? actions.onRedo : actions.onUndo;
                if (!run) return;
                e.preventDefault();
                e.stopPropagation(); // the tree's undo, not a canvas's or the window's
                run();
              } else if ((e.key === "Delete" || e.key === "Backspace") && actions.onDelete && !entry.ghost) {
                e.preventDefault();
                deleting(entry);
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (entry.ghost) ghostMenu(entry, e.currentTarget);
                else if (entry.kind === "folder") toggle(entry.path);
                else actions.onOpen?.(entry, { keep: false });
              } else if (e.key === "F2" && actions.onRename && !entry.ghost) {
                e.preventDefault();
                actions.onRename(entry);
              } else if (e.key === "ArrowRight" && entry.kind === "folder" && shut(entry.path)) {
                e.preventDefault();
                toggle(entry.path);
              } else if (e.key === "ArrowLeft" && entry.kind === "folder" && !shut(entry.path)) {
                e.preventDefault();
                toggle(entry.path);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              if (entry.ghost) {
                ghostMenu(entry, e.currentTarget);
                return;
              }
              if (!picked.has(entry.path)) pick(entry.path, "one");
              menuAt(entry, e.clientX, e.clientY);
            }}
          >
            {line?.path === entry.path && (
              <span
                className={`file-drop-line ${line.side}`}
                style={{ left: 28 + entry.depth * 14 }}
                aria-hidden="true"
              />
            )}
            <span className="caret">
              {entry.kind === "folder" && <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />}
            </span>
            <span className="file-icon">{entry.glyph ?? <TypeIcon entry={entry} open={open} />}</span>
            <span className="nm">{entry.name}</span>
            {entry.warn ? (
              <span className="file-warn" title={entry.warn}>
                <Icon name="warning" size={12} />
                {entry.warn}
              </span>
            ) : (
              <span className="k">{entry.badge ?? ""}</span>
            )}
          </button>
        );
      })}

      {menu && menuFor && (
        // its presses stay in it: the tree closes the menu on a press anywhere in the document, which would take the item
        // away before its click (as the tree's own menu below does)
        <div className="file-menu own" style={placed(menu, 290, 460)} onPointerDown={(e) => e.stopPropagation()}>
          {menu.entry && (
            <div className="file-menu-head">
              {menu.entry.glyph ?? <TypeIcon entry={menu.entry} open={false} />}
              {menu.entry.name}
            </div>
          )}
          <Menu
            label={menu.entry ? `${menu.entry.name}: actions` : "New"}
            items={menuFor(
              menu.entry,
              menu.entry && !picked.has(menu.entry.path)
                ? [menu.entry]
                : entriesOf(chosen.length ? chosen : menu.entry ? [menu.entry.path] : []),
            )}
            onClose={close}
          />
        </div>
      )}
      {menu && !menuFor && (
        <>
          <div className="file-menu-scrim" onPointerDown={close} />
          <div
            className="file-menu"
            role="menu"
            aria-label="File actions"
            style={placed(menu, 230, 280)}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {actions.onNewFile && item(labels.newFile ?? "New file…", () => actions.onNewFile?.(parentOf(menu.entry)))}
            {actions.onNewFolder &&
              item(labels.newFolder ?? "New folder…", () => actions.onNewFolder?.(parentOf(menu.entry)))}
            {menu.entry &&
              actions.onOpen &&
              menu.entry.kind === "file" &&
              item(labels.open ?? "Open", () => actions.onOpen?.(menu.entry!, { keep: false }))}
            {menu.entry && actions.onRename && <hr />}
            {menu.entry && actions.onRename && item(labels.rename ?? "Rename…", () => actions.onRename?.(menu.entry!))}
            {menu.entry &&
              actions.onDuplicate &&
              menu.entry.kind === "file" &&
              item(labels.duplicate ?? "Duplicate…", () => actions.onDuplicate?.(menu.entry!))}
            {menu.entry && actions.onDelete && <hr />}
            {menu.entry && actions.onDelete && item(labels.delete ?? "Delete…", () => deleting(menu.entry!), true)}
            {menu.entry && actions.onCopyPath && <hr />}
            {menu.entry &&
              actions.onCopyPath &&
              item(labels.copyPath ?? "Copy path", () => actions.onCopyPath?.(menu.entry!))}
          </div>
        </>
      )}
    </div>
  );
});
