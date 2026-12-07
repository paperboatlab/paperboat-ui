// Make a package from these… in an app (paperboat#259, P7): the files chosen in its files panel, in MakePackageDialog,
// and what follows, the same in every app. What takes each file and what it becomes are `paperboat package make
// --dry-run`'s, asked again as the name and the files change. Make runs `package make` (into the hub's packages/ when the
// app works in a hub, else a folder you choose, the last one remembered), then `package install --from` it when Install
// it for me now is on. One toast says how it went, with Show in Packages and Save as .pbpkg… (`package pack`); a refusal
// is make's own words, and nothing is written. The app gives its words (the lead, Needs) and its server's calls.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Toast } from "../Toasts.tsx";
import { MakePackageDialog, type MakeFile } from "./MakePackageDialog.tsx";
import { defaultLicence, makeBecomesOf, makeFilesOf, packageNameWhy, type MakeDry } from "./make.ts";

/** What the flow asks of the app's server: each runs the CLI on this computer. */
export type MakeCalls = {
  /** `paperboat package make <name> <files> [--dry-run] [--to <to> | --hub] [--license <licence>] --json`. With no
   *  `to`, the app's server makes it in the hub it works in. A refusal throws the CLI's words. */
  make: (body: { name: string; files: string[]; dry?: boolean; to?: string; license?: string }) => Promise<MakeDry>;
  /** `paperboat package install --from <folder>` (with `--hub` when it is in the hub's packages/), to its end; `onLine`
   *  hears its latest line; a refusal throws its words. */
  install: (folder: string, onLine: (line: string) => void) => Promise<void>;
  /** Save as .pbpkg…: `paperboat package pack <folder> --to <to>`; the CLI's line ("packed …"). */
  pack: (folder: string, to: string) => Promise<string>;
  /** Show in Packages: the Launcher on its Packages page. */
  openPackages: () => Promise<void>;
};

type Show = (t: Omit<Toast, "id"> & { id?: number }) => number;
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** A name the CLI takes: what the dry run is asked with until yours is one. */
const askName = (n: string) => (packageNameWhy(n) === null ? n : "package");
const recall = (key: string) => { try { return localStorage.getItem(key) || undefined; } catch { return undefined; } };
const keep = (key: string, folder: string) => { try { localStorage.setItem(key, folder); } catch { /* a private window */ } };

export function MakePackage({ paths, root, hub, apps = {}, lead, licenceHint, needs = [], calls, show, pickFolder, folderKey, onMade, onClose }: {
  /** The chosen files, as the app's server takes them (paths in the folder or hub). */
  paths: string[];
  /** The folder or hub's folder on this computer: the dry run's paths are under it. */
  root: string;
  /** The hub's name, when the app works in one: Where offers its packages/ first. */
  hub?: string;
  /** An app's label by its manifest name ("simplicial": "Simplicial"), for It becomes. */
  apps?: Readonly<Record<string, string>>;
  /** Over the fields: "From Articula: the models you selected." */
  lead?: ReactNode;
  /** Beside the licence, for the kinds it becomes ("models: CC-BY-4.0; free, always"); none: the dialog's own words. */
  licenceHint?: (kinds: string[]) => string | undefined;
  /** Needs, as the app reads them from its files ("control ^0.3.1", "from tank.pss"). */
  needs?: { what: string; from: string }[];
  calls: MakeCalls;
  /** The app's toasts (useToasts().show). */
  show: Show;
  /** A folder to make it in, or to save the .pbpkg in: the window's dialog, or a typed path in a browser. */
  pickFolder: (title: string) => Promise<string | null>;
  /** Where this browser remembers the last folder made into ("articula.make.folder"). */
  folderKey: string;
  /** Made (and installed, when it was): the app loads what it can (Articula's loadModel). */
  onMade?: (made: { name: string; folder: string; addons: MakeDry["addons"]; installed: boolean }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [dry, setDry] = useState<MakeDry | null>(null);
  const [files, setFiles] = useState<MakeFile[]>(paths.map((p) => ({ path: p, takes: null, chosen: false })));
  const [licence, setLicence] = useState<string | null>(null);  // null: what the kinds start with
  const [where, setWhere] = useState<"hub" | "folder">(hub ? "hub" : "folder");
  const [folder, setFolder] = useState(() => recall(folderKey));
  const [installNow, setInstallNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const chosen = files.filter((f) => f.chosen && f.takes).map((f) => f.path);

  // what takes each file: once, as they were chosen
  useEffect(() => {
    calls.make({ name: "package", files: paths, dry: true }).then((d) => setFiles(makeFilesOf(d, root)),
      (e) => show({ title: "Can't read the files", detail: words(e), state: "failed" }));
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps
  // what it becomes, named as make names it: asked again as the name and the files change
  useEffect(() => {
    if (!chosen.length) return void setDry(null);
    const t = setTimeout(() => void calls.make({ name: askName(name), files: chosen, dry: true }).then(setDry, () => {}), 250);
    return () => clearTimeout(t);
  }, [name, chosen.join("\n")]);  // eslint-disable-line react-hooks/exhaustive-deps
  const becomes = useMemo(() => (dry ? makeBecomesOf({ ...dry, name: askName(name) }, files, root, apps) : []), [dry, files, name, root, apps]);
  const kinds = [...new Set((dry?.addons ?? []).map((a) => a.kind))];
  const lic = licence ?? defaultLicence(kinds);
  const inHub = where === "hub" && !!hub;

  const make = async () => {
    setBusy(true);
    let made: MakeDry;
    try {
      made = await calls.make({ name, files: chosen, license: lic, ...(inHub ? {} : { to: folder }) });
    } catch (e) {
      setBusy(false);
      return void show({ title: `${name} can't be made`, detail: `${words(e).split("\n")[0]} · nothing was written`, state: "failed" });
    }
    setBusy(false);
    if (!inHub && folder) keep(folderKey, folder);
    onClose();
    const addons = dry?.addons ?? made.addons ?? [];
    const place = inHub ? `${hub}/packages/${name}` : made.folder;
    const n = addons.length || kinds.length, count = `${n} add-on${n === 1 ? "" : "s"}`;
    const save = async () => {
      const to = await pickFolder(`Save ${name}-0.1.0.pbpkg in`);
      if (!to) return;
      const id = show({ title: `Saving ${name}-0.1.0.pbpkg`, state: "working" });
      calls.pack(made.folder, to).then((line) => show({ id, title: `Saved ${name}-0.1.0.pbpkg`, detail: line, state: "done" }),
        (e) => show({ id, title: `Can't save ${name}-0.1.0.pbpkg`, detail: words(e), state: "failed" }));
    };
    const actions = [
      { label: "Show in Packages", run: () => void calls.openPackages().catch((e) => show({ title: "Can't open the Launcher", detail: words(e), state: "failed" })) },
      { label: "Save as .pbpkg…", run: () => void save() },
    ];
    if (!installNow) {
      show({ title: `${name} 0.1.0 made`, detail: `in ${place} · ${count}`, state: "done", actions });
      return void onMade?.({ name, folder: made.folder, addons, installed: false });
    }
    const id = show({ title: `Making ${name}`, detail: `made in ${place} · installing it for you…`, state: "working" });
    try {
      await calls.install(made.folder, (line) => show({ id, title: `Making ${name}`, detail: `made in ${place} · installing: ${line}`, state: "working" }));
    } catch (e) {
      show({ id, title: `${name} 0.1.0 made`, detail: `in ${place} · not installed: ${words(e).split("\n")[0]}`, state: "warning", actions });
      return void onMade?.({ name, folder: made.folder, addons, installed: false });
    }
    show({ id, title: `${name} 0.1.0 made`, detail: `in ${place} · installed for you · ${count}`, state: "done", actions });
    onMade?.({ name, folder: made.folder, addons, installed: true });
  };

  return (
    <MakePackageDialog files={files} onToggle={(p) => setFiles((fs) => fs.map((f) => (f.path === p ? { ...f, chosen: !f.chosen } : f)))}
      lead={lead} name={name} onName={setName} becomes={becomes} needs={needs} licence={lic} onLicence={setLicence}
      licenceHint={licenceHint?.(kinds)} hub={hub} where={inHub ? "hub" : "folder"} onWhere={setWhere} folder={folder}
      onPickFolder={() => void pickFolder("Where to make the package").then((f) => { if (f) { setFolder(f); setWhere("folder"); } })}
      installNow={installNow} onInstallNow={setInstallNow} busy={busy} onMake={() => void make()} onClose={onClose} />
  );
}
