// The offer to install (paperboat#296, the P8 mockup): an example of a package you don't have, opened from Ctrl+K or a
// link. The kit's Dialog: what the package adds, as its install's dry run says (`paperboat package install <package>
// --dry-run --json`, read by the app), and Install and open. The app runs the install as every install runs (its toast,
// the Packages page), then opens the example read-only. Cancel is the safe choice, last.
import { Dialog } from "./Dialog.tsx";
import { Key } from "./Key.tsx";
import { Spinner } from "./Spinner.tsx";
import type { OfferedAddon } from "./commands.ts";

export function ExampleOffer({
  name,
  pkg,
  version,
  index,
  adds,
  onInstall,
  onClose,
}: {
  /** The example's name. */
  name: string;
  pkg: string;
  version?: string;
  /** The index it comes from ("paperboatlab"). */
  index?: string;
  /** What the package adds; undefined while the dry run is read. */
  adds?: OfferedAddon[];
  onInstall: () => void;
  onClose: () => void;
}) {
  const install = () => {
    onClose();
    onInstall();
  };
  return (
    <Dialog
      title={`Open ${name}?`}
      className="example-offer"
      onClose={onClose}
      foot={index ? `From ${index}'s index` : undefined}
      actions={
        <>
          <Key kind="primary" onClick={install}>
            Install and open
          </Key>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
        </>
      }
    >
      <p>
        <b>{name}</b> is an example in the package{" "}
        <b>
          {pkg}
          {version ? ` ${version}` : ""}
        </b>
        , which you don't have. Install it, then open the example?
      </p>
      {adds === undefined ? (
        <p className="example-offer-wait">
          <Spinner /> Reading what it adds…
        </p>
      ) : (
        adds.length > 0 && (
          <ul className="example-offer-adds" aria-label={`What ${pkg} adds`}>
            {adds.map((a) => (
              <li key={`${a.what}/${a.name}`}>
                <span>{a.what}</span>
                <b>{a.name}</b>
              </li>
            ))}
          </ul>
        )
      )}
    </Dialog>
  );
}
