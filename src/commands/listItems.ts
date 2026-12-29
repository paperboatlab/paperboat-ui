// Ctrl K's rows from Paperboat's list (`paperboat list --json`): what other apps, packages and runtimes offer, and what
// is not installed, each saying what a click does. It knows no app, package or runtime by name: the app says what it is
// and which kinds of thing it can use itself. Pure.

import type { SearchItem } from "./Search.tsx";
import type { IconName } from "../icons/iconSet.ts";
import { NOT_INSTALLED } from "./panel.ts";

/** One row of Paperboat's list. */
export type ListRow = {
  /** Never changes: `app:julix`, `package:control`, `block:control/kalman`, `example:julix/01-numerics`. */
  id: string;
  kind: string;
  label: string;
  description?: string;
  alias?: readonly string[];
  installed: boolean;
  /** An example's app. */
  app?: string;
  /** The package it is in; a package's own name. */
  package?: string;
  /** Not installed, and it can't be on this computer yet: what is missing. */
  why?: string;
};

/** The rows of an answer: none when it is no list (an older Paperboat), and none of what isn't a row. */
export const listRowsOf = (said: unknown): ListRow[] =>
  Array.isArray(said)
    ? said.filter(
        (r) => [r?.id, r?.kind, r?.label].every((v) => typeof v === "string") && typeof r.installed === "boolean",
      )
    : [];

/** What an app does itself with a kind of thing from a package. */
export type Use = {
  /** What one is, in the install's question: "a block". */
  is: string;
  /** Enter's word after "install and", and the window's: "add". */
  verb: string;
  /** The window's key while it is done: "Adding…". */
  doing: string;
  /** What follows the install, in a sentence: "adds the block". */
  does: string;
  /** What else the install's question must say: "The station starts again before that." */
  also?: string;
  icon?: IconName;
  /** Its row's name, where the list's says little here ("Insert Rust cell"). */
  label?: (row: ListRow) => string;
  /** Does it, once the package is installed. */
  run: (row: ListRow) => void | Promise<void>;
};

/** A row chosen that is not installed: what to install, and what comes after. */
export type ToInstall = { row: ListRow; package: string; use?: Use };

export type ListItemsOptions = {
  /** This app's manifest name. Itself and its own examples are rows of the app's. */
  app: string;
  /** The kinds it uses itself, by the list's name for them ("block" in Simplicial). */
  uses?: Readonly<Record<string, Use>>;
  /** A guest of a shared hub: only the other apps shared in it, by name. No row installs or opens an example. */
  guest?: { apps: readonly string[] };
  /** Opens another app on what is open here. */
  openApp: (app: string) => void;
  /** Shows the Launcher's Apps, where an app is installed. */
  showApps: (app: string) => void;
  /** This window is the Launcher. */
  launcher?: boolean;
  /** Opens an example in its app; one that is not installed is offered first (ExampleOffer). */
  openExample: (id: string) => void;
  offerExample: (o: { id: string; name: string; package: string }) => void;
  /** Asks to install what the row is in (`useInstallOffer`). */
  install: (o: ToInstall) => void;
};

/** In place of what the install does, where it can't be done yet. */
const stopped = (r: ListRow) => (r.why ? { action: "show", note: `Can't be installed yet: ${r.why}` } : {});

const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** What `rows` add to the app's own rows. What is installed and of a kind the app uses is the app's own to list. */
export function listItems(rows: readonly ListRow[], o: ListItemsOptions): SearchItem[] {
  const apps = new Map(rows.filter((r) => r.kind === "app").map((r) => [r.id.slice("app:".length), r]));
  const packages = new Set(rows.filter((r) => r.kind === "package").map((r) => fold(r.label)));
  return rows.flatMap((r): SearchItem[] => {
    const words = { id: r.id, label: r.label, alias: r.alias, description: r.description || undefined };
    const away = { ...words, group: NOT_INSTALLED, near: 0 };
    if (r.kind === "app") {
      const name = r.id.slice("app:".length);
      if (name === o.app || (o.guest && !o.guest.apps.includes(name))) return [];
      if (r.installed || o.guest)
        return [
          { ...words, group: "Apps", near: 1, mark: name, icon: "a-apps", action: "open", run: () => o.openApp(name) },
        ];
      const says = o.launcher
        ? { action: "show", note: "Shows it in Apps, where you install it" }
        : { action: "open Paperboat", note: "Opens Paperboat, where you install it" };
      return [{ ...away, ...says, mark: name, icon: "a-apps", detail: "app", run: () => o.showApps(name) }];
    }
    if (o.guest) return [];
    if (r.kind === "example") {
      const at = r.app === undefined ? undefined : apps.get(r.app);
      if (!r.app || r.app === o.app || !at?.installed) return [];
      const id = r.id.slice("example:".length);
      // its app's name finds it too
      const row = {
        label: `Open example: ${r.label}`,
        alias: [...(r.alias ?? []), at.label],
        mark: r.app,
        icon: "a-apps" as const,
      };
      if (r.installed)
        return [
          {
            ...words,
            ...row,
            group: "Commands",
            near: 1,
            detail: at.label,
            action: "open",
            note: `Opens in ${at.label}`,
            run: () => o.openExample(id),
          },
        ];
      if (!r.package) return [];
      const pkg = r.package;
      return [
        {
          ...away,
          ...row,
          detail: `package ${pkg}`,
          action: "install and open",
          note: `Installs the package ${pkg}, then opens the example in ${at.label}`,
          ...stopped(r),
          run: () => o.offerExample({ id, name: r.label, package: pkg }),
        },
      ];
    }
    if (r.installed || !r.package) return [];
    const pkg = r.package;
    const use = o.uses && Object.hasOwn(o.uses, r.kind) ? o.uses[r.kind] : undefined;
    const whole = r.kind === "package";
    // the one thing in a package of the same name is that package's row
    if (!use && !whole && fold(r.label) === fold(pkg) && packages.has(fold(pkg))) return [];
    return [
      {
        ...away,
        label: use?.label?.(r) ?? r.label,
        alias: whole ? r.alias : [...(r.alias ?? []), pkg], // its package's name finds it too
        icon: use?.icon ?? "package",
        detail: whole ? "package" : `package ${pkg}`,
        action: use ? `install and ${use.verb}` : "install",
        note: `Installs the package ${pkg}${use ? `, then ${use.does}` : ""}`,
        ...stopped(r),
        run: () => o.install({ row: r, package: pkg, use }),
      },
    ];
  });
}
