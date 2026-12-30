// The hub's window a page draws for itself where no Launcher draws the Hubs window (a shared hub in a browser): this
// hub only, so no list of hubs. Its head and keys, then what it holds. A hub on a server has People first.
import { useEffect, useRef, useState } from "react";
import { Tabs } from "../controls/controls.tsx";
import { Key } from "../controls/Key.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { DialogWork } from "../dialogs/windowSlots.tsx";
import { Panel } from "../layout/Panel.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { HubOverview } from "./HubOverview.tsx";
import { HubInvite } from "./Invitation.tsx";
import { HubPeopleTab } from "./People.tsx";
import { HubHead, HubStats, type HubHolds } from "./HubView.tsx";
import type { HubFileTypeCounts, HubRecentModification } from "./hubOverviewModel.ts";
import type { HubPeopleState } from "./useHubPeople.ts";

/** What a hub holds and what changed in it (a shared hub's `overview` route answers this). */
export type HubData = { holds: HubHolds; fileTypes: HubFileTypeCounts; recent: HubRecentModification[] };

/** Props for HubWindow. */
export type HubWindowProps = {
  name: string;
  /** Where the hub is, under its name. */
  where: string;
  /** Reads what it holds, once; without it the window has its name and keys only. */
  load?: () => Promise<HubData>;
  /** A hub on a server: its People (`useHubPeople`), with Invite… for the host. */
  people?: HubPeopleState;
  /** To the hub's own page, from an app's page in a browser. */
  onOpenPage?: () => void;
  onCloseHub?: () => void;
  onSignOut?: () => void;
  onClose: () => void;
};

export function HubWindow({ name, where, load, people, onOpenPage, onCloseHub, onSignOut, onClose }: HubWindowProps) {
  const [data, setData] = useState<HubData | Error>();
  const [tab, setTab] = useState<"overview" | "people">("people");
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
    <Dialog type="finder" title="Hub" className="pb-hub-window" onClose={onClose}>
      <DialogWork>
        <Panel
          name="Hub"
          showName={false}
          head={
            people && (
              <Tabs
                label="Hub"
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: "overview", label: "Overview" },
                  { value: "people", label: "People", count: people.data?.people.length },
                ]}
              />
            )
          }
        >
          {/* somebody taken out is no longer in it */}
          <HubHead name={name} status={people?.gone ? undefined : { state: "live", label: "active" }} facts={[where]}>
            {people && <HubInvite people={people} />}
            {onOpenPage && (
              <Key size="sm" onClick={onOpenPage}>
                Open hub page
              </Key>
            )}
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
          {people && tab === "people" && <HubPeopleTab hub={name} people={people} />}
          {load &&
            !(people && tab === "people") &&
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
        </Panel>
      </DialogWork>
    </Dialog>
  );
}
