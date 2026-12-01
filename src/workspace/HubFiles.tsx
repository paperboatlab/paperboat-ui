// The hub's files and its other apps, drawn (paperboat-ui#129): focusFiles for an app with its own Files panel, the
// HubFiles flyout for one without (Simplicial), and AppSwitcher (Switch app…, Alt A). switch.ts has the rules (the file is HubFiles.tsx: switch.ts and Switch.tsx would be one file on a case-blind disk).
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useDismiss } from "../dismiss.tsx";
import { FileTree, type FileEntry } from "../files/FileTree.tsx";
import { Icon } from "../Icon.tsx";
import { Key } from "../Key.tsx";
import { MARK_DATA } from "../marks.ts";
import { Search, type SearchItem } from "../Search.tsx";
import { markAt } from "./morph.ts";
import type { SwitchItem } from "./switch.ts";

/**
 * Focus the page's file tree (its open row, else its first): the well's Files key in an app with a Files panel, once
 * the app has shown it. A panel that was hidden shows a render or two later, its rows drawn again: for a few frames
 * the focus goes back to the tree while it is still where the key left it (and not somewhere the user has put it).
 */
export function focusFiles(root: ParentNode = document, frames = 12, from = document.activeElement) {
  const at = document.activeElement;
  if (at === from || at === document.body || !at?.isConnected) {
    const tree = [...root.querySelectorAll<HTMLElement>(".files-tree")].find((t) => t.offsetWidth > 0 && t.offsetHeight > 0);
    const row = tree && (tree.querySelector<HTMLElement>(".file-row.on") ?? tree.querySelector<HTMLElement>(".file-row"));
    row?.focus();
    if (row && document.activeElement === row) from = row;  // a row of a panel still hidden takes no focus: try again
  }
  if (frames > 0) requestAnimationFrame(() => focusFiles(root, frames - 1, from));
}

/** ↑ ↓ between a tree's rows (the tree itself leaves them to Tab). */
function rowArrows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(".file-row")];
  const i = rows.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
}

/**
 * The workspace's files as a card over the bay, for an app without a Files panel (the well's Files key, Show files).
 * Render it inside the bay. While it is open it sets `--hub-fly-w` on the bay, so the canvas tools step past it, and
 * tells a Notch there to measure again (`pb:avoid`): put `.hub-fly` in the Notch's `avoid`. Picking a file closes it.
 */
export function HubFiles({ open, onClose, load, name, active, onOpen, trigger = ".ws-files" }: {
  open: boolean;
  onClose: () => void;
  /** The workspace's files and folders, in tree order (a server's listing as FileEntry rows). */
  load: () => Promise<FileEntry[]>;
  /** The workspace's name, in the card's head. */
  name: string;
  /** The file open now. */
  active?: string;
  /** A file picked: open it here or in its app (`openAnywhere`). */
  onOpen: (path: string) => void;
  /** The key that opens it (the well's Files key): a press there toggles, and the focus goes back to it. */
  trigger?: string;
}) {
  const card = useRef<HTMLElement>(null);
  const key = useRef<HTMLElement | null>(null);
  key.current = typeof document === "undefined" ? null : document.querySelector<HTMLElement>(trigger);
  // the last listing shows at once on the next open, while the server lists again
  const [rows, setRows] = useState<FileEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Closed by Esc, its own key or a pick: the focus goes back to the Files key (a press elsewhere keeps it there). */
  const close = (back: boolean) => {
    onClose();
    if (back) key.current?.focus();
  };
  useDismiss(card, (why) => close(why === "escape"), { enabled: open, triggerRef: key });

  useEffect(() => {
    if (!open) return;
    let live = true;
    setError(null);
    load().then((r) => live && setRows(r), (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    return () => { live = false; };
  }, [open]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && rows) focusFiles(card.current ?? undefined); }, [open, rows]);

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
    <aside ref={card} className="hub-fly panel" aria-label={`Files: ${name}`} onKeyDown={rowArrows}>
      <div className="hub-fly-head">
        <Icon name="folder" size={14} />
        <b>{name}</b>
        <Key size="sm" kind="quiet" round icon="hide-left" label="Close (Esc)" onClick={() => close(true)} />
      </div>
      {error ? <p className="files-empty">Couldn't list the files: {error}</p>
        : !rows ? <p className="files-empty">Listing the files…</p>
        : <FileTree entries={rows} active={active} closed ariaLabel={`Files: ${name}`} actions={{ onOpen: (e) => { if (e.kind === "file") { close(true); onOpen(e.path); } } }} />}
      <p className="hub-fly-foot">↑ ↓ · Enter opens it in its app · Esc</p>
    </aside>
  );
}

const Mark = ({ app, url }: { app?: string; url?: string }) => {
  const src = app ? MARK_DATA[app] ?? (url ? markAt(url, app) : null) : null;
  return src ? <img className="switch-mark" src={src} alt="" draggable={false} /> : <Icon name="file" />;
};

/**
 * Switch app… (Alt A, and Ctrl K): this workspace's running apps and its recent files (`switchItems`), each with its
 * app's mark, in the command search's look. Choosing one runs `onApp` (a running app: morph to its `url`) or
 * `onFile` (a file: `openAnywhere`).
 */
export function AppSwitcher({ items, labels, onApp, onFile, onClose }: {
  items: readonly SwitchItem[];
  /** An app's label by its manifest name ("Julix"); the name itself when unknown. */
  labels: Readonly<Record<string, string>>;
  onApp: (item: Extract<SwitchItem, { kind: "app" }>) => void;
  onFile: (path: string) => void;
  onClose: () => void;
}) {
  const label = (app?: string) => (app ? labels[app] ?? app : "");
  const rows: SearchItem[] = items.map((it) => it.kind === "app"
    ? { id: `app:${it.app}`, group: "Running", glyph: <Mark app={it.app} url={it.url} />, label: label(it.app), detail: it.file, run: () => onApp(it) }
    : { id: `file:${it.path}`, group: "Recent", glyph: <Mark app={it.app} />, label: it.path.split("/").pop()!, detail: [it.path.includes("/") ? it.path : "", label(it.app)].filter(Boolean).join(" · "), run: () => onFile(it.path) });
  return <Search items={rows} placeholder="Switch to an app or a recent file" onClose={onClose} />;
}
