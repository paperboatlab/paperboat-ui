// The trash list (paperboat-ui#205, the hub's Undo history note), the same in every app: what went to the trash, from
// any app, newest first, with where it was, when and who. Restore puts it back (the server puts it beside a newcomer
// that took its name); Delete forever and Empty trash ask first, since they can't be taken back. From Malachite's
// TrashList. The app reads the list from its server and passes it in, with the three actions.
import { useState } from "react";
import { AskDialog, type Ask } from "../AskDialog.tsx";
import { Icon } from "../Icon.tsx";
import { Key, RemoveKey } from "../Key.tsx";
import { ago } from "../toast.ts";
import { fileIconFor } from "./types.ts";

/** An entry of the trash, as each app's server lists it (`trashed.json`). */
export type TrashItem = { id: string; path: string; kind: "file" | "folder"; time: string; actor?: string };

const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const folderOf = (p: string) => (p.includes("/") ? `${p.slice(0, p.lastIndexOf("/"))}/` : "the root");

export function Trash({ list, where, keep, readOnly, now, onRestore, onDelete, onEmpty }: {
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
  onRestore: (item: TrashItem) => void;
  onDelete: (item: TrashItem) => void;
  onEmpty: () => void;
}) {
  const [ask, setAsk] = useState<Ask | null>(null);
  if (!list) return null;
  const t = now ?? Date.now();
  const sub = [where, keep].filter(Boolean).join(" · ");
  return (
    <div className="trash">
      {(where || keep) && <div className="trash-head"><b>Trash</b><small>{sub}</small></div>}
      {list.length === 0 && <p className="files-empty">The trash is empty. A file or folder moved to the trash waits here until you delete it for good.</p>}
      <div className="trash-list" role="list" aria-label="Trash">
        {list.map((item) => {
          const { icon, tone } = fileIconFor(item.path, item.kind);
          return (
            <div key={item.id} className="trash-row" role="listitem" title={item.path}>
              <span className="file-icon" style={{ color: `var(--file-${tone})` }}><Icon name={icon} /></span>
              <span className="tn"><b>{nameOf(item.path)}</b><small>{[folderOf(item.path), ago(Date.parse(item.time), t), item.actor].filter(Boolean).join(" · ")}</small></span>
              {!readOnly && (
                <span className="tk">
                  <Key size="sm" onClick={() => onRestore(item)}>Restore</Key>
                  <RemoveKey label="Delete forever" onClick={() => setAsk({
                    title: `Delete ${nameOf(item.path)} forever?`, note: `${item.path} leaves for good; it can't be restored.`, ok: "Delete forever", danger: true,
                    run: () => onDelete(item),
                  })} />
                </span>
              )}
            </div>
          );
        })}
      </div>
      {list.length > 0 && !readOnly && (
        <div className="trash-foot"><span>{list.length} in the trash</span>
          <Key size="sm" kind="danger" onClick={() => setAsk({
            title: "Empty the trash?", note: `${list.length} ${list.length === 1 ? "item leaves" : "items leave"} for good; ${list.length === 1 ? "it" : "they"} can't be restored.`,
            ok: "Empty trash", danger: true, run: onEmpty,
          })}>Empty trash…</Key>
        </div>
      )}
      {ask && <AskDialog ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}
