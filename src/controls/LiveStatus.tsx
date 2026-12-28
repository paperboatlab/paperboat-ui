// How a live text stands on a shared hub's page, with Retry save while it isn't saved (Articula's and Julix's line beside
// the DraftKeys).
import { Key } from "./Key.tsx";

/**
 * How a live text stands, in a few words, with Retry save while it isn't saved. Once the page can't go on (`off`) it
 * draws nothing: the app says in its place what to do. What an app says first (access ended, the file gone) is its own.
 */
export function LiveStatus({
  status,
  answered,
  onSave,
}: {
  /** The live text's status (collab's session): `why` is said in place of `head` when there is one. */
  status: { joined: boolean; head: string; why?: string; away?: boolean; off?: boolean };
  /** What the hub answered to the last save asked for here. */
  answered?: string;
  onSave: () => void;
}) {
  const { joined, head, why, away, off } = status;
  if (off) return null;
  const said = away ? "Disconnected" : (answered ?? why ?? head);
  return (
    <>
      {/* a sentence has its own class: a narrow head gives it a line of its own */}
      <span className={said.endsWith(".") ? "lbl sentence" : "lbl"} role="status">
        {said}
      </span>
      {joined && head === "not saved" && (
        <Key size="sm" disabled={away} onClick={onSave}>
          Retry save
        </Key>
      )}
    </>
  );
}
