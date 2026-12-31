// What a file needs and you haven't (paperboat#259, P7): the line at the top of the bay, where ExampleBanner sits, one
// row per need from `paperboat package check`, each with the one install known to fit. It stays until every need is
// met or it is hidden (until the file opens again: the app's to remember). The installs are the app's: it runs
// `paperboat package install` and sets each row's work (installing, done, refused with its Details).
import { useEffect, useRef, useState, type ReactNode } from "react";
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
  guest = false,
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
  /** A guest of a shared hub, who may not install: no keys that get something, and each row says the host has to. */
  guest?: boolean;
}) {
  const rows = needShown(needs);
  const said = useSaid(title, rows);
  if (!rows.length) return null;
  const all = installable(rows);
  return (
    <div className="needs-notice" role="note" aria-label={title}>
      <span className="pb-said" role="status">
        {said}
      </span>
      <div className="needs-head">
        <Icon name="package" className="needs-mark" />
        <p>
          <b>{title}</b> {text}
        </p>
        {!guest && onInstallAll && all.length >= Math.max(1, allFrom) && (
          <Key size="sm" onClick={() => onInstallAll(all)}>
            Install all ({all.length})
          </Key>
        )}
        <RemoveKey label="Hide until the file opens again" onClick={onHide} />
      </div>
      <div className="needs-rows">
        {rows.map((r) => (
          <NeedLine
            key={`${r.kind}/${r.name}`}
            need={r}
            guest={guest}
            onInstall={onInstall}
            onFind={onFind}
            onDetails={onDetails}
          />
        ))}
      </div>
    </div>
  );
}

/** What the notice tells a screen reader: its title once, as it appears, then each row as its install ends. Never a
 *  row that counts on. */
function useSaid(title: string, rows: readonly NeedRow[]) {
  const [said, setSaid] = useState("");
  const shown = rows.length > 0;
  // a moment after the line is there, empty: a screen reader reads what changes in it, not what it is born with
  // biome-ignore lint/correctness/useExhaustiveDependencies: once as the notice appears, not again when reworded
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setSaid(title), 100);
    return () => {
      clearTimeout(timer);
      setSaid("");
    };
  }, [shown]);
  const ends = rows.flatMap((r) =>
    r.work?.state === "done"
      ? [`${r.label || r.name}: installed`]
      : r.work?.state === "failed"
        ? [`${r.label || r.name}: could not be installed`]
        : [],
  );
  // those that had ended before the notice was here are no news
  const told = useRef(ends);
  const now = ends.join("\n");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `now` is `ends` as one value
  useEffect(() => {
    const news = ends.filter((e) => !told.current.includes(e));
    // a row at work again: emptied, so that the same end is read out once more
    if (news.length) setSaid(news.join(". "));
    else if (told.current.some((e) => !ends.includes(e))) setSaid("");
    told.current = ends;
  }, [now]);
  return said;
}

function NeedLine<T extends NeedRow>({
  need: r,
  guest,
  onInstall,
  onFind,
  onDetails,
}: {
  need: T;
  guest: boolean;
  onInstall: (need: T) => void;
  onFind?: (need: T) => void;
  onDetails?: (need: T) => void;
}) {
  const w = r.work;
  const state = w?.state ?? (needMet(r) ? "ok" : "need");
  const key = guest ? null : needKey(r);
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
        <span className="needs-why">
          {w ? w.text : guest && r.install ? needWords(r, true) : (r.detail ?? needWords(r))}
        </span>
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
          {!guest && !w && r.state === "unknown" && onFind && (
            <Key size="sm" kind="quiet" onClick={() => onFind(r)}>
              Find in Packages…
            </Key>
          )}
        </span>
      </span>
    </div>
  );
}
