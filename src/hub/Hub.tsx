// The hub in every app (REBRAND "Hub", GUIDELINES §4 "No Malachite, no hub", paperboat#16; mockups in
// agent-docs/rebrand/apps/hub and apps/files): the hub's Settings pane and our picker over
// the workspace's hub. They only draw and report: the app reads the hubs and does what the user picked.
// Shown only once Malachite is installed; each app picks its own hub and can switch at any time.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Dialog } from "../dialogs/Dialog.tsx";
import { DialogSide, DialogWork } from "../dialogs/windowSlots.tsx";
import { Panel } from "../layout/Panel.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key } from "../controls/Key.tsx";
import { Segmented, Switch } from "../controls/controls.tsx";
import { TextField } from "../controls/TextField.tsx";
import { SettingRow, SettingsSection } from "../settings/Settings.tsx";
import { Spinner } from "../icons/Spinner.tsx";
import { FileTree, type FileEntry } from "../files/FileTree.tsx";
import { formatBytes } from "../values/format.ts";
import { shortWhen } from "../values/when.ts";
import { byParent, folderOf, opens, pickable, PLACE_NAMES, saveName, type Hub, type HubPlace } from "./hubModel.ts";
import { FileIcon } from "../icons/FileIcon.tsx";
import { composing } from "../controls/composing.ts";

/** A hub's glyph (the registry's `hub`: a hub, in every app), in ink. */
export function HubMark() {
  return <Icon name="hub" className="hub-mark" />;
}

/** Arrow keys between a list's enabled buttons (a menu, the picker's rows). */
export function arrows(e: KeyboardEvent<HTMLElement>, selector: string) {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)];
  const i = items.indexOf(document.activeElement as HTMLElement);
  items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
}

/** A row to pick in a short dialog (Open asks): a glyph, a name over a line, a fact, a chevron. */
export function PickRow({
  glyph,
  name,
  line,
  fact,
  bad,
  onPick,
  disabled,
  title,
}: {
  glyph: ReactNode;
  name: string;
  line: string;
  fact?: string;
  bad?: boolean;
  onPick: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button type="button" className="hub-pick" disabled={disabled} onClick={onPick} title={title}>
      {glyph}
      <span className="hub-pick-text">
        <b>{name}</b>
        <small>{line}</small>
      </span>
      <em className={bad ? "bad" : ""}>{fact ?? ""}</em>
      <Icon name="chevron-right" />
    </button>
  );
}

/**
 * The open hub as an app's Settings › Hub: its name and folder, Switch hub… and Close hub, and where the hub's own
 * settings are (`HubSettings`, which the Launcher and Malachite draw). The same page in every app: a hint says what
 * this app does with the hub.
 */
export function OpenHubSettings({
  name,
  path,
  shown = path,
  onSwitch,
  onClose,
  switchOff,
  closeOff,
  hints,
}: {
  name: string;
  /** The folder in full, on hover. */
  path: string;
  /** The folder as the person knows it (`~/hubs/tank-lab`), when that isn't `path`. */
  shown?: string;
  /** Switch hub…; left out where no Launcher can draw the Hubs window. */
  onSwitch?: () => void;
  onClose: () => void;
  /** Why Switch hub… is off. */
  switchOff?: string;
  /** Why Close hub is off. */
  closeOff?: string;
  /** Under the three rows: what the app does with the hub, where its folder is, what closing it does. */
  hints?: { name?: ReactNode; folder?: ReactNode; close?: ReactNode };
}) {
  return (
    <div className="hub-settings">
      <SettingsSection title="The hub">
        <SettingRow label="Name" hint={hints?.name}>
          <span className="well">{name}</span>
          {onSwitch && (
            <Key size="sm" disabled={!!switchOff} title={switchOff} onClick={onSwitch}>
              Switch hub…
            </Key>
          )}
        </SettingRow>
        <SettingRow label="Folder" hint={hints?.folder}>
          <span className="well wide" title={path}>
            <Icon name="folder" />
            <span>{`\u200e${shown}`}</span>
          </span>
        </SettingRow>
        <SettingRow label="Close hub" hint={hints?.close}>
          <Key size="sm" disabled={!!closeOff} title={closeOff} onClick={onClose}>
            Close hub
          </Key>
        </SettingRow>
      </SettingsSection>
      <p className="settings-note">
        The hub's own settings (its name, author, history and what it leaves out) are set in the Launcher, or in
        Malachite.
      </p>
    </div>
  );
}

/** `sync`: only when Paperboat itself syncs the hub; a folder another app syncs has no switch. */
export type HubSettingsValues = { author: string; keep: "90d" | "1y" | "always"; ignore: string; sync?: boolean };

/**
 * A hub's Settings pane (the Launcher's Hubs page, Malachite's Settings › Hub): `hub.toml` is never
 * shown as a file; it is set here. `commands` shows the `paperboat hub …` command under each row.
 * For a hub on this computer or a cloud one: a remote hub has no pane here, so the type takes none.
 */
export function HubSettings({
  hub,
  values,
  account,
  commands,
  onSet,
  onRename,
  onMove,
  onRemove,
}: {
  hub: Hub & { place: Exclude<HubPlace, "remote" | "server"> };
  values: HubSettingsValues;
  /** A cloud hub's account ("you@example.com"). */
  account?: string;
  commands?: boolean;
  onSet: <K extends keyof HubSettingsValues>(key: K, value: HubSettingsValues[K]) => void;
  onRename: () => void;
  onMove: () => void;
  onRemove: () => void;
}) {
  const cloud = hub.place !== "local";
  const row = (label: string, hint: string, control: ReactNode, cmd: string) => (
    <div className="set-row">
      <div className="sl">
        <b>{label}</b>
        <small>{hint}</small>
        {commands && <code className="hub-cmd">paperboat {cmd}</code>}
      </div>
      <div className="sctl">{control}</div>
    </div>
  );
  // keyed by the hub: a text typed for one is not written into the next
  const text = (key: "author" | "ignore", label: string, wide = false) => (
    <label className={`well${wide ? " wide" : ""}`}>
      <TextField key={hub.id} aria-label={label} value={values[key]} onDone={(v) => onSet(key, v)} />
    </label>
  );
  return (
    <div className="hub-settings">
      <section className="settings-section">
        <h3>The hub</h3>
        {row(
          "Name",
          "The folder keeps its name; apps show this one",
          <>
            <span className="well">{hub.name}</span>
            <Key size="sm" onClick={onRename}>
              Rename
            </Key>
          </>,
          `hub rename ${hub.name} <name>`,
        )}
        {row(
          "Author",
          "Written on every note, run and version made here",
          text("author", "Author"),
          `hub config ${hub.name} author "${values.author}"`,
        )}
      </section>
      <section className="settings-section">
        <h3>Location</h3>
        {row(
          "Folder",
          cloud
            ? values.sync === undefined
              ? `In ${PLACE_NAMES[hub.place]}: its app on this computer keeps it in sync`
              : `In ${PLACE_NAMES[hub.place]}${account ? `, as ${account}` : ""}`
            : "On this computer",
          <>
            <span className="well wide" title={hub.path}>
              {cloud ? <Icon name="cloud" /> : <Icon name="folder" />}
              <span>{`\u200e${hub.path}`}</span>
            </span>
            <Key size="sm" onClick={onMove}>
              Move…
            </Key>
          </>,
          `hub move ${hub.name} <folder>`,
        )}
        {cloud &&
          values.sync !== undefined &&
          row(
            "Sync",
            hub.sync ? `Now: ${hub.sync.text}` : "",
            <Switch label="Sync" checked={values.sync ?? true} onChange={(on) => onSet("sync", on)} />,
            `hub sync ${hub.name} ${values.sync === false ? "--resume" : "--pause"}`,
          )}
      </section>
      <section className="settings-section">
        <h3>History</h3>
        {row(
          "Keep in Trash",
          "Then it is deleted for good; the versions of your files are all kept",
          <Segmented
            label="Keep in Trash"
            value={values.keep}
            onChange={(v) => onSet("keep", v)}
            options={[
              { value: "90d", label: "90 days" },
              { value: "1y", label: "1 year" },
              { value: "always", label: "Always" },
            ]}
          />,
          `hub config ${hub.name} keep ${values.keep}`,
        )}
        {row(
          "Leave out",
          "Never versioned or synced: scratch files, caches",
          text("ignore", "Leave out", true),
          `hub config ${hub.name} ignore "${values.ignore}"`,
        )}
      </section>
      <section className="settings-section">
        <h3>Remove</h3>
        {row(
          "Remove from the list",
          "Paperboat forgets the hub; the folder and its files stay where they are",
          <Key size="sm" kind="danger" onClick={onRemove}>
            Remove from the list
          </Key>,
          `hub remove ${hub.name}`,
        )}
      </section>
    </div>
  );
}

type PickProps = {
  /** What it opens or saves, in words: "a flow or a station", "the flow". */
  what: string;
  /** The extensions it opens, without the dot: ["psf", "pst"]. Saving uses the first. */
  types: readonly string[];
  /** The workspace's hub: the picker works over it alone (the hub decides the picker). */
  hub: Hub;
  /** The hub's files in tree order (FileTree's entries); `.paperboat/` is left out here. */
  list: () => Promise<readonly FileEntry[]>;
  /** The type filter's first choice, in words ("Scripts"); default the extensions. */
  kinds?: string;
  onClose: () => void;
};

/**
 * File › Open file… in a hub: our picker over the workspace's hub, floating in the centre (never the
 * system's): the app's files or all of them, Find, a preview. `byParent` adds a "By station | Folders"
 * switch: each parent entry with its children under it, the entries whose parent wasn't found under
 * `orphans` (FileEntry `parent`, `warn`).
 */
export function OpenFile(
  props: PickProps & {
    /** What the app adds to the preview of a picked file, above when it was changed and how large it is (the picker
     *  says those itself, for an entry that has `modifiedAt` or `size`). */
    describe?: (entry: FileEntry) => ReactNode;
    byParent?: { label: string; orphans: string };
    onOpen: (path: string) => void;
  },
) {
  return <Pick {...props} mode="open" />;
}

/**
 * File › Save as… in a hub: the same picker choosing a folder and a name. A name that is taken asks to
 * replace it; the old file stays in the hub's history.
 * ponytail: no New folder here yet; the app's file tree makes folders.
 */
export function SaveFile(
  props: PickProps & {
    name: string;
    /** The folder it opens in, from the hub's top ("flows/2026"). Left out, or no longer in the hub: the top. */
    folder?: string;
    onSave: (path: string) => void;
  },
) {
  return <Pick {...props} mode="save" />;
}

/** The picked file's side in Open, the name's in Save as: wider than a window's other sides. */
const PREVIEW = 240;

function Pick({
  mode,
  what,
  types,
  hub,
  list,
  kinds,
  onClose,
  ...rest
}: PickProps & {
  mode: "open" | "save";
  describe?: (entry: FileEntry) => ReactNode;
  byParent?: { label: string; orphans: string };
  onOpen?: (path: string) => void;
  name?: string;
  folder?: string;
  onSave?: (path: string) => void;
}) {
  const save = mode === "save";
  const nest = !save && rest.byParent;
  const [entries, setEntries] = useState<readonly FileEntry[] | null>(null);
  const [failed, setFailed] = useState("");
  const [all, setAll] = useState<"opens" | "all">("opens");
  const [view, setView] = useState<"parent" | "folders">(nest ? "parent" : "folders");
  const [find, setFind] = useState("");
  const [sel, setSel] = useState<FileEntry | null>(null);
  const first = rest.folder ?? "";
  const [folder, setFolder] = useState(first);
  const [name, setName] = useState(rest.name ?? "");

  // read once per hub: an inline `list` (a new function each render) mustn't read it again
  const lister = useRef(list);
  lister.current = list;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another hub has another list
  useEffect(() => {
    let live = true;
    setEntries(null);
    setFailed("");
    setSel(null);
    setFolder(first);
    lister.current().then(
      (e) => {
        if (!live) return;
        setEntries(e);
        if (!first) return;
        const has = (path: string) => e.find((f) => f.path === path);
        if (has(first)?.kind !== "folder") return setFolder("");
        // a file of the offered name in it is the one saving replaces: shown as if it was picked
        setSel(has(`${first}/${saveName(rest.name ?? "", types, (n) => !!has(`${first}/${n}`))}`) ?? null);
      },
      (err: unknown) => live && setFailed(String((err as Error)?.message ?? err)),
    );
    return () => {
      live = false;
    };
  }, [hub.id]);

  const ext = types
    .filter(Boolean)
    .map((t) => `.${t}`)
    .join(" · ");
  const rows = entries ? pickable(entries, types, all === "all", find) : [];
  // saving: the folder of the picked row, and the file name with the app's first type
  const at = (n: string) => (folder ? `${folder}/${n}` : n);
  const there = (n: string) => !!entries?.some((e) => e.path === at(n));
  const fileName = saveName(name, types, there);
  const target = fileName && at(fileName);
  // a folder's name is no file's to replace (a name with no ending may be one)
  const folderName = !!target && !!entries?.some((e) => e.kind === "folder" && e.path === target);
  const taken = !!target && !folderName && there(fileName);
  const ok = save
    ? !!fileName && !folderName && !/[\\/]/.test(name)
    : !!sel && sel.kind === "file" && opens(sel.name, types);
  const done = () => {
    if (!ok) return;
    if (save) rest.onSave?.(target);
    else if (sel) rest.onOpen?.(sel.path);
  };
  const pickRow = (e: FileEntry) => {
    setSel(e);
    if (save) {
      setFolder(folderOf(e.path));
      setName(e.name);
    }
  };
  const where = save ? folder : sel ? folderOf(sel.path) : "";
  const empty = find
    ? "Nothing matches."
    : save
      ? `${hub.name} is empty: it saves at the top.`
      : `No ${ext} files in ${hub.name}.`;

  // Enter does what the window's key says, from the list, its find and the picked file's side
  const onEnter = (e: KeyboardEvent) => {
    const typing = (e.target as HTMLElement).tagName === "INPUT";
    if (e.key === "Enter" && !composing(e) && ok && (!typing || save)) {
      e.preventDefault();
      done();
    }
  };

  return (
    <Dialog
      type="finder"
      title={save ? `Save ${what} as` : `Open ${what}`}
      tags={[ext]}
      className="open-file"
      onClose={onClose}
      mainKey={
        <Key size="sm" kind={save && taken ? "danger" : "primary"} disabled={!ok} onClick={done}>
          {save ? (taken ? "Replace" : "Save") : "Open"}
        </Key>
      }
      foot={
        save &&
        (folderName
          ? `${fileName} is a folder there`
          : taken
            ? `${fileName} is there: saving replaces it (the old one stays in the history)`
            : `Saves into ${hub.name}; Malachite keeps the history`)
      }
    >
      <DialogWork>
        <Panel
          name="Files"
          showName={false}
          fill
          className="open-files"
          head={
            <span className="open-crumb">
              <HubMark />
              <b>{hub.name}</b>
              {` / ${where ? `${where.split("/").join(" / ")} /` : ""}`}
            </span>
          }
          tools={
            // biome-ignore lint/a11y/noStaticElementInteractions: Enter in its find does what the window's key says
            <span className="open-tools" onKeyDown={onEnter}>
              <label className="well find">
                <Icon name="search" />
                <input
                  aria-label="Find a file"
                  placeholder="Find…"
                  value={find}
                  onChange={(e) => setFind(e.target.value)}
                />
              </label>
              {nest ? (
                <Segmented
                  label="Show"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "parent", label: nest.label },
                    { value: "folders", label: "Folders" },
                  ]}
                />
              ) : (
                !save && (
                  <Segmented
                    label="Which files"
                    value={all}
                    onChange={setAll}
                    options={[
                      {
                        value: "opens",
                        label: kinds ?? types.map((t) => `.${t}`).join(" "),
                        hint: "Only what this app opens",
                      },
                      { value: "all", label: "All files" },
                    ]}
                  />
                )
              )}
            </span>
          }
        >
          {/* biome-ignore lint/a11y/noStaticElementInteractions: a double click on a row; Enter does the same */}
          <div className="open-tree" onDoubleClick={done} onKeyDown={onEnter}>
            {failed ? (
              <p className="files-empty bad">
                Can't read {hub.name}: {failed}
              </p>
            ) : !entries ? (
              <p className="files-empty">
                <Spinner size={14} /> Reading {hub.name}
              </p>
            ) : nest && view === "parent" ? (
              <Nested
                entries={entries}
                types={types}
                find={find}
                orphans={nest.orphans}
                active={sel?.path}
                empty={empty}
                onPick={pickRow}
              />
            ) : (
              <FileTree
                entries={
                  save && !find
                    ? pickable(entries, types, true).filter((e) => e.kind === "folder" || opens(e.name, types))
                    : rows
                }
                active={sel?.path ?? (first && folder === first ? first : undefined)}
                rootName={hub.name}
                ariaLabel={`Files in ${hub.name}`}
                menu={() => []}
                labels={{ empty }}
                actions={{
                  onOpen: pickRow,
                  onFolder: save
                    ? (e) => {
                        setFolder(e.path);
                        setSel(null);
                      }
                    : undefined,
                }}
              />
            )}
          </div>
        </Panel>
      </DialogWork>
      {/* Open: the picked file's side comes once there is one, so that the files have the whole width before */}
      {(save || sel) && (
        <DialogSide name={save ? "Name" : "Preview"} width={PREVIEW}>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: Enter in the name does what the window's key says */}
          <div className="open-prev" onKeyDown={onEnter}>
            {save ? (
              <>
                <label className="well save-name">
                  <input aria-label="File name" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                {fileName && fileName !== name.trim() && <small>saves as {fileName}</small>}
                {/[\\/]/.test(name) && (
                  <small className="bad">A name can't hold / or \: pick the folder in the tree</small>
                )}
              </>
            ) : (
              sel && (
                <>
                  <b>{sel.name}</b>
                  {ok && rest.describe?.(sel)}
                  {ok && <FileFacts entry={sel} />}
                  {sel.warn && (
                    <small className="open-warn">
                      <Icon name="warning" />
                      {sel.warn}
                    </small>
                  )}
                  <small>{ok ? `in ${hub.name}/${where}` : `Not ${what}: this opens ${ext} only`}</small>
                </>
              )
            )}
          </div>
        </DialogSide>
      )}
    </Dialog>
  );
}

/** What the Open file… picker says of the picked file, when its entry brings them: when it was changed, and its size.
 *  A moment is written one way in every app: "today 14:02", else "12 Dec 2026 14:02" (the date in the user's locale). */
function FileFacts({ entry: { modifiedAt, size } }: { entry: FileEntry }) {
  const changed = modifiedAt === undefined ? "" : shortWhen(modifiedAt, { word: true, date: "year", time: true });
  if (!changed && size === undefined) return null;
  return (
    <dl className="facts">
      {changed && (
        <>
          <dt>changed</dt>
          <dd>{changed}</dd>
        </>
      )}
      {size !== undefined && (
        <>
          <dt>size</dt>
          <dd>{formatBytes(size)}</dd>
        </>
      )}
    </dl>
  );
}

/** The "By station" view: each parent with its children under it (their folder at the right), then the orphans. */
function Nested({
  entries,
  types,
  find,
  orphans,
  active,
  empty,
  onPick,
}: {
  entries: readonly FileEntry[];
  types: readonly string[];
  find: string;
  orphans: string;
  active?: string;
  empty: string;
  onPick: (e: FileEntry) => void;
}) {
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const g = byParent(entries, types, find);
  const row = (e: FileEntry, depth: number, kids?: number) => {
    const open = !shut.has(e.path);
    const side = [e.badge, folderOf(e.path) && `${folderOf(e.path)}/`].filter(Boolean).join(" · ");
    return (
      <button
        key={e.path}
        type="button"
        role="treeitem"
        aria-selected={e.path === active}
        aria-expanded={kids ? open : undefined}
        className={`file-row${e.path === active ? " on" : ""}`}
        style={{ paddingLeft: 8 + depth * 14 }}
        title={e.path}
        data-path={e.path}
        onClick={() => onPick(e)}
        onKeyDown={(k) => {
          if (kids && (k.key === "ArrowRight" || k.key === "ArrowLeft")) {
            k.preventDefault();
            setShut((s) => {
              const n = new Set(s);
              if (k.key === "ArrowLeft") n.add(e.path);
              else n.delete(e.path);
              return n;
            });
          }
        }}
      >
        {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: a pointer's corner of the row; ← and → on it do the same */}
        <span
          className="caret"
          onClick={
            kids
              ? (c) => {
                  c.stopPropagation();
                  setShut((s) => {
                    const n = new Set(s);
                    if (open) n.add(e.path);
                    else n.delete(e.path);
                    return n;
                  });
                }
              : undefined
          }
        >
          {!!kids && <Icon name={open ? "chevron-down" : "chevron-right"} />}
        </span>
        <span className="file-icon">{e.glyph ?? <FileIcon name={e.name} />}</span>
        <span className="nm">{e.name}</span>
        {e.warn ? (
          <span className="file-warn" title={e.warn}>
            <Icon name="warning" />
            {e.warn}
          </span>
        ) : (
          <span className="k">{side}</span>
        )}
      </button>
    );
  };
  // the rows as drawn, for ↑ ↓ Home End: the focus goes there and picks it, so Enter opens what it is on (FileTree's way)
  const drawn = [
    ...g.parents.flatMap(({ entry, children }) => [entry, ...(shut.has(entry.path) ? [] : children)]),
    ...g.orphans,
  ];
  const go = (k: KeyboardEvent<HTMLElement>) => {
    const to = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[k.key];
    if (to === undefined || k.altKey || k.ctrlKey || k.metaKey || k.shiftKey || !drawn.length) return;
    k.preventDefault();
    const at = drawn.findIndex((e) => e.path === (document.activeElement as HTMLElement | null)?.dataset.path);
    const next = drawn[Math.max(0, Math.min(drawn.length - 1, at < 0 ? (to > 0 ? 0 : drawn.length - 1) : at + to))];
    onPick(next);
    for (const b of k.currentTarget.querySelectorAll<HTMLElement>("[data-path]"))
      if (b.dataset.path === next.path) b.focus();
  };
  return (
    <div className="files-tree" role="tree" aria-label="By parent" onKeyDown={go}>
      {!g.parents.length && !g.orphans.length && <p className="files-empty">{empty}</p>}
      {g.parents.map(({ entry, children }) => [
        row(entry, 0, children.length),
        ...(shut.has(entry.path) ? [] : children.map((c) => row(c, 1))),
      ])}
      {g.orphans.length > 0 && (
        <>
          <div className="files-group" role="presentation">
            {orphans}
          </div>
          {g.orphans.map((e) => row(e, 1))}
        </>
      )}
    </div>
  );
}
