// The hub's window a page draws for itself where no Launcher draws the Hubs window (a shared hub in a browser): this
// hub only, so no list of hubs. Its head and keys, then what it holds.
import { useEffect, useRef, useState } from "react";
import { Key } from "../controls/Key.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { HubOverview } from "./HubOverview.tsx";
import { HubHead, HubStats, type HubHolds } from "./HubView.tsx";
import type { HubFileTypeCounts, HubRecentModification } from "./hubOverviewModel.ts";

/** What a hub holds and what changed in it (a shared hub's `overview` route answers this). */
export type HubData = { holds: HubHolds; fileTypes: HubFileTypeCounts; recent: HubRecentModification[] };

/** Props for HubWindow. */
export type HubWindowProps = {
  name: string;
  /** Where the hub is, under its name. */
  where: string;
  /** Reads what it holds, once; without it the window has its name and keys only. */
  load?: () => Promise<HubData>;
  onCloseHub?: () => void;
  onSignOut?: () => void;
  onClose: () => void;
};

export function HubWindow({ name, where, load, onCloseHub, onSignOut, onClose }: HubWindowProps) {
  const [data, setData] = useState<HubData | Error>();
  const read = useRef(load);
  useEffect(() => {
    let on = true;
    read.current?.().then(
      (d) => on && setData(d),
      (e) => on && setData(e instanceof Error ? e : new Error(String(e))),
    );
    return () => {
      on = false;
    };
  }, []);
  return (
    <Dialog title="Hub" wide className="pb-hub-window" onClose={onClose}>
      <HubHead name={name} status={{ state: "live", label: "active" }} facts={[where]}>
        {onCloseHub && (
          <Key size="sm" onClick={onCloseHub}>
            Close hub
          </Key>
        )}
        {onSignOut && (
          <Key size="sm" onClick={onSignOut}>
            Sign out
          </Key>
        )}
      </HubHead>
      {load &&
        (data === undefined ? (
          <div className="empty-state">
            <Spinner /> reading hub overview
          </div>
        ) : data instanceof Error ? (
          <HubOverview state="unavailable" error={data.message} />
        ) : (
          <>
            <HubStats holds={data.holds} />
            <HubOverview counts={data.fileTypes} recent={data.recent} />
          </>
        ))}
    </Dialog>
  );
}
