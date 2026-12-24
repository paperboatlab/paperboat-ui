// What only the host of a shared hub may change (paperboat-ui#673): a line that says so over the panel, and the panel's
// keys greyed in their places. For a PackageWindow's panel, whose text the line stands in line with.
import type { ReactNode } from "react";

export function HostOnly({
  why,
  off,
  children,
}: {
  /** The line: "Only the host can install or remove toolkits, or restart the station." */
  why: string;
  /** This person isn't the host: the line shows, and nothing in `children` can be pressed. */
  off: boolean;
  children: ReactNode;
}) {
  // the fieldset is there for the host too, so that the panel stays the same one when `off` changes
  return (
    <>
      {off && <p className="pb-host-only-why">{why}</p>}
      <fieldset className="pb-host-only" disabled={off}>
        {children}
      </fieldset>
    </>
  );
}
