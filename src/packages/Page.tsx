// The Packages page's parts (the Launcher's page over every kind, paperboat#258): the package icon with its fallback,
// the package row and list, a package's head with the Comes with badge (and From hub, paperboat#259), the add-on table, the example row (with its
// app's icon), the facts card with Used by, the pinned note, the doctor list and LicenceBadge. The page and its
// actions are the app's: the Launcher runs `paperboat package …`. Beside PackagePanel (one runtime's package manager
// inside an app), sharing the toolkits' card styles.
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { NameTags } from "../controls/NameTags.tsx";
import { AppMark } from "../icons/AppMark.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import {
  appOf,
  targetWords,
  licenceWords,
  noncommercialName,
  packageGroups,
  packageSummary,
  rowEnd,
  type FromHub,
  type PackageAddon,
  type PackageItem,
  type PinnedBy,
} from "./pageModel.ts";
import { appPackageTarget } from "./appPackages.ts";

/** AppMark prefers the kit mark, then the app's own icon, then the Apps glyph. */
export function AppIcon({
  app,
  icon,
  size = 22,
  label,
}: {
  app: string;
  icon?: string;
  size?: number;
  label?: string;
}) {
  return (
    <span className="pp-app" title={label}>
      <AppMark app={app} icon={icon} size={size} />
    </span>
  );
}

/** A package's own icon (`src`, an image: no script in an SVG ever runs), else the generic `package` icon, also when the
 *  image fails to load. Dashed while it isn't installed. `big` in a head. A package with an app (`app`, P9) shows its app's
 *  mark or its own icon (`src`), falling back to the Apps glyph. */
export function PackageIcon({
  src,
  app,
  big,
  absent,
}: {
  src?: string;
  app?: string | null;
  big?: boolean;
  absent?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (app)
    return (
      <span className={`pp-icon app${big ? " big" : ""}${absent ? " absent" : ""}`} aria-hidden="true">
        <AppMark app={app} icon={src} size={big ? 44 : 32} />
      </span>
    );
  const own = src && !failed;
  return (
    <span className={`pp-icon${big ? " big" : ""}${absent ? " absent" : ""}${own ? " own" : ""}`} aria-hidden="true">
      {own ? <img src={src} alt="" onError={() => setFailed(true)} /> : <Icon name="package" />}
    </span>
  );
}

/** One package in a list: its icon, name, summary (`sub`, else packageSummary) and its end (rowEnd: the step it is on,
 *  the app it comes with, the newer version, waiting), or `end`. */
export function PackageRow({
  pkg,
  selected,
  onSelect,
  sub,
  end,
  absent,
}: {
  pkg: PackageItem;
  selected?: boolean;
  onSelect?: () => void;
  sub?: ReactNode;
  end?: ReactNode;
  /** Not installed (Available): the icon dashed. */
  absent?: boolean;
}) {
  const e = rowEnd(pkg);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    onSelect?.();
  };
  return (
    <div
      className={`pp-row${absent ? " absent" : ""}${e?.kind === "waiting" ? " waiting" : ""}${end === undefined && e ? " has-end" : ""}`}
      role="option"
      aria-selected={!!selected}
      tabIndex={0}
      data-package={pkg.name}
      onClick={onSelect}
      onKeyDown={onKey}
    >
      <PackageIcon src={pkg.icon} app={appOf(pkg)} absent={absent || e?.kind === "waiting"} />
      <span className="pp-row-name">
        <b>{pkg.name}</b>
        <small>{sub ?? packageSummary(pkg)}</small>
      </span>
      {end !== undefined
        ? end
        : e && (
            <span
              className={`pp-end ${e.kind}`}
              title={
                e.kind === "app"
                  ? `Comes with ${pkg.pinnedBy!.label}: it updates and goes with ${pkg.pinnedBy!.label}`
                  : e.kind === "hub"
                    ? `From hub ${e.text}: it updates with the hub`
                    : undefined
              }
            >
              {e.kind === "step" && <Spinner size={12} />}
              {e.kind === "app" && <AppIcon app={e.app!} size={18} />}
              {e.kind === "hub" && <Icon name="hub" className="pp-hub-glyph" />}
              <span className="pp-end-text">{e.text}</span>
            </span>
          )}
    </div>
  );
}

/** The installed packages, grouped: Installed by you, then Comes with your apps. `groups: false` for one plain run. */
export function PackageList<T extends PackageItem>({
  packages,
  selected,
  onSelect,
  label = "Packages",
  groups = true,
  absent,
  sub,
  end,
  empty,
}: {
  packages: T[];
  selected?: string;
  onSelect: (p: T) => void;
  label?: string;
  groups?: boolean;
  absent?: (p: T) => boolean;
  sub?: (p: T) => ReactNode;
  end?: (p: T) => ReactNode;
  /** What shows when there are none. */
  empty?: ReactNode;
}) {
  const row = (p: T) => (
    <PackageRow
      key={p.name}
      pkg={p}
      selected={p.name === selected}
      onSelect={() => onSelect(p)}
      absent={absent?.(p)}
      sub={sub?.(p)}
      end={end?.(p)}
    />
  );
  return (
    <div className="pp-list" role="listbox" aria-label={label}>
      {!packages.length && empty && <p className="pp-empty">{empty}</p>}
      {groups
        ? packageGroups(packages).map((g) => (
            <div key={g.label} role="group" aria-label={g.label}>
              <div className="pp-group">{g.label}</div>
              {g.packages.map(row)}
            </div>
          ))
        : packages.map(row)}
    </div>
  );
}

/** "Comes with Julix", with the app's icon: a package the app pins. */
export function ComesWithBadge({ pinnedBy }: { pinnedBy: PinnedBy }) {
  return (
    <span className="tag pp-badge" title={`${pinnedBy.label} pins it: it updates and goes with ${pinnedBy.label}`}>
      <AppIcon app={pinnedBy.app} size={18} />
      Comes with {pinnedBy.label}
    </span>
  );
}

/** "From hub Pump study", with the hub glyph: a package that lives in a hub, installed when the hub opened. A long hub
 *  name ends in an ellipsis (the whole name is the title). */
export function FromHubBadge({ hub }: { hub: FromHub }) {
  return (
    <span className="tag pp-badge pp-hub-badge" title={`It lives in the hub ${hub.name}: it updates with the hub`}>
      <Icon name="hub" className="pp-hub-glyph" />
      <span className="pp-badge-text">From hub {hub.name}</span>
    </span>
  );
}

/** Free or paid, in words (designed now, shown from P10: a paid package's edition in the accent). */
export function LicenceBadge({ pkg }: { pkg: Pick<PackageItem, "license" | "entitlement"> }) {
  const whole = !pkg.entitlement && noncommercialName(pkg.license) !== undefined ? pkg.license : undefined; // the words say a part
  return (
    <span className={`tag pp-licence${pkg.entitlement ? " paid" : ""}`} title={whole}>
      {licenceWords(pkg)}
    </span>
  );
}

/** One package's head: its big icon, name and version, `warning` beside them, and the keys at the end. What only
 *  describes it is in the name's hint: Comes with or From hub, the licence, `tags`. A package that comes with an app has
 *  no keys. The newer version is said by the app's Update key, not here. */
export function PackageHead({
  pkg,
  tags,
  warning,
  actions,
  absent,
}: {
  pkg: PackageItem;
  tags?: ReactNode;
  warning?: ReactNode;
  actions?: ReactNode;
  absent?: boolean;
}) {
  return (
    <div className="pp-head">
      <PackageIcon src={pkg.icon} app={appOf(pkg)} big absent={absent} />
      <div className="pp-head-text">
        <NameTags
          className="pp-name"
          name={
            <>
              {pkg.name}
              <small>{pkg.version}</small>
            </>
          }
          tags={
            <>
              {pkg.pinnedBy && <ComesWithBadge pinnedBy={pkg.pinnedBy} />}
              {!pkg.pinnedBy && pkg.fromHub && <FromHubBadge hub={pkg.fromHub} />}
              <LicenceBadge pkg={pkg} />
              {tags}
            </>
          }
          keep={warning}
        />
      </div>
      <span className="pp-keys">{!pkg.pinnedBy && actions}</span>
    </div>
  );
}

/** Where an app package goes: the app's mark as the file tree draws it (its small mark in the app's tone), then what
 *  they are ("toolkits"); a kind not in the owner's list has no mark, only its words. */
function Target({ a }: { a: PackageAddon }) {
  const t = appPackageTarget(a.kind);
  return t ? (
    <span className="pp-target" title={`${t.app}: ${t.packages}`}>
      <span className="pp-target-mark" style={{ color: `var(--file-${t.tone})` }} aria-label={t.app} role="img">
        <Icon name={t.icon} />
      </span>
      {targetWords(a)}
    </span>
  ) : (
    <>{targetWords(a)}</>
  );
}

/** The app packages: where each goes (the app's mark and what they are), its name and its version. `third`:
 *  the last column's heading ("Version"; "" in Available, where it says what is new). */
export function AddonTable({
  addons,
  third = "Version",
  value,
}: {
  addons: PackageAddon[];
  third?: string;
  value?: (a: PackageAddon) => ReactNode;
}) {
  return (
    <table className="pp-addons">
      <thead>
        <tr>
          <th>For</th>
          <th>Name</th>
          <th>{third}</th>
        </tr>
      </thead>
      <tbody>
        {addons.map((a) => (
          <tr key={`${a.kind}/${a.name}`} className={a.state === "pending" ? "waiting" : undefined}>
            <td>
              <Target a={a} />
            </td>
            <td className="v">{a.name}</td>
            <td className="v">{value ? value(a) : a.state === "pending" ? "waiting" : a.version}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export type PackageExample = { name: string; description?: string; app: string; appLabel: string };

/** An example: the icon of the app it opens in (24 px), its name, what it is and the app, and its keys (Copy…, Open; or
 *  Install and open in Available). */
export function ExampleRow({ example, actions }: { example: PackageExample; actions?: ReactNode }) {
  return (
    <div className="pp-example">
      <AppIcon app={example.app} size={24} label={`Opens in ${example.appLabel}`} />
      <span>
        <b>{example.name}</b>
        <small>{[example.description, example.appLabel].filter(Boolean).join(" · ")}</small>
      </span>
      {actions && <span className="pp-keys">{actions}</span>}
    </div>
  );
}

/** The apps that use a package, each with its icon (22 px). */
export function UsedBy({ apps }: { apps: { app: string; label: string }[] }) {
  return (
    <span className="pp-apps">
      {apps.map((a) => (
        <span key={a.app}>
          <AppIcon app={a.app} size={22} />
          {a.label}
        </span>
      ))}
    </span>
  );
}

/** Facts as a definition list: Needs, Source, Installed, Pinned by, Used by. A row with no value is left out. */
export function PackageFacts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="pp-facts">
      {rows
        .filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false)
        .map(([k, v]) => (
          <div key={k} className="pp-fact">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Why a package that comes with an app has no Remove or Update. */
export function PinnedNote({ pkg }: { pkg: PackageItem & { pinnedBy: PinnedBy } }) {
  const app = pkg.pinnedBy.label;
  return (
    <div className="pp-note">
      <AppIcon app={pkg.pinnedBy.app} size={24} />
      <span>
        <b>
          {app} brings {pkg.name} and keeps it at the version it needs.
        </b>{" "}
        It updates when {app} updates and goes when {app} goes, so it can't be removed or updated on its own.
      </span>
    </div>
  );
}

export type DoctorFinding = { what: string; fix: string };

/** `package doctor`'s findings, one each with how it is fixed; none: says all is well. */
export function DoctorList({
  findings,
  fixed = [],
  checking,
}: {
  findings: DoctorFinding[];
  fixed?: string[];
  checking?: boolean;
}) {
  if (checking)
    return (
      <p className="pp-doctor-quiet">
        <Spinner size={12} /> checking every app package against its record…
      </p>
    );
  return (
    <div className="pp-doctor">
      {fixed.map((f) => (
        <div key={f} className="pp-finding fixed">
          <Icon name="check" />
          <span>{f}</span>
        </div>
      ))}
      {findings.map((f) => (
        <div key={f.what} className="pp-finding">
          <Icon name="warning" />
          <span>
            <b>{f.what}</b>
            <small>{f.fix}</small>
          </span>
        </div>
      ))}
      {!findings.length && !fixed.length && (
        <p className="pp-doctor-quiet">
          <Icon name="check" /> Nothing to fix: every app package is where its record says.
        </p>
      )}
    </div>
  );
}
