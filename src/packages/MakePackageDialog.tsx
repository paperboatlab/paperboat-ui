// Make a package (paperboat#259, P7): one dialog for the Launcher (Make a package…) and every app (Make a package from
// these…). It shows what `paperboat package make` will do (each file and what takes it, what it becomes, what it needs)
// and gathers the name, licence, where and whether to install it now; the app runs the command. Paperboat knows no
// file types: what takes a file comes from the app (`package make --dry-run`, each kind's declared `make` endings).
import type { ReactNode } from "react";
import { Dialog } from "../Dialog.tsx";
import { Icon } from "../Icon.tsx";
import { Key } from "../Key.tsx";
import { Select } from "../Select.tsx";
import { Switch } from "../controls.tsx";
import { LICENCES, makeTitle } from "./make.ts";

/** A file to make it from: `takes`, what takes it ("Subsystems"), none when nothing does (greyed, never chosen). */
export type MakeFile = { path: string; takes: string | null; chosen: boolean };
/** One add-on it becomes: where it goes ("Subsystems · Simplicial"), its name, and from which files. */
export type MakeBecomes = { goesTo: string; name: string; from: string };

export function MakePackageDialog({ files, from, onToggle, onAddFiles, name, onName, becomes, needs = [], licence, onLicence, hub, where, onWhere,
  folder, onPickFolder, installNow, onInstallNow, busy, onMake, onClose, launcher }: {
  files: MakeFile[];
  /** Where the files are picked from (the hub chooser and Choose a folder…): the Launcher's; an app passes none. */
  from?: ReactNode;
  onToggle: (path: string) => void;
  /** An app's selection: more files of other kinds. */
  onAddFiles?: () => void;
  name: string;
  onName: (name: string) => void;
  becomes: MakeBecomes[];
  /** "control ^0.3.1", read from a .pss's own toolkits, with where from. */
  needs?: { what: string; from: string }[];
  licence: string;
  onLicence: (licence: string) => void;
  /** The hub the files are in: Where offers it first (packages/<name> there, added to its hub.toml). */
  hub?: string;
  where: "hub" | "folder";
  onWhere: (where: "hub" | "folder") => void;
  /** The folder it goes to otherwise (the last one, remembered by the app). */
  folder?: string;
  onPickFolder: () => void;
  installNow: boolean;
  onInstallNow: (on: boolean) => void;
  busy?: boolean;
  onMake: () => void;
  onClose: () => void;
  /** From the Launcher: the title has no count. */
  launcher?: boolean;
}) {
  const chosen = files.filter((f) => f.chosen && f.takes);
  const nameOk = /^[A-Za-z0-9._-]+$/.test(name);
  const licences = [...new Set([licence, ...LICENCES])].map((l) => ({ value: l, label: l }));
  return (
    <Dialog title={makeTitle(launcher ? 0 : files.filter((f) => f.takes).length)} className="make-package" onClose={onClose} actions={<>
      <span className="make-cmd">paperboat package make · copies the files, never moves them</span>
      <span className="grow" />
      <Key kind="quiet" onClick={onClose}>Cancel</Key>
      <Key kind="primary" icon="package" busy={busy} disabled={!chosen.length || !nameOk || busy || (where === "folder" && !folder)} onClick={onMake}>Make package</Key>
    </>}>
      <div className="make-body">
        <p className="make-lead">{launcher ? "Pick files from a hub or a folder. Each goes to what takes it: the apps and runtimes you have say which files they take."
          : "The files you selected. Add files of other kinds if you like."}</p>
        <label className="make-field"><span>Name</span>
          <input className="make-name" value={name} spellCheck={false} aria-invalid={!nameOk} onChange={(e) => onName(e.target.value)} /></label>
        <p className="make-hint">0.1.0 to start; a change you share later is a new version.</p>
        <div className="make-field top"><span>Files</span>
          <div className="make-files">
            {from && <div className="make-from">{from}</div>}
            {files.map((f) => (
              <label key={f.path} className={`make-file${f.takes ? "" : " none"}`}>
                <input type="checkbox" checked={f.chosen && !!f.takes} disabled={!f.takes} onChange={() => onToggle(f.path)} />
                <Icon name="file" />{f.path}<small>{f.takes ?? `nothing takes ${ext(f.path)}`}</small>
              </label>
            ))}
            {onAddFiles && <Key size="sm" kind="quiet" icon="add" onClick={onAddFiles}>Add files…</Key>}
          </div>
        </div>
        <div className="make-field top"><span>It becomes</span>
          <table className="pp-addons make-becomes">
            <thead><tr><th>Goes to</th><th>Name</th><th>From</th></tr></thead>
            <tbody>
              {becomes.map((b) => <tr key={`${b.goesTo}/${b.name}`}><td>{b.goesTo}</td><td className="v">{b.name}</td><td className="v">{b.from}</td></tr>)}
              {needs.map((n) => <tr key={n.what}><td>Needs</td><td className="v">{n.what}</td><td className="v">{n.from}</td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="make-field"><span>Licence</span>
          <span className="make-licence"><Select label="Licence" size="sm" value={licence} options={licences} onChange={onLicence} />
            <small>models and subsystems CC-BY-4.0, code MIT; free, always</small></span></div>
        <div className="make-field top"><span>Where</span>
          <div className="make-where" role="radiogroup" aria-label="Where">
            {hub && <label><input type="radio" checked={where === "hub"} onChange={() => onWhere("hub")} />
              <span><b>In this hub: {hub}/packages/{name || "…"}</b><small>travels with the hub; everyone who opens it is offered it</small></span></label>}
            <label><input type="radio" checked={where === "folder"} onChange={() => onWhere("folder")} />
              <span><b>{folder ? `${folder}/${name || "…"}` : "In a folder…"}</b><small>to share as a file or a git repository</small></span>
              <Key size="sm" kind="quiet" onClick={onPickFolder}>{folder ? "Change…" : "Choose…"}</Key></label>
          </div>
        </div>
        <div className="make-field"><span /><span className="make-install"><Switch label="Install it for me now" checked={installNow} onChange={onInstallNow} />Install it for me now</span></div>
      </div>
    </Dialog>
  );
}

const ext = (p: string) => { const m = /(\.[^./]+)$/.exec(p); return m ? m[1] : "this file"; };
