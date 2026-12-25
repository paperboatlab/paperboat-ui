// Make a package's words (paperboat#259, P7): the licence it starts with and the dialog's title. Pure: the dialog is
// MakePackageDialog.tsx, and `paperboat package make` does the work.
import type { MenuItem } from "../menus/Menu.tsx";

/** A file to make it from: `takes`, what takes it ("Subsystems"), none when nothing does (greyed, never chosen), and
 *  `why` when the dry run says why ("needs host permission"). */
export type MakeFile = { path: string; takes: string | null; chosen: boolean; why?: string };

/** The kinds that are code: what they become is MIT by default. Every other (models, subsystems, templates) is
 *  CC-BY-4.0 (RFC §6.5). */
const CODE = new Set(["julia-package", "toolkit", "runtime", "python-package"]);

/** The licence Make starts with for these add-on kinds: "CC-BY-4.0", "MIT", or "CC-BY-4.0 AND MIT" for a mix. */
export function defaultLicence(kinds: string[]): string {
  const code = kinds.some((k) => CODE.has(k)),
    other = kinds.some((k) => !CODE.has(k));
  return code && other ? "CC-BY-4.0 AND MIT" : code ? "MIT" : "CC-BY-4.0";
}

/** The licences the dialog offers; a user package is always free. */
export const LICENCES = ["CC-BY-4.0 AND MIT", "CC-BY-4.0", "MIT", "Apache-2.0", "GPL-3.0-only", "CC0-1.0"] as const;

/** Why `name` can't be a package's, in the CLI's words: exactly what `paperboat package make` takes (a-z, 0-9 and -,
 *  at most 64, as paperboat/lib's kPackageName), so Make is never on for a name that then fails (review of
 *  paperboat#339). "" while there is none yet; null when it is one. */
export function packageNameWhy(name: string): string | null {
  if (!name) return "";
  return /^[a-z0-9][a-z0-9-]{0,63}$/.test(name) ? null : `${name} isn't a package name: a-z, 0-9 and -`;
}

/** "Make a package" (the Launcher), "Make a package from 2 files" (an app's selection). */
export function makeTitle(files: number): string {
  return files ? `Make a package from ${files} file${files === 1 ? "" : "s"}` : "Make a package";
}

// ---- Make a package from these… in an app (paperboat#259, P7): the words for the files chosen in its files panel.
// Pure: what takes each file and what it becomes come from `paperboat package make --dry-run --json`, which the app's
// server runs; MakePackage.tsx draws them in MakePackageDialog. Simplicial, Articula, Julix and Malachite share them.

/** `package make --dry-run --json`: each file and the kind that takes it (null: nothing does), the add-ons, the folder. */
export type MakeDry = {
  name: string;
  folder: string;
  files: { file: string; kind: string | null; label: string | null; by: string | null; why?: string }[];
  addons: { kind: string; name: string; files: string[] }[];
  /** The make's (not the dry run's): the version it wrote (paperboat#375); an older CLI says none. */
  version?: string;
  /** The app's server's, on a dry run: the package of that name you have already (`package list --json`'s row), or
   *  null. A server that leaves it out has no warning. */
  installed?: { name: string; source: string; hub?: string | null } | null;
  /** The dry run's: `folder` is there already, so make would refuse it. */
  there?: boolean;
  /** The app's server's: what `files` need from elsewhere, as it reads it from them and gives it to make's `--needs`. */
  needs?: MakeNeed[];
  /** What it needs that no package has, each with the CLI's sentence. A Paperboat before 0.17.0 says none. */
  unpackaged?: { kind: string; name: string; why: string }[];
};

/** Something the files need from elsewhere (a toolkit, a Modelica library), at the range they were saved with. */
export type MakeNeed = { kind: string; name: string; range?: string; files: string[] };

const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);
const endingOf = (p: string) => /\.[^./]+$/.exec(p)?.[0] ?? "";
/** A path in the folder or hub (`root`), as the files panel names it. */
const inRoot = (abs: string, root: string) => {
  const r = root.replace(/\/+$/, "");
  return abs.startsWith(`${r}/`) ? abs.slice(r.length + 1) : abs;
};

/** The dialog's Files: each with what takes it, in the folder's words; a file nothing takes is greyed and never chosen. */
export const makeFilesOf = (dry: MakeDry, root: string): MakeFile[] =>
  dry.files.map((f) => ({
    path: inRoot(f.file, root),
    takes: f.label,
    chosen: !!f.kind,
    ...(f.why ? { why: f.why } : {}),
  }));

/** Add files…: those the dry run says something takes, unticked, after the files listed; a file nothing takes isn't added. */
export const makeAddedFiles = (files: readonly MakeFile[], dry: MakeDry, root: string): MakeFile[] => [
  ...files,
  ...makeFilesOf(dry, root)
    .filter((f) => f.takes && !files.some((g) => g.path === f.path))
    .map((f) => ({ ...f, chosen: false })),
];

/** The name taken (MakePackageDialog's warning, "from …"): where the package of that name you have comes from: its
 *  hub, its index, or its folder or git URL. None when you have none, or when the dry run was asked for another name. */
export function makeTakenFrom(dry: MakeDry | null, name: string): string | undefined {
  const have = dry?.name === name ? dry.installed : null;
  if (!have) return undefined;
  if (have.hub) return `hub ${have.hub}`;
  return /^index:(\S+)/.exec(have.source)?.[1] ?? (have.source || "elsewhere");
}

/** The package's folder is there already (MakePackageDialog's warning, Make off), as the dry run asked for `name` in
 *  `to` said; no `to`: in the hub. One that looked in another folder, as a server that drops `to` does, doesn't count. */
export function makeThere(dry: MakeDry | null, name: string, to?: string): boolean {
  if (!dry?.there || dry.name !== name) return false;
  return to === undefined || dry.folder === `${to.replace(/\/+$/, "")}/${name}`;
}

/** It becomes: one row per add-on, going to what takes it and who declares that ("Subsystems · Simplicial",
 *  "Modelica library · omc": `apps` gives an app's label by its manifest name). A subsystem library's names are the
 *  shelf's (`mytools/tank`); another's, the CLI's (a runtime's module, `Mytools`). From: the file, or "2 .pss". */
export function makeBecomesOf(
  dry: MakeDry,
  files: { path: string; takes: string | null }[],
  root: string,
  apps: Readonly<Record<string, string>> = {},
): { goesTo: string; name: string; from: string }[] {
  return dry.addons.map((a) => {
    const of = a.files.map((f) => inRoot(f, root));
    const first = dry.files.find((f) => a.files.includes(f.file));
    const takes = files.find((f) => f.path === of[0])?.takes ?? first?.label ?? a.kind;
    const [, who] = (first?.by ?? "").split(" ");
    const by = who ? (apps[who] ?? who) : "";
    const endings = new Set(of.map(endingOf));
    return {
      goesTo: by ? `${takes} · ${by}` : takes,
      name:
        a.kind === "subsystem-library"
          ? of.map((p) => `${dry.name}/${baseName(p).replace(/\.pss$/i, "")}`).join(", ")
          : a.name || of.map(baseName).join(", "),
      from: of.length > 1 && endings.size === 1 ? `${of.length} ${[...endings][0]}` : of.map(baseName).join(", "),
    };
  });
}

/** Needs: a row for each thing the files need, with the files that need it ("control ^0.3.1", "from tank.pss"). */
export const makeNeedsOf = (dry: MakeDry): { what: string; from: string }[] =>
  (dry.needs ?? []).map((n) => ({
    what: n.range ? `${n.name} ${n.range}` : n.name,
    from: `from ${n.files.map(baseName).join(", ")}`,
  }));

export const MAKE_LABEL = "Make a package from these…";

/** The files menu's item (and the command palette's): how many files, or, with none, why it can't yet (`why`: how
 *  this app chooses files, "choose files in Files first: Shift or Ctrl click"). */
export function makeItem(files: readonly string[], run: () => void, why: string): MenuItem {
  return files.length
    ? { id: "make-package", label: MAKE_LABEL, meta: `${files.length} file${files.length === 1 ? "" : "s"}`, run }
    : { id: "make-package", label: MAKE_LABEL, run, disabled: true, why };
}
