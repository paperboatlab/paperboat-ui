// The Edited chip of a results file (paperboat docs/pbr/container.md 2.8): shown while a data edit of it is in force,
// in a plot's head and beside the file in a list. A press lists its marks, newest first, and puts back the one the
// service allows (Undo), where the app says who it is.
import { useEffect, useRef, useState } from "react";
import { Key } from "../controls/Key.tsx";
import { Popover } from "../dialogs/Popover.tsx";
import type { EditMark } from "../pbr/answers.ts";
import type { RemoteResults } from "../results/resultsRemote.ts";
import { shortWhen } from "../values/when.ts";

export type EditedChipProps = {
  /** The file, as the service gives it (`openResults`). */
  results: RemoteResults;
  /** The app an undo is made by. Without it, no Undo. */
  app?: string;
  appVersion?: string;
  /** The file is not what it was: an undo, or what was read again as the list opened. */
  onChange?: () => void;
  /** What an undo did, or why it failed: for the app's toast. */
  onNotice?: (text: string, failed?: boolean) => void;
  className?: string;
};

const appName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
/** A mark's time: today's by the clock, else its date, with the year when it is not this one. */
const when = (at: string) =>
  shortWhen(at, {
    time: true,
    date: new Date(at).getFullYear() === new Date().getFullYear() ? "day-month" : "year",
  });

/** Nothing for a file with no data edit in force: a new title or description is in the list, but gives no chip. */
export function EditedChip({ results, app, appVersion, onChange, onNotice, className }: EditedChipProps) {
  const key = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [marks, setMarks] = useState<readonly EditMark[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = useRef(onChange);
  changed.current = onChange;

  /** The file read again and its marks: another app may have edited it since. */
  const read = async () => {
    const before = results.etag;
    await results.refresh();
    setMarks(await results.edits());
    if (results.etag !== before) changed.current?.();
  };
  useEffect(() => {
    if (!open) return;
    setFailed(null);
    setMarks([]);
    read().catch((e: Error) => setFailed(e.message));
  }, [open, results]); // eslint-disable-line react-hooks/exhaustive-deps -- as it opens

  if (!results.edited) return null;
  const section = results.manifest.results;
  const guaranteed = typeof section === "object" && (section as { guaranteed?: unknown }).guaranteed === true;

  const undo = async (mark: EditMark) => {
    setBusy(true);
    setFailed(null);
    try {
      await results.undo(mark.n, { app: app!, ...(appVersion ? { app_version: appVersion } : {}) });
      onNotice?.(`Undid “${mark.summary}”`);
    } catch (e) {
      setFailed((e as Error).message);
      onNotice?.(`Undo: ${(e as Error).message}`, true);
    }
    try {
      setMarks(await results.edits());
    } catch (e) {
      setFailed((e as Error).message);
    }
    setBusy(false);
    changed.current?.();
  };

  return (
    <>
      <button
        ref={key}
        type="button"
        className={`pb-edited${className ? ` ${className}` : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Its data was edited: see what changed"
        onClick={() => setOpen((o) => !o)}
      >
        Edited
      </button>
      {open && (
        <Popover anchor={key} label="Edits" role="dialog" className="pb-edits" onClose={() => setOpen(false)}>
          <b>{marks.length ? `${marks.length} ${marks.length === 1 ? "edit" : "edits"}` : "Edits"}</b>
          {guaranteed && <small>Computed by a guaranteed run, edited since.</small>}
          {failed && <small className="field-error">{failed}</small>}
          <ul>
            {marks.map((m) => (
              <li key={m.n}>
                <span>
                  {m.summary}
                  <small>
                    {typeof m.account === "string" ? `${m.account} · ` : ""}
                    {m.by} · {appName(m.app)} · {when(m.at)}
                  </small>
                  {m.note && <small>“{m.note}”</small>}
                </span>
                {app && m.undoable && (
                  <Key size="sm" disabled={busy} onClick={() => void undo(m)}>
                    Undo
                  </Key>
                )}
              </li>
            ))}
          </ul>
        </Popover>
      )}
    </>
  );
}
