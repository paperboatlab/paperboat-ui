// A hub's view: its name over its facts with the keys at the end, then what it holds. The Launcher's Hubs window is
// drawn from these, and a shared hub's page in a browser; the cards under them are HubOverview's.
import type { ComponentProps, ReactNode } from "react";
import { Pill, Tag } from "../controls/Pill.tsx";
import { Icon } from "../icons/Icon.tsx";
import { formatBytes } from "../values/format.ts";

/** Props for HubHead. */
export type HubHeadProps = {
  name: string;
  /** How the hub stands, beside its name. */
  status?: ComponentProps<typeof Pill>;
  /** The facts under the name, one tag each. */
  facts?: readonly string[];
  /** The keys at the end: in a narrow view they go under the name before it is cut. */
  children?: ReactNode;
};

export function HubHead({ name, status, facts = [], children }: HubHeadProps) {
  return (
    <div className="detail-head pb-hub-head">
      <span className="item-mark big">
        <Icon name="hub" size={24} />
      </span>
      <div className="detail-head-text">
        <div className="detail-name-row">
          <div className="detail-name" title={name}>
            {name}
          </div>
          {status && <Pill {...status} />}
        </div>
        <div className="detail-tags">
          {facts.map((fact) => (
            <Tag key={fact}>{fact}</Tag>
          ))}
        </div>
      </div>
      <span className="detail-end">{children}</span>
    </div>
  );
}

/** What a hub holds: its .md files, runs, models and files, and their bytes. */
export type HubHolds = { notes: number; runs: number; models: number; files: number; bytes: number };

/** A hub's counts: five across, two rows where the view is narrow. */
export function HubStats({ holds }: { holds: HubHolds }) {
  const counts: [string, ReactNode][] = [
    [holds.notes === 1 ? "note" : "notes", holds.notes],
    [holds.runs === 1 ? "run" : "runs", holds.runs],
    [holds.models === 1 ? "model" : "models", holds.models],
    [holds.files === 1 ? "file" : "files", holds.files],
    ["on disk", formatBytes(holds.bytes)],
  ];
  return (
    <div className="pb-hub-stats">
      <div className="detail-card hub-stats">
        {counts.map(([label, n]) => (
          <div key={label}>
            <b>{n}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
