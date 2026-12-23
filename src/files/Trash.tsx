// The trash list (paperboat-ui#205, the hub's Undo history note), the same in every app: what went to the trash, from
// any app, newest first, with where it was, when and who. Restore puts it back (the server puts it beside a newcomer
// that took its name); Delete forever and Empty trash ask first, since they can't be taken back. From Malachite's
// TrashList. The app reads the list from its server and passes it in, with the three actions. TrashDialog is the list
// as Files › ⋯ › Trash (n)… opens it (paperboat-ui#220), with trashMenuItem for the item that opens it.
import { useLayoutEffect, useRef, useState } from "react";
import { AskDialog, type Ask } from "../dialogs/AskDialog.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key, RemoveKey } from "../controls/Key.tsx";
import type { MenuEntry } from "../menus/Menu.tsx";
import { ago } from "../feedback/toastModel.ts";
import { fileIconFor } from "../icons/fileTypes.ts";

/** An entry of the trash, as each app's server lists it (`trashed.json`). */
export type TrashItem = { id: string; path: string; kind: "file" | "folder"; time: string; actor?: string };

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const folderOf = (p: string) => (p.includes("/") ? `${p.slice(0, p.lastIndexOf("/"))}/` : "the root");

export function Trash({
  list,
  where,
  keep,
  readOnly,
  now,
  onBack,
  onRestore,
  onDelete,
  onEmpty,
}: {
  /** Newest first; null while it loads. */
  list: readonly TrashItem[] | null;
  /** The folder or hub it belongs to, under the title ("~/fitting"). */
  where?: string;
  /** How long it keeps things ("kept 30 days"). */
  keep?: string;
  /** An example: nothing can be restored or deleted. */
  readOnly?: boolean;
  /** The time "2 h ago" counts from (tests); now by default. */
  now?: number;
  /** Where the trash is a view of the Files panel (not a dialog): the way back to the files, a key in its head, and Esc
   *  from inside it. Without it, no key (the dialog has its own ×). */
  onBack?: () => void;
  onRestore: (item: TrashItem) => void;
  onDelete: (item: TrashItem) => void;
  onEmpty: () => void;
}) {
  const [ask, setAsk] = useState<Ask | null>(null);
  // Restore, Delete forever and Empty trash take away the key that had the focus, and Esc is heard only from inside
  // (paperboat#788): the focus goes to the row that came to its place, else to the Files key.
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<{ el: Element; row: number } | null>(null);
  useLayoutEffect(() => {
    const was = held.current;
    if (!was || was.el.isConnected || document.activeElement !== document.body) return;
    const rows = box.current?.querySelectorAll(".trash-row") ?? [];
    const next = rows[Math.max(0, Math.min(was.row, rows.length - 1))]?.querySelector("button");
    (next ?? box.current?.querySelector<HTMLElement>(".trash-head button"))?.focus();
  });
  if (!list) return null;
  const t = now ?? Date.now();
  const sub = [where, keep].filter(Boolean).join(" · ");
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Esc from inside the trash leaves it; the keys are the buttons
    <div
      ref={box}
      className="trash"
      onFocus={(e) => {
        // a question over the list gives the focus back by itself
        const over = e.target.closest(".dialog-scrim");
        if (over && e.currentTarget.contains(over)) return;
        const rows = [...e.currentTarget.querySelectorAll(".trash-row")];
        held.current = { el: e.target, row: rows.indexOf(e.target.closest(".trash-row")!) };
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) held.current = null;
      }}
      onKeyDown={(e) => {
        if (onBack && e.key === "Escape" && !e.defaultPrevented && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onBack();
        }
      }}
    >
      {(where || keep || onBack) && (
        <div className="trash-head">
          {onBack && (
            <Key size="sm" icon="folder" shortcut="Esc" title="Back to the files" onClick={onBack}>
              Files
            </Key>
          )}
          {!onBack && <b>Trash</b>}
          <small>{sub}</small>
        </div>
      )}
      {list.length === 0 && <p className="files-empty">The trash is empty.</p>}
      <div className="trash-list" role="list" aria-label="Trash">
        {list.map((item) => {
          const { icon, tone } = fileIconFor(item.path, item.kind);
          return (
            <div key={item.id} className="trash-row" role="listitem" title={item.path}>
              <span className="file-icon" style={{ color: `var(--file-${tone})` }}>
                <Icon name={icon} />
              </span>
              <span className="tn">
                <b>{nameOf(item.path)}</b>
                <small>
                  {[folderOf(item.path), ago(Date.parse(item.time), t), item.actor].filter(Boolean).join(" · ")}
                </small>
              </span>
              {!readOnly && (
                <span className="tk">
                  <Key size="sm" onClick={() => onRestore(item)}>
                    Restore
                  </Key>
                  <RemoveKey
                    label="Delete forever"
                    onClick={() =>
                      setAsk({
                        title: `Delete ${nameOf(item.path)} forever?`,
                        note: `${item.path} leaves for good; it can't be restored.`,
                        ok: "Delete forever",
                        danger: true,
                        run: () => onDelete(item),
                      })
                    }
                  />
                </span>
              )}
            </div>
          );
        })}
      </div>
      {list.length > 0 && !readOnly && (
        <div className="trash-foot">
          <span>{list.length} in the trash</span>
          <Key
            size="sm"
            kind="danger"
            onClick={() =>
              setAsk({
                title: "Empty the trash?",
                note: `${list.length} ${list.length === 1 ? "item leaves" : "items leave"} for good; ${list.length === 1 ? "it" : "they"} can't be restored.`,
                ok: "Empty trash",
                danger: true,
                run: onEmpty,
              })
            }
          >
            Empty trash…
          </Key>
        </div>
      )}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}

const DAY = 86400_000;

/** How long the trash keeps things, in words: "kept 30 days", "kept a year"; nothing (an empty string) for a trash that
 *  keeps everything, which needs no words. The same in every app's Trash, from the `keep` its server lists. */
export const keptWords = (ms: number | null) =>
  ms === null ? "" : ms >= 365 * DAY ? "kept a year" : `kept ${Math.round(ms / DAY)} days`;

/** Files › ⋯ › Trash (n)…: the item that opens the Trash dialog, after the file steps (`fileStepMenu`). */
export const trashMenuItem = (n: number, open: () => void): MenuEntry => ({
  id: "files.trash",
  label: `Trash (${n})…`,
  icon: "trash",
  run: open,
});

/** The Trash, as Files › ⋯ › Trash (n)… opens it: the list in a dialog of its width, the folder or hub and how long it
 *  keeps beside the title (the list's own head isn't shown). */
export function TrashDialog({
  where,
  keep,
  onClose,
  ...trash
}: Omit<Parameters<typeof Trash>[0], "where" | "keep"> & {
  /** The folder or hub, as it is shown ("~/fitting"). */
  where?: string;
  /** How long it keeps things, in ms; null: for good (nothing is said); undefined while it isn't known. */
  keep?: number | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      title="Trash"
      className="trash-dialog"
      onClose={onClose}
      aside={[where, keep === undefined ? "" : keptWords(keep)].filter(Boolean).join(" · ")}
    >
      <Trash {...trash} />
    </Dialog>
  );
}
