// The offer to install (paperboat#296, the P8 mockup): an example of a package you don't have, opened from Ctrl+K or a
// link. The kit's Dialog: what the package adds, as its install's dry run says (`paperboat package install <package>
// --dry-run --json`, read by the app), and Install and open (PackageOffer's parts). The app runs the install as every install runs (its toast,
// the Packages page), then opens the example read-only. Cancel is the safe choice, last.
import type { OfferedAddon } from "../commands/commands.ts";
import { PackageOffer } from "./PackageOffer.tsx";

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
    <PackageOffer
      title={`Open ${name}?`}
      className="example-offer"
      question={
        <>
          <b>{name}</b> is an example in the package{" "}
          <b>
            {pkg}
            {version ? ` ${version}` : ""}
          </b>
          , which you don't have. Install it, then open the example?
        </>
      }
      rows={adds?.map((a) => [a.what, a.name] as const)}
      rowsLabel={`What ${pkg} adds`}
      foot={index ? `From ${index}'s index` : undefined}
      ok="Install and open"
      onOk={install}
      onNo={onClose}
    />
  );
}
