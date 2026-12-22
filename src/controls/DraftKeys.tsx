// The keys that take typed text out of a live file while it isn't all in the file (Julix's Drafts keys, client/guest.tsx,
// moved here for every app with a live text): Download copy while unsaved, and one for each recovery copy the window kept.
import { download } from "./download.ts";
import { Key } from "./Key.tsx";

/** Download copy and Download recovery, when there is something to take. */
export function DraftKeys({
  session,
  recovery,
  name,
  size,
}: {
  /** The live text (collab's session): its path, the text as this window has it, and whether that is saved. */
  session: { path: string; text: string; status(): { joined: boolean; head: string } };
  /** Texts the window kept when the file changed under them. */
  recovery: Iterable<string>;
  /** The downloaded file's name; the path's last part when none. */
  name?: string;
  size?: "sm";
}) {
  const status = session.status();
  const take = (text: string) => download(name ?? session.path.split("/").pop() ?? "draft", new Blob([text]));
  // Local edits can change the document without changing its status.
  return (
    <>
      {status.joined && status.head !== "saved" && (
        <Key size={size} onClick={() => take(session.text)}>
          Download copy
        </Key>
      )}
      {[...recovery].map((snapshot, index) => (
        <Key size={size} key={snapshot} onClick={() => take(snapshot)}>
          Download recovery {index + 1}
        </Key>
      ))}
    </>
  );
}
