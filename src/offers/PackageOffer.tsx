// The offer of a package (paperboat-ui#278): the kit's Dialog with the question, the list of what the package removes
// and adds, where it comes from (the foot), the primary key and the safe choice last, on Esc. ExampleOffer (an example
// of a package you don't have) is built on it, and Articula's offer of the Modelica Standard Library uses it.
// The list has two looks, each one the owner approved: plain, the name bold (ExampleOffer, the P8 mockup), and
// `boxed`, a sunken box with each name at the right in mono (Articula's MSL offer, mockup articula-msl-offer-p8-b4e1).
// Whether they become one is a design question still open (noted on paperboat-ui#278).
import type { ReactNode } from "react";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Key } from "../controls/Key.tsx";
import { Spinner } from "../icons/Spinner.tsx";

/** One thing the offer changes: what it is ("Julia package", "Yours, removed") and which ("JulixOptim"). */
export type OfferRow = readonly [what: string, which: string];

/** The list of what a package removes and adds; `boxed` is the sunken look, each name in mono at the right. */
export function OfferAdds({
  rows,
  label,
  boxed = false,
}: {
  rows: readonly OfferRow[];
  label: string;
  boxed?: boolean;
}) {
  if (!rows.length) return null;
  return (
    <ul className={`offer-adds${boxed ? " boxed" : ""}`} aria-label={label}>
      {rows.map(([what, which]) => (
        <li key={`${what}/${which}`}>
          <span>{what}</span>
          {boxed ? <code>{which}</code> : <b>{which}</b>}
        </li>
      ))}
    </ul>
  );
}

export function PackageOffer({
  title,
  question,
  lines,
  rows,
  rowsLabel,
  boxed = false,
  foot,
  ok,
  no = "Cancel",
  help,
  className,
  onOk,
  onNo,
  busy = false,
}: {
  title: string;
  /** The question, a paragraph's content. */
  question: ReactNode;
  /** More that is said before the keys, a paragraph each. */
  lines?: readonly string[];
  /** What the package removes and adds; undefined while it is read (a spinner says so). */
  rows?: readonly OfferRow[];
  /** The list's name for a screen reader ("What optimization adds"). */
  rowsLabel: string;
  /** The list's sunken look (and the dialog a little wider for it). */
  boxed?: boolean;
  /** Where the package comes from ("From paperboatlab's index"). */
  foot?: string;
  /** The primary key: "Install and open", "Replace". */
  ok: string;
  /** The safe choice, also Esc and closing the dialog: "Cancel", "Not now". */
  no?: string;
  /** Its help id (F1). */
  help?: string;
  className?: string;
  onOk: () => void;
  onNo: () => void;
  /** Keep both choices disabled while the accepted operation is running. */
  busy?: boolean;
}) {
  return (
    <Dialog
      type="question"
      title={title}
      className={["package-offer", boxed && "boxed", className].filter(Boolean).join(" ")}
      help={help}
      onClose={onNo}
      foot={foot}
      actions={
        <>
          <Key shortcut="Esc" disabled={busy} onClick={onNo}>
            {no}
          </Key>
          <Key kind="primary" busy={busy} disabled={busy} onClick={onOk}>
            {ok}
          </Key>
        </>
      }
    >
      <p>{question}</p>
      {lines?.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {rows === undefined ? (
        <p className="offer-wait">
          <Spinner /> Reading what it adds…
        </p>
      ) : (
        <OfferAdds rows={rows} label={rowsLabel} boxed={boxed} />
      )}
    </Dialog>
  );
}
