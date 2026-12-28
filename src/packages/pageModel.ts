// The Packages page's words and order (the Launcher's page, the TUI's view): what a package row says, how the list
// groups, the tabs and their counts, the search. Pure: the components in Page.tsx draw them, and the TUI uses the same.

import { appPackageTarget } from "./appPackages.ts";

/** Who takes an add-on's kind: the declarer (`runtime julia`, `app simplicial`) and its label. */
export type Declarer = { by: string; label: string };

export type PackageAddon = {
  kind: string;
  name: string;
  version?: string;
  /** `pending`: waiting for an app or runtime that takes its kind. */
  state?: string;
  goesTo?: Declarer | null;
};

/** The app a package brings (P9: an app is a package), by its `app` add-on; the `icon` of a package with an app is its app's. */
export const appOf = (p: Pick<PackageItem, "addons">): string | null =>
  p.addons.find((a) => a.kind === "app")?.name ?? null;

/** The app a package comes with (it pins it): `app` is the app's name, `label` how it is shown. */
export type PinnedBy = { app: string; label: string; version?: string };

/** The hub a package came from (it lives in the hub, paperboat#259): installed for you when the hub opened. */
export type FromHub = { id: string; name: string };

export type PackageItem = {
  name: string;
  version: string;
  description?: string;
  /** The URL of the package's own icon (`[package] icon`), already checked against its signed hash; else the generic one. */
  icon?: string;
  addons: PackageAddon[];
  /** How many examples it brings, and their names (search finds a package by them). */
  examples?: number;
  exampleNames?: string[];
  /** A newer version that fits. */
  update?: string;
  pinnedBy?: PinnedBy | null;
  fromHub?: FromHub | null;
  /** The step a change of it is on ("checking it fits with what you have…"). */
  step?: string;
  license?: string;
  /** A paid package's product (pb#262); absent: free. */
  entitlement?: string;
};

/** "julia-package" → "Julia package". */
export function kindLabel(kind: string): string {
  const words = kind.replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The declarer, as short as the page says it: a runtime's name (`julia`), else the label (`Simplicial`). */
export function declarerName(d: Declarer): string {
  return d.by.startsWith("runtime ") ? d.by.slice("runtime ".length) : d.label;
}

/** The words of an app package's target, as the page says them after the app's mark: "Julia packages", "Julia packages
 *  · waiting" while nothing takes it yet. A kind not in the owner's list has no mark and keeps its words: "Template ·
 *  Malachite", by the declarer's label, "Ros2 node · waiting". `goesTo` is the same in one line, the mark as its letter. */
export function targetWords(a: Pick<PackageAddon, "kind" | "goesTo">): string {
  const t = appPackageTarget(a.kind);
  if (t) return a.goesTo ? t.packages : `${t.packages} · waiting`;
  return `${kindLabel(a.kind)} · ${a.goesTo ? declarerName(a.goesTo) : "waiting"}`;
}

/** An app package's target in one line (a title, a test): "[J] Julia packages", else `targetWords`. */
export function goesTo(a: Pick<PackageAddon, "kind" | "goesTo">): string {
  const t = appPackageTarget(a.kind);
  return t ? `[${t.letter}] ${targetWords(a)}` : targetWords(a);
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const waitingOf = (p: Pick<PackageItem, "addons">) => p.addons.filter((a) => a.state === "pending").length;

/** "0.3.0 · 4 app packages · 3 examples", or "0.1.0 · 1 app package waiting". A package with an app: "0.4.0 · the app · 3
 *  examples", or its app packages when it brings more than its app and examples ("0.1.0 · the app · 7 app packages"). */
export function packageSummary(p: PackageItem): string {
  if (appOf(p)) {
    const more = p.addons.some((a) => a.kind !== "app" && a.kind !== "example");
    return [
      p.version,
      "the app",
      ...(more ? [plural(p.addons.length, "app package")] : p.examples ? [plural(p.examples, "example")] : []),
    ].join(" · ");
  }
  const waiting = waitingOf(p),
    here = p.addons.length - waiting;
  const parts = [p.version];
  if (here) parts.push(plural(here, "app package"));
  if (waiting) parts.push(`${plural(waiting, "app package")} waiting`);
  if (p.examples) parts.push(plural(p.examples, "example"));
  return parts.join(" · ");
}

export type RowEnd = { kind: "step" | "app" | "hub" | "update" | "waiting"; text: string; app?: string } | null;

/** What a row shows at its end: the step it is on, else the app it comes with (`app` is whose tile goes with it), else
 *  the hub it came from (the page draws the hub glyph, not an app's tile), else the newer version, else waiting. */
export function rowEnd(p: PackageItem): RowEnd {
  if (p.step) return { kind: "step", text: p.step };
  if (p.pinnedBy) return { kind: "app", text: `with ${p.pinnedBy.label}`, app: p.pinnedBy.app };
  if (p.fromHub) return { kind: "hub", text: p.fromHub.name };
  if (p.update) return { kind: "update", text: `→ ${p.update}` };
  if (waitingOf(p)) return { kind: "waiting", text: "waiting" };
  return null;
}

export type PackageGroup<T> = { label: string; packages: T[] };

/** Your apps (the packages that bring one), Installed by you, From your hubs, then Comes with your apps; a group with
 *  nothing in it is left out. */
export function packageGroups<T extends Pick<PackageItem, "pinnedBy" | "fromHub" | "addons">>(
  packages: T[],
): PackageGroup<T>[] {
  const app = (p: T) => !p.pinnedBy && !!appOf(p);
  return [
    { label: "Your apps", packages: packages.filter(app) }, // the packages that bring an app, first (P9, M1)
    { label: "Installed by you", packages: packages.filter((p) => !app(p) && !p.pinnedBy && !p.fromHub) },
    { label: "From your hubs", packages: packages.filter((p) => !p.pinnedBy && p.fromHub) },
    { label: "Comes with your apps", packages: packages.filter((p) => p.pinnedBy) },
  ].filter((g) => g.packages.length);
}

export type PackageTab = "installed" | "available" | "updates" | "waiting" | "developer";

/** The tabs, with a count where one means something. Updates leaves out what comes with an app: it updates with it. */
export function packageTabs({
  installed,
  waiting,
}: {
  installed: PackageItem[];
  waiting: number;
}): { id: PackageTab; label: string; count?: number }[] {
  return [
    { id: "installed", label: "Installed", count: installed.length },
    { id: "available", label: "Available" },
    { id: "updates", label: "Updates", count: updatable(installed).length },
    { id: "waiting", label: "Waiting", count: waiting },
    { id: "developer", label: "Developer" },
  ];
}

/** The packages Update all takes: a newer version, and not one that comes with an app. */
export function updatable<T extends Pick<PackageItem, "update" | "pinnedBy">>(packages: T[]): T[] {
  return packages.filter((p) => p.update && !p.pinnedBy);
}

/** The index, searched: by name, description or an example's name; name matches first, else the index's order. */
export function searchPackages<T extends Pick<PackageItem, "name" | "description" | "exampleNames">>(
  packages: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return packages;
  const rank = (p: T) =>
    p.name.toLowerCase().includes(q)
      ? 0
      : (p.description ?? "").toLowerCase().includes(q)
        ? 1
        : (p.exampleNames ?? []).some((e) => e.toLowerCase().includes(q))
          ? 2
          : -1;
  return packages
    .map((p, i) => ({ p, i, r: rank(p) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.p);
}

/** A registry searched as you type (PackagePanel's own list, Articula's libraries): the name exactly first, then a name
 *  that starts with the text, then one that holds it, then a description or note that does; else the registry's order.
 *  "Modelica" lists the library named Modelica first, not among the many that say Modelica (QA on 0.3.1). */
export function searchRegistry<T extends { name: string; description?: string; note?: string }>(
  items: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const rank = (i: T) => {
    const name = i.name.toLowerCase();
    return name === q
      ? 0
      : name.startsWith(q)
        ? 1
        : name.includes(q)
          ? 2
          : `${i.description ?? ""} ${i.note ?? ""}`.toLowerCase().includes(q)
            ? 3
            : -1;
  };
  return items
    .map((p, i) => ({ p, i, r: rank(p) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.p);
}

// The licences that are free only for noncommercial use: what a licence value has of each, and the short name the
// badge says after its words; "": none, its name is too long for a badge and is on hover with the rest.
const NONCOMMERCIAL: [has: string, name: string][] = [
  ["PolyForm-Noncommercial", "PolyForm Noncommercial"],
  ["LicenseRef-Paperboat-Simplicial-Toolkit-for-Arduino", ""],
];

/** The short name of the noncommercial licence a value has in it ("": it has none to say); undefined: not one. */
export function noncommercialName(license: string | undefined): string | undefined {
  return NONCOMMERCIAL.find(([has]) => license?.includes(has))?.[1];
}

/** "Free · GPL-3.0" (the SPDX id without its -only/-or-later), a noncommercial licence's "Free for noncommercial use",
 *  with its short name where it has one (the badge has the whole value on hover), or a paid package's "Pro"
 *  (LicenceBadge, from P10). */
export function licenceWords(p: Pick<PackageItem, "license" | "entitlement">): string {
  if (p.entitlement) return "Pro";
  const noncommercial = noncommercialName(p.license);
  if (noncommercial !== undefined) return ["Free for noncommercial use", noncommercial].filter(Boolean).join(" · ");
  const id = (p.license ?? "").replace(/-(only|or-later)$/, "");
  return id ? `Free · ${id}` : "Free";
}
