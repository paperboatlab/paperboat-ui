// The offer of an example's app (paperboat#1254): one sentence and one key, in the Launcher and in an app alike. The key
// installs or updates the app, and then the example opens; where Paperboat comes first, it goes to Paperboat's update. A
// guest of a shared hub, who may not install, reads that the host has to.
import { Dialog } from "../dialogs/Dialog.tsx";
import { Key } from "../controls/Key.tsx";
import { appOfferWords, reopenLines, type NeedsApp, type Reopens } from "./appOfferModel.ts";

export function AppOffer({
  needs,
  leaves,
  guest,
  paperboatKey,
  inApp,
  reopen,
  onOk,
  onClose,
}: {
  needs: NeedsApp;
  /** What the update would leave waiting, a line each (`app list`'s `leaves`). */
  leaves?: string;
  /** A guest of a shared hub, who may not install. */
  guest?: boolean;
  /** The key where Paperboat comes first: "Update Paperboat"; none where this isn't the Paperboat to update. */
  paperboatKey?: string;
  /** Inside the app itself, which isn't updated while it runs: the key opens the Launcher. */
  inApp?: boolean;
  /** Inside an app that Paperboat can close and open again: the key does the whole of it, and says what closes. */
  reopen?: Reopens;
  /** The primary key: get the app and open the example, go to Paperboat's update where `needs.paperboat`, or `inApp`
   *  without `reopen` open the Launcher. */
  onOk: () => void;
  /** Cancel or Close, also Esc. */
  onClose: () => void;
}) {
  const { title, text, ok } = appOfferWords(needs, { guest, paperboatKey, inApp, reopen });
  const lines = ok && !needs.paperboat && reopen ? reopenLines(needs.label, reopen) : [];
  return (
    <Dialog
      type="question"
      title={title}
      onClose={onClose}
      actions={
        <>
          <Key shortcut="Esc" onClick={onClose}>
            {ok ? "Cancel" : "Close"}
          </Key>
          {ok && (
            <Key kind="primary" onClick={onOk}>
              {ok}
            </Key>
          )}
        </>
      }
    >
      <p>{text}</p>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {/* what the update would switch off is part of what is decided, where there is something to decide */}
      {ok && !needs.paperboat && leaves?.split("\n").map((line) => <p key={line}>{line}</p>)}
    </Dialog>
  );
}
