// The list of a Hubs window in its groups: This computer, Server, and the remote hubs.
import { Fragment, type ReactNode } from "react";
import { ItemList } from "../controls/ItemList.tsx";
import { Pill } from "../controls/Pill.tsx";
import { Icon } from "../icons/Icon.tsx";
import { hubGroups, type HubPlace } from "./hubModel.ts";
import { peopleCount } from "./peopleModel.ts";

export type HubListRow = {
  id: string;
  name: string;
  place: HubPlace;
  /** Under the name (a folder's path). A hub on a server says how many `people` it has when this is left out. */
  sub?: ReactNode;
  people?: number;
  /** The hub that is open: "active" at the row's end. */
  active?: boolean;
  /** In place of that, at the row's end. */
  end?: ReactNode;
};

export function HubList({
  rows,
  chosen,
  onChoose,
}: {
  rows: readonly HubListRow[];
  chosen?: string;
  onChoose: (id: string) => void;
}) {
  return (
    <div className="item-list">
      {hubGroups(rows).map(({ label, hubs }) => (
        <Fragment key={label}>
          <div className="item-group">{label}</div>
          <ItemList
            label={label}
            flush
            single
            chosen={chosen !== undefined && hubs.some((h) => h.id === chosen) ? [chosen] : []}
            onChoose={(_, id) => onChoose(id)}
            items={hubs.map((h) => ({
              id: h.id,
              mark: <Icon name="hub" />,
              name: h.name,
              sub: h.sub ?? (h.people === undefined ? undefined : peopleCount(h.people)),
              end: h.end ?? (h.active ? <Pill state="live" label="active" /> : undefined),
            }))}
          />
        </Fragment>
      ))}
    </div>
  );
}
