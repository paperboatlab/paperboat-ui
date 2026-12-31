// The window of a guest who is out of a shared hub, once for every app (paperboat-ui#1032): their sign-in ended, or the
// host took them out. The same words and the same key back in everywhere; somebody taken out needs a new invitation, so
// they get none. What differs is what an app keeps of what wasn't sent, and hands over here. The app's window stays
// behind it, to read and to copy from once this one is closed.
import type { ReactNode } from "react";
import { Key } from "../controls/Key.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { hubGoneWords } from "../hub/goneWords.js";
import { sharedHubBase } from "./hubView.ts";

export function AccessEnded({
  by,
  help,
  keys,
  onClose,
  children,
}: {
  /** Who took them out; without it, their sign-in ended. */
  by?: string;
  /** Its help id (F1). */
  help?: string;
  /** The app's keys for what wasn't sent (Download draft). */
  keys?: ReactNode;
  /** Close, and Esc. */
  onClose: () => void;
  /** What wasn't sent, listed to read and to copy: with it the window is a sheet. */
  children?: ReactNode;
}) {
  const sheet = !!children;
  const out = by !== undefined;
  // the hub's own address asks who comes in: an app's own share has it at the root
  const signIn = !out && (
    <Key kind="primary" onClick={() => window.open(sharedHubBase(location.pathname) ?? "/", "_blank", "noopener")}>
      Sign in, in a new tab
    </Key>
  );
  // the key that goes on only where there is no other
  const only = !signIn && !keys;
  const close = (
    <Key kind={only ? "primary" : sheet ? "quiet" : undefined} onClick={onClose}>
      Close
    </Key>
  );
  const first = (
    <>
      {close}
      {keys}
    </>
  );
  return (
    <Dialog
      type={sheet ? "sheet" : "question"}
      help={help}
      className="access-ended"
      title={out ? "Taken out of this hub" : "Access ended"}
      wait
      // on the words, not on a key: it opens as someone types, and Enter or Space must do nothing
      focus="p"
      onClose={onClose}
      quietKey={sheet && !only ? first : undefined}
      mainKey={sheet ? (only ? close : signIn) : undefined}
      actions={
        sheet ? undefined : (
          <>
            {first}
            {signIn}
          </>
        )
      }
    >
      {(out ? hubGoneWords(by) : ["Your sign-in to this hub has ended."]).map((words, i) => (
        <p key={words} tabIndex={i ? undefined : -1}>
          {words}
        </p>
      ))}
      {children}
    </Dialog>
  );
}
