// Make a package (paperboat#259, P7): one dialog for the Launcher (Make a package…) and every app (Make a package from
// these…). It shows what `paperboat package make` will do (each file and what takes it, what it becomes, what it needs)
// and gathers the name, licence, where and whether to install it now; the app runs the command. Paperboat knows no
// file types: what takes a file comes from the app (`package make --dry-run`, each kind's declared `make` endings).
import { useEffect, useRef, type ReactNode } from "react";
import { ChoiceList } from "../controls/ChoiceList.tsx";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key } from "../controls/Key.tsx";
import { Select } from "../controls/Select.tsx";
import { Switch } from "../controls/controls.tsx";
import { LICENCES, type MakeFile, makeTitle, packageNameWhy } from "./make.ts";

export type { MakeFile };

/** One add-on it becomes: where it goes ("Subsystems · Simplicial"), its name, and from which files. */
export type MakeBecomes = { goesTo: string; name: string; from: string };

export function MakePackageDialog({
  files,
  from,
  onToggle,
  onAddFiles,
  name,
  onName,
  taken,
  there,
  becomes,
  needs = [],
  unpackaged = [],
  licence,
  onLicence,
  licenceHint,
  hub,
  where,
  onWhere,
  folder,
  onPickFolder,
  installNow,
  onInstallNow,
  installWhy,
  folderWhy,
  busy,
  onMake,
  onClose,
  launcher,
  lead,
}: {
  files: MakeFile[];
  /** Where the files are picked from (the hub chooser and Choose a folder…): the Launcher's; an app passes none. */
  from?: ReactNode;
  onToggle: (path: string) => void;
  /** An app's selection: more files of other kinds. */
  onAddFiles?: () => void;
  name: string;
  onName: (name: string) => void;
  /** An installed package from another source has the name: where it is from ("paperboat-index"). Warned, not refused. */
  taken?: string;
  /** A folder of that name is where it would go: said in place of `taken`, and Make is off. */
  there?: boolean;
  becomes: MakeBecomes[];
  /** "control ^0.3.1", read from a .pss's own toolkits, with where from. */
  needs?: { what: string; from: string }[];
  /** What it needs that no package has, each as the CLI's sentence: said, not refused. */
  unpackaged?: string[];
  licence: string;
  onLicence: (licence: string) => void;
  /** Beside the licence: "subsystems: CC-BY-4.0; free, always". The default says both kinds. */
  licenceHint?: string;
  /** The hub the files are in: Where offers it first (packages/<name> there, added to its hub.toml). */
  hub?: string;
  where: "hub" | "folder";
  onWhere: (where: "hub" | "folder") => void;
  /** The folder it goes to otherwise (the last one, remembered by the app). */
  folder?: string;
  onPickFolder: () => void;
  installNow: boolean;
  onInstallNow: (on: boolean) => void;
  /** Why installing isn't the person's to do here ("Only the host can install it."): the switch is greyed and off. */
  installWhy?: string;
  /** Likewise a folder of their choosing: Where's "In a folder…" is greyed. */
  folderWhy?: string;
  busy?: boolean;
  onMake: () => void;
  onClose: () => void;
  /** From the Launcher: the title has no count, and the files are grouped under their folders. */
  launcher?: boolean;
  /** Over the fields: "From Simplicial: the subsystems you selected." The default says what the Launcher or an app does. */
  lead?: ReactNode;
}) {
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameField.current?.focus();
    nameField.current?.select();
  }, []); // after the Dialog's own focus: the name first
  const chosen = files.filter((f) => f.chosen && f.takes);
  // an empty name can't be made, but nothing is wrong with it yet: red only once a name is one the CLI refuses
  const why = packageNameWhy(name),
    nameOk = why === null;
  const licences = [...new Set([licence, ...LICENCES])].map((l) => ({ value: l, label: l }));
  return (
    <Dialog
      title={makeTitle(launcher ? 0 : files.filter((f) => f.takes && f.chosen).length)}
      className="make-package"
      onClose={onClose}
      foot={<span className="make-cmd">paperboat package make · copies the files, never moves them</span>}
      actions={
        <>
          <Key kind="quiet" onClick={onClose}>
            Cancel
          </Key>
          <Key
            kind="primary"
            icon="package"
            busy={busy}
            disabled={!chosen.length || !nameOk || there || busy || (where === "folder" && !folder)}
            onClick={onMake}
          >
            Make package
          </Key>
        </>
      }
    >
      <div className="make-body">
        <p className="make-lead">
          {lead ??
            (launcher
              ? "Pick files from a hub or a folder. Your apps say which files they can use."
              : "The files you selected. Add files of other kinds if you like.")}
        </p>
        <div className="make-field">
          <span>Name</span>
          <label className={`well make-name${why ? " error" : ""}`}>
            <input
              ref={nameField}
              value={name}
              spellCheck={false}
              aria-label="Name"
              aria-invalid={!!why}
              onChange={(e) => onName(e.target.value)}
            />
          </label>
        </div>
        {why ? (
          <p className="make-hint error" role="alert">
            {why}
          </p>
        ) : (
          <p className="make-hint">0.1.0 to start; a change you share later is a new version.</p>
        )}
        {there && nameOk && (
          <div className="make-taken" role="status">
            <Icon name="warning" />
            <p>
              <b>{name} is already in this folder.</b>
              <small>Choose another name or place.</small>
            </p>
          </div>
        )}
        {taken && nameOk && !there && (
          <div className="make-taken" role="status">
            <Icon name="warning" />
            <p>
              <b>A package named {name} is installed</b>
              <small>
                from {taken} · yours would be a second {name} from another source: pick another name, or Make it anyway
                and choose which to keep when it installs
              </small>
            </p>
          </div>
        )}
        <div className="make-field top">
          <span>Files</span>
          <div className="make-files">
            {from && <div className="make-from">{from}</div>}
            <ChoiceList
              label="Files"
              multiple
              look="line"
              groupIcon="folder"
              chosen={files.filter((f) => f.chosen && f.takes).map((f) => f.path)}
              onChoose={onToggle}
              rows={files.map((f) => {
                const dir = launcher ? folderOf(f.path) : undefined;
                return {
                  key: f.path,
                  head: f.path.slice(dir ? dir.length + 1 : 0),
                  sub: f.takes ?? f.why ?? `nothing takes ${ext(f.path)}`,
                  icon: "file",
                  title: f.path,
                  disabled: !f.takes,
                  group: dir,
                };
              })}
            />
            {onAddFiles && (
              <Key size="sm" kind="quiet" icon="add" onClick={onAddFiles}>
                Add files…
              </Key>
            )}
          </div>
        </div>
        <div className="make-field top">
          <span>It becomes</span>
          <table className="pp-addons make-becomes">
            <thead>
              <tr>
                <th>For</th>
                <th>Name</th>
                <th>From</th>
              </tr>
            </thead>
            <tbody>
              {becomes.map((b) => (
                <tr key={`${b.goesTo}/${b.name}`}>
                  <td title={b.goesTo}>{b.goesTo}</td>
                  <td className="v name" title={b.name}>
                    {b.name}
                  </td>
                  <td className="v from" title={b.from}>
                    {b.from}
                  </td>
                </tr>
              ))}
              {needs.map((n) => (
                <tr key={n.what}>
                  <td>Needs</td>
                  <td className="v name" title={n.what}>
                    {n.what}
                  </td>
                  <td className="v from" title={n.from}>
                    {n.from}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {unpackaged.length > 0 && (
          <div className="make-taken" role="status">
            <Icon name="warning" />
            <p>
              {unpackaged.map((why) => (
                <b key={why}>{why}</b>
              ))}
            </p>
          </div>
        )}
        <div className="make-field">
          <span>Licence</span>
          <span className="make-licence">
            <Select label="Licence" size="sm" value={licence} options={licences} onChange={onLicence} />
            <small>{licenceHint ?? "models and subsystems CC-BY-4.0, code MIT; free, always"}</small>
          </span>
        </div>
        <div className="make-field top">
          <span>Where</span>
          <div className="make-where" role="radiogroup" aria-label="Where">
            {hub && (
              <label>
                <input type="radio" name="make-where" checked={where === "hub"} onChange={() => onWhere("hub")} />
                <span>
                  <b>
                    In this hub: {hub}/packages/{name || "…"}
                  </b>
                  <small>travels with the hub; everyone who opens it is offered it</small>
                </span>
              </label>
            )}
            <label className={folderWhy ? "off" : undefined}>
              <input
                type="radio"
                name="make-where"
                checked={where === "folder"}
                onChange={() => onWhere("folder")}
                disabled={!!folderWhy}
              />
              <span>
                <b>{folder && !folderWhy ? `${folder}/${name || "…"}` : "In a folder…"}</b>
                <small>{folderWhy ?? "to share as a file or a git repository"}</small>
              </span>
              <Key size="sm" kind="quiet" onClick={onPickFolder} disabled={!!folderWhy}>
                {folder && !folderWhy ? "Change…" : "Choose…"}
              </Key>
            </label>
          </div>
        </div>
        <div className="make-field">
          <span />
          <label className={installWhy ? "make-install off" : "make-install"}>
            <Switch
              label="Install it for me now"
              checked={installNow && !installWhy}
              onChange={onInstallNow}
              disabled={!!installWhy}
            />
            <span>
              Install it for me now
              {installWhy && <small>{installWhy}</small>}
            </span>
          </label>
        </div>
      </div>
    </Dialog>
  );
}

/** The Launcher's files under their folders, in the order they first come: [folder, its files]; "" for the top. */
export function byFolder<T extends { path: string }>(files: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const f of files) groups.set(folderOf(f.path), [...(groups.get(folderOf(f.path)) ?? []), f]);
  return [...groups];
}

const folderOf = (p: string) => {
  const at = p.lastIndexOf("/");
  return at < 0 ? "" : p.slice(0, at);
};

const ext = (p: string) => {
  const m = /(\.[^./]+)$/.exec(p);
  return m ? m[1] : "this file";
};
