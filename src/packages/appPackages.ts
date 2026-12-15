// What a Paperboat package brings to the apps is "app packages", named for the app they are for: its small mark as the
// file tree draws it, then what they are (the owner's list, 2026-12-15: [S] toolkits, [J] Julia packages, [A] Modelica
// packages). A kind not in it keeps its own words; Malachite's are not decided yet. Words only: a kind's id stays the
// interface. No React: the Packages page, the terminal UI (`@paperboatlab/ui/app-packages`) and a plain Node test use it.
import type { FileTone } from "../icons/fileTypes.ts";
import type { IconName } from "../icons/iconSet.ts";

export type AppPackageTarget = {
  /** The app's name, for a title: the mark says it on the page. */
  app: string;
  /** The file tree's mark of the app, and its tone (`--file-<tone>`). */
  icon: IconName;
  tone: FileTone;
  /** The app's letter, for a terminal that can't draw the mark: "[S]". */
  letter: string;
  /** What they are, in words: "toolkits". */
  packages: string;
};

const TARGETS: Readonly<Record<string, AppPackageTarget>> = {
  toolkit: { app: "Simplicial", icon: "mark-simplicial", tone: "simplicial", letter: "S", packages: "toolkits" },
  "julia-package": { app: "Julix", icon: "mark-julix", tone: "julix", letter: "J", packages: "Julia packages" },
  "modelica-library": {
    app: "Articula",
    icon: "mark-articula",
    tone: "articula",
    letter: "A",
    packages: "Modelica packages",
  },
};

/** The app and the words for a kind of the owner's list, else null (the kind keeps its words). */
export function appPackageTarget(kind: string): AppPackageTarget | null {
  return TARGETS[kind] ?? null;
}

/** "[J] Julia packages": the words with the app's letter where there is no mark to draw, else null. */
export function appPackageName(kind: string): string | null {
  const t = TARGETS[kind];
  return t ? `[${t.letter}] ${t.packages}` : null;
}
