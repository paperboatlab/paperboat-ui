// What a file needs and you haven't (paperboat#259, P7): the line at the top of the bay, where ExampleBanner sits, one
// row per need from `paperboat package check`, each with the one install known to fit. It stays until every need is
// met or it is hidden (until the file opens again: the app's to remember). The installs are the app's: it runs
// `paperboat package install` and sets each row's work (installing, done, refused with its Details).
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Key, RemoveKey } from "../controls/Key.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { kindLabel } from "./pageModel.ts";
import { installable, needKey, needMet, needShown, needWhat, needWords, type NeedRow } from "./needs.ts";

export function NeedsNotice<T extends NeedRow>({
  title,
  text,
  needs,
  onInstall,
  onInstallAll,
  allFrom = 2,
  onFind,
  onDetails,
  onHide,
}: {
  /** What needs what: "lift-control.pss needs 2 packages." */
  title: string;
  /** What happens meanwhile: "Their blocks stay as lost blocks until they are installed." */
  text?: ReactNode;
  needs: T[];
  onInstall: (need: T) => void;
  /** Install all (n): shown when at least `allFrom` can be installed. */
  onInstallAll?: (needs: T[]) => void;
  /** How many installable needs show Install all: 2 by default; a hub's notice says it from 1 ("Install all (1)"). */
  allFrom?: number;
  /** An unknown one: the Launcher's Packages, searched for it. */
  onFind?: (need: T) => void;
  /** A refused one: the whole of what the CLI said. */
  onDetails?: (need: T) => void;
  onHide: () => void;
}) {
  const rows = needShown(needs);
  if (!rows.length) return null;
  const all = installable(rows);
  return (
    <div className="needs-notice" role="note" aria-label={title}>
      <div className="needs-head">
        <Icon name="package" className="needs-mark" />
        <p>
          <b>{title}</b> {text}
        </p>
        {onInstallAll && all.length >= Math.max(1, allFrom) && (
          <Key size="sm" onClick={() => onInstallAll(all)}>
            Install all ({all.length})
          </Key>
        )}
        <RemoveKey label="Hide until the file opens again" onClick={onHide} />
      </div>
      <div className="needs-rows">
        {rows.map((r) => (
          <NeedLine key={`${r.kind}/${r.name}`} need={r} onInstall={onInstall} onFind={onFind} onDetails={onDetails} />
        ))}
      </div>
    </div>
  );
}

function NeedLine<T extends NeedRow>({
  need: r,
  onInstall,
  onFind,
  onDetails,
}: {
  need: T;
  onInstall: (need: T) => void;
  onFind?: (need: T) => void;
  onDetails?: (need: T) => void;
}) {
  const w = r.work;
  const state = w?.state ?? (needMet(r) ? "ok" : "need");
  const key = needKey(r);
  return (
    <div className={`needs-row ${state}`} data-need={r.name}>
      {w?.state === "working" ? (
        <Spinner size={14} />
      ) : (
        <Icon name={state === "ok" || state === "done" ? "check" : state === "failed" ? "error" : "warning"} />
      )}
      <span className="needs-what" title={needWhat(r)}>
        <span>{needWhat(r)}</span>
        <small>{r.sub ?? kindLabel(r.kind)}</small>
      </span>
      <span className="needs-rest">
        <span className="needs-why">{w ? w.text : (r.detail ?? needWords(r))}</span>
        <span className="needs-keys">
          {w?.state === "failed" && w.why && onDetails && (
            <Key size="sm" onClick={() => onDetails(r)}>
              Details
            </Key>
          )}
          {!w && key && (
            <Key size="sm" kind="primary" icon="cloud-download" onClick={() => onInstall(r)}>
              {key}
            </Key>
          )}
          {!w && r.state === "unknown" && onFind && (
            <Key size="sm" kind="quiet" onClick={() => onFind(r)}>
              Find in Packages…
            </Key>
          )}
        </span>
      </span>
    </div>
  );
}
