// The window while another window of the app has opened another folder or hub than its own and something here isn't
// saved (paperboat-ui#667): it keeps that and sends it nowhere, until its own is open again or the changes are let go.
// A window with nothing unsaved is loaded again instead: that is the app's part.
import { useEffect, useState } from "react";
import { Key } from "../controls/Key.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { holdWindow } from "../menus/holdKeys.ts";
import { copyText } from "../plainHttp.ts";
import { baseName } from "./workspaceModel.ts";

const listed = new Intl.ListFormat("en-GB");
const kindOf = (kind: string | null | undefined) => (kind === "hub" ? "hub" : "folder");

export function OtherPlace({
  app,
  own,
  open,
  files,
  help,
  onBack,
  onDiscard,
  text,
}: {
  /** The app's name, as its windows say it: "Julix". */
  app: string;
  /** This window's folder or hub. */
  own: { kind?: string | null; name: string };
  /** What the app's server has open now; no `kind`, or null: nothing. */
  open: { kind?: string | null; name?: string | null } | null;
  /** What has unsaved changes, as the sentence names it; one alone is named in the title, by its file's name. */
  files: readonly string[];
  /** Its help id (F1). */
  help?: string;
  /** Opens this window's own again; a rejection says why it couldn't. */
  onBack: () => Promise<unknown>;
  /** The window loaded for what is open now, without its changes. */
  onDiscard: () => void;
  /** The changed text, offered as Copy once going back has failed; null: there is no text of the changes. */
  text: () => string | null;
}) {
  // nothing of the window is run while it shows
  useEffect(() => holdWindow(() => document.querySelector(".dialog.other-place")), []);
  const [why, setWhy] = useState<string | null>(null);
  const [going, setGoing] = useState(false);
  const [copied, setCopied] = useState(false);
  const goBack = async () => {
    setGoing(true);
    setWhy(null);
    try {
      await onBack();
    } catch (e) {
      setWhy(e instanceof Error ? e.message : String(e));
    }
    setGoing(false);
  };
  const several = files.length > 1;
  const what = several ? ` to ${listed.format(files)}` : "";
  const there = open?.kind ? kindOf(open.kind) : undefined;
  const kept = why === null ? null : text();
  return (
    <Dialog
      type="question"
      help={help}
      className="other-place"
      title={`Your changes to ${several ? `${files.length} files` : baseName(files[0] ?? "")} aren't saved`}
      wait
      // on the words, not on a key: it opens as someone types, and Enter or Space must do nothing
      focus="p"
      onClose={() => {}}
      actions={
        <>
          {kept !== null && (
            <Key kind="quiet" onClick={() => void copyText(kept).then(setCopied)}>
              {copied ? "Copied" : "Copy"}
            </Key>
          )}
          <Key onClick={onDiscard}>Discard changes</Key>
          <Key kind="primary" disabled={going} onClick={() => void goBack()}>
            {there ? "Go back to" : "Open"} {own.name}
          </Key>
        </>
      }
    >
      <p tabIndex={-1}>
        {there
          ? `Another ${app} window opened the ${there} ${open?.name}, and all ${app} windows share one ${there}. To save your changes${what}, go back to ${own.name}.`
          : `Another ${app} window closed the ${kindOf(own.kind)} ${own.name}. To save your changes${what}, open it again.`}
      </p>
      {why !== null && <p role="alert">{why}</p>}
    </Dialog>
  );
}
