// Make a package from these… in an app (paperboat#259, P7): the files chosen in its files panel, in MakePackageDialog,
// and what follows, the same in every app. What takes each file and what it becomes are `paperboat package make
// --dry-run`'s, asked again as the name, the files and the place change. Make runs `package make` (into the hub's
// packages/ when the app works in a hub, else a folder you choose, the last one remembered), then `package install
// --from` it when Install it for me now is on. One toast says how it went, with Show in Packages and Save as .pbpkg…
// (`package pack`); a refusal is make's own words, all of them behind Details, and nothing is written. The app gives its
// words (the lead) and its server's calls.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Toast } from "../feedback/Toasts.tsx";
import { kitToast } from "../feedback/catalogue.ts";
import { detailsAction, firstLine, withDetails } from "../feedback/details.ts";
import { tilde, untilde } from "../workspace/workspaceModel.ts";
import { MakePackageDialog, type MakeFile } from "./MakePackageDialog.tsx";
import {
  defaultLicence,
  makeAddedFiles,
  makeBecomesOf,
  makeFilesOf,
  makeNeedsOf,
  makeTakenFrom,
  makeThere,
  packageNameWhy,
  type MakeDry,
} from "./make.ts";

/** What the flow asks of the app's server: each runs the CLI on this computer. */
export type MakeCalls = {
  /** `paperboat package make <name> <files> [--dry-run] [--to <to> | --hub] [--needs <list>] [--license <licence>]
   *  --json`. With no `to`, the app's server makes it in the hub it works in. The dry run has `to` as well: its answer
   *  says whether the package's folder is there already. An app whose files say what they need from elsewhere (a .pss
   *  its toolkits) has its server read that from these files, for both, and answer it as `needs`. A refusal throws the
   *  CLI's words. */
  make: (body: { name: string; files: string[]; dry?: boolean; to?: string; license?: string }) => Promise<MakeDry>;
  /** `paperboat package install --from <folder>` (with `--hub` when it is in the hub's packages/), to its end; `onLine`
   *  hears its latest line; a refusal throws its words. How many add-ons it put in (its answer's `installed`), which the
   *  toast says; none given: the dry run's count. */
  install: (folder: string, onLine: (line: string) => void) => Promise<number | void>;
  /** Save as .pbpkg…: `paperboat package pack <folder> --to <to>`; the CLI's line ("packed …"). A server that wrote it
   *  under another name, never over a file that is there, answers that `file` too: the toast names it. */
  pack: (folder: string, to: string) => Promise<string | { line: string; file: string }>;
  /** Show in Packages: the Launcher on its Packages page. None (a shared hub's guest has no Launcher): no such key. */
  openPackages?: () => Promise<void>;
  /** Add files…: the folder's or hub's other files, as `paths` are given (at most 500); the dry run says what takes
   *  them. None: no Add files…. */
  others?: () => Promise<string[]>;
};

export type MakePackageShow = (t: Omit<Toast, "id"> & { id?: number }) => number;
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** A name the CLI takes: what the dry run is asked with until yours is one. */
const askName = (n: string) => (packageNameWhy(n) === null ? n : "package");
const recall = (key: string) => {
  try {
    return localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
};
const keep = (key: string, folder: string) => {
  try {
    localStorage.setItem(key, folder);
  } catch {
    /* a private window */
  }
};

export type MakePackageProps = {
  /** The chosen files, as the app's server takes them (paths in the folder or hub). */
  paths: string[];
  /** The folder or hub's folder on this computer: the dry run's paths are under it. */
  root: string;
  /** The hub's name, when the app works in one: Where offers its packages/ first. */
  hub?: string;
  /** The home folder on this computer: a path in it is said from ~. */
  home?: string;
  /** The files are offered to pick, none chosen, under their folders and with no count in the title, as the
   *  Launcher's (Malachite's Settings › Hub › Packages: the hub's files something takes). Else they are the files
   *  chosen in the files panel. */
  pick?: boolean;
  /** An app's label by its manifest name ("simplicial": "Simplicial"), for It becomes. */
  apps?: Readonly<Record<string, string>>;
  /** Over the fields: "From Articula: the models you selected." */
  lead?: ReactNode;
  /** Host-owned folder or hub chooser; changing paths, root or hub refreshes the dry run and preview. */
  source?: ReactNode;
  /** Beside the licence, for the kinds it becomes ("models: CC-BY-4.0; free, always"); none: the dialog's own words. */
  licenceHint?: (kinds: string[]) => string | undefined;
  calls: MakeCalls;
  /** The app's toasts (useToasts().show). */
  show: MakePackageShow;
  /** A folder to make it in, or to save the .pbpkg in: the window's dialog, or a typed path in a browser. */
  pickFolder: (title: string) => Promise<string | null>;
  /** Where this browser remembers the last folder made into ("articula.make.folder"). */
  folderKey: string;
  /** What isn't the person's to do here (a shared hub's guest), with why: Install it for me now, greyed and off. */
  installWhy?: string;
  /** Likewise making it in a folder of their choosing. */
  folderWhy?: string;
  /** Made (and installed, when it was): the app loads what it can (Articula's loadModel). */
  onMade?: (made: { name: string; folder: string; addons: MakeDry["addons"]; installed: boolean }) => void;
  onClose: () => void;
};

export function MakePackage({
  paths,
  root,
  hub,
  home,
  pick = false,
  apps = {},
  lead,
  source,
  licenceHint,
  calls,
  show,
  pickFolder,
  folderKey,
  installWhy,
  folderWhy,
  onMade,
  onClose,
}: MakePackageProps) {
  const [name, setName] = useState("");
  const [dry, setDry] = useState<MakeDry | null>(null);
  const sourceKey = JSON.stringify([paths, root, hub ?? null, pick]);
  const [sourceState, setSourceState] = useState(() => ({
    key: sourceKey,
    files: paths.map((p) => ({ path: p, takes: null, chosen: false }) as MakeFile),
  }));
  const files = sourceState.key === sourceKey ? sourceState.files : [];
  const setFiles = (update: (files: MakeFile[]) => MakeFile[]) =>
    setSourceState((state) => (state.key === sourceKey ? { ...state, files: update(state.files) } : state));
  const [licence, setLicence] = useState<string | null>(null); // null: what the kinds start with
  const [where, setWhere] = useState<"hub" | "folder">(hub ? "hub" : "folder");
  const [folder, setFolder] = useState(() => recall(folderKey));
  const [installNow, setInstallNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const chosen = files.filter((f) => f.chosen && f.takes).map((f) => f.path);
  const inHub = where === "hub" && !!hub;
  const to = inHub || !folder ? undefined : untilde(folder, home);
  /** The folder it would be, and the last one the dry run said is there already. */
  const target = inHub || to ? JSON.stringify([to, name]) : "";
  const [thereAt, setThereAt] = useState("");

  // what takes each file: once, as they were chosen; none (a folder of files nothing takes) asks nothing, and the dialog
  // opens empty with Add files… (Malachite QA N4: not "Can't read the files" over make's "no files to make it from")
  useEffect(() => {
    let current = true;
    setDry(null);
    setSourceState({ key: sourceKey, files: paths.map((p) => ({ path: p, takes: null, chosen: false })) });
    if (paths.length) {
      calls.make({ name: "package", files: paths, dry: true }).then(
        (d) => {
          if (current)
            setSourceState({
              key: sourceKey,
              files: makeFilesOf(d, root).map((f) => (pick ? { ...f, chosen: false } : f)),
            });
        },
        (e) => {
          if (current) show(kitToast("kit.msg.make-files-unreadable", { error: words(e) }));
        },
      );
    }
    return () => {
      current = false;
    };
  }, [sourceKey]); // sourceKey covers the host-owned folder, hub and input paths
  useEffect(() => {
    setWhere(hub ? "hub" : "folder");
  }, [hub]);
  // what it becomes, named as make names it, and whether its folder is there: asked again as the name, the files and the
  // place change; only the latest answer counts
  const asked = useRef(0);
  useEffect(() => {
    const n = ++asked.current;
    if (!chosen.length) return void setDry(null);
    const ask = { name: askName(name), files: chosen, dry: true };
    const t = setTimeout(
      () =>
        void calls
          .make({ ...ask, ...(to ? { to } : {}) })
          // a package made in the hub is in its settings too, and for one of those the CLI refuses the dry run: asked for
          // the hub's packages/ as a folder, it answers
          .catch((e) =>
            inHub ? calls.make({ ...ask, to: `${root.replace(/\/+$/, "")}/packages` }) : Promise.reject(e),
          )
          .then(
            (d) => {
              if (n !== asked.current) return;
              setDry(d);
              setThereAt(target && makeThere(d, name, to) ? target : "");
            },
            () => {},
          ),
      250,
    );
    return () => clearTimeout(t);
  }, [name, chosen.join("\n"), target]); // eslint-disable-line react-hooks/exhaustive-deps
  // Add files…: the folder's other files something takes, unticked, after the files listed
  const others = calls.others;
  const addFiles = async () => {
    try {
      const ask = (await others!()).filter((p) => !files.some((f) => f.path === p)).slice(0, 500);
      if (ask.length) {
        const more = await calls.make({ name: "package", files: ask, dry: true });
        setFiles((fs) => makeAddedFiles(fs, more, root));
      }
    } catch (e) {
      show(kitToast("kit.msg.make-files-unreadable", { error: words(e) }));
    }
  };
  const becomes = useMemo(
    () => (dry ? makeBecomesOf({ ...dry, name: askName(name) }, files, root, apps) : []),
    [dry, files, name, root, apps],
  );
  const needs = useMemo(() => (dry ? makeNeedsOf(dry) : []), [dry]);
  const kinds = [...new Set((dry?.addons ?? []).map((a) => a.kind))];
  const lic = licence ?? defaultLicence(kinds);

  const make = async () => {
    setBusy(true);
    let made: MakeDry;
    try {
      made = await calls.make({ name, files: chosen, license: lic, ...(inHub ? {} : { to: folder }) });
    } catch (e) {
      setBusy(false);
      return void show(withDetails(words(e), (error) => kitToast("kit.msg.package-not-made", { name, error })));
    }
    setBusy(false);
    if (!inHub && folder) keep(folderKey, folder);
    onClose();
    const addons = made.addons ?? dry?.addons ?? [];
    const place = inHub ? `${hub}/packages/${name}` : tilde(made.folder, home);
    const addOns = (n: number) => `${n} app package${n === 1 ? "" : "s"}`;
    const n = addons.length || kinds.length,
      count = addOns(n);
    // the version make wrote, as its answer says (paperboat#375); an older CLI's says none, and none is assumed
    const named = `${name}${made.version ? ` ${made.version}` : ""}`,
      pbpkg = `${name}${made.version ? `-${made.version}` : ""}.pbpkg`;
    const save = async () => {
      const to = await pickFolder(`Save ${pbpkg} in`);
      if (!to) return;
      const id = show({ ...kitToast("kit.msg.package-saving", { file: pbpkg }), state: "working" });
      calls.pack(made.folder, to).then(
        (said) => {
          const { line, file } = typeof said === "string" ? { line: said, file: pbpkg } : said;
          show({ id, ...kitToast("kit.msg.package-saved", { file, line }) });
        },
        (e) => show({ id, ...kitToast("kit.msg.package-not-saved", { file: pbpkg, error: words(e) }) }),
      );
    };
    const { openPackages } = calls;
    const actions = [
      ...(openPackages
        ? [
            {
              label: "Show in Packages",
              run: () =>
                void openPackages().catch((e) => show(kitToast("kit.msg.launcher-not-opened", { error: words(e) }))),
            },
          ]
        : []),
      { label: "Save as .pbpkg…", run: () => void save() },
    ];
    if (!installNow || installWhy) {
      show({ ...kitToast("kit.msg.package-made", { name: named, place, count }), actions });
      return void onMade?.({ name, folder: made.folder, addons, installed: false });
    }
    const id = show({ ...kitToast("kit.msg.package-making", { name, place }), state: "working" });
    let put: number | void;
    try {
      put = await calls.install(made.folder, (line) =>
        show({ id, ...kitToast("kit.msg.package-installing", { name, place, line }), state: "working" }),
      );
    } catch (e) {
      const why = words(e);
      show({
        id,
        ...kitToast("kit.msg.package-not-installed", { name: named, place, error: firstLine(why) }),
        actions: [...detailsAction(`${named} can't be installed`, why), ...actions],
      });
      return void onMade?.({ name, folder: made.folder, addons, installed: false });
    }
    // what install says it put in, never the dry run's count: an app package it skipped or left waiting isn't in (QA on 0.3.1)
    if (put === 0)
      show({ id, ...kitToast("kit.msg.package-no-addon", { name: named, place, package: name }), actions });
    else
      show({
        id,
        ...kitToast("kit.msg.package-installed", {
          name: named,
          place,
          count: typeof put === "number" ? addOns(put) : count,
        }),
        actions,
      });
    onMade?.({ name, folder: made.folder, addons, installed: put !== 0 });
  };

  return (
    <MakePackageDialog
      files={files}
      from={source}
      onToggle={(p) => setFiles((fs) => fs.map((f) => (f.path === p ? { ...f, chosen: !f.chosen } : f)))}
      onAddFiles={others ? () => void addFiles() : undefined}
      launcher={pick}
      lead={lead}
      name={name}
      onName={setName}
      taken={makeTakenFrom(dry, askName(name) === name ? name : "")}
      there={!!target && thereAt === target}
      becomes={becomes}
      needs={needs}
      unpackaged={dry?.name === name ? dry.unpackaged?.map((u) => u.why) : undefined}
      licence={lic}
      onLicence={setLicence}
      licenceHint={licenceHint?.(kinds)}
      hub={hub}
      where={inHub ? "hub" : "folder"}
      onWhere={setWhere}
      folder={folder && tilde(folder, home)}
      onPickFolder={() =>
        void pickFolder("Where to make the package").then((f) => {
          if (f) {
            setFolder(f);
            setWhere("folder");
          }
        })
      }
      installNow={installNow}
      onInstallNow={setInstallNow}
      installWhy={installWhy}
      folderWhy={folderWhy}
      busy={busy}
      onMake={() => void make()}
      onClose={onClose}
    />
  );
}
