// The one file workflow's parts (mockup agent-docs/rebrand/apps/files): the Start page, the bar's
// workspace well and its menu, and the dialogs (Open asks, not a hub, unsaved changes, a typed path).
// They only draw and report: the app's server opens, saves and switches the workspace.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ariaShortcut, describe } from "../commands/commands.ts";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key } from "../controls/Key.tsx";
import { Menu, type MenuEntry } from "../menus/Menu.tsx";
import { SAY_AFTER, SPIN_AFTER, Spinner, useAfter } from "../icons/Spinner.tsx";
import { fileIconFor } from "../icons/fileTypes.ts";
import { arrows, HubMark, PickRow } from "../hub/Hub.tsx";
import { hubStatus, hubWhere, isOpening, type Hub, type Opening } from "../hub/hubModel.ts";
import { windowControls } from "../layout/WindowKeys.tsx";
import { pageZoom } from "../theme/scale.ts";
import {
  baseName,
  hubMenuItems,
  recentFor,
  shell,
  tilde,
  untilde,
  when,
  type RecentEntry,
  type RemoteHubChoice,
  type Workspace,
} from "./workspaceModel.ts";

/** A file's or folder's glyph as the Start page's recent rows and the well draw it: its icon in its type's tone (a `.pst`
 *  is an archive, a `.psf` has the flow's mark). */
export function FileGlyph({ path, kind }: { path: string; kind: "file" | "folder" }) {
  const { icon, tone } = fileIconFor(path, kind);
  return (
    <span className="ws-glyph" style={{ color: `var(--file-${tone})` }}>
      <Icon name={icon} />
    </span>
  );
}

/**
 * The open of a workspace, for `Start`, `WorkspaceWell` and `ConnectHub` (`opening`): `open(what, work)` shows
 * `what` as opening until `work` settles; a second open while one runs does nothing. A failure stays shown
 * (`error`) and is thrown on, for the app's toast; `detail` says what is happening, `clear` ends it.
 */
export function useOpening() {
  const [opening, setOpening] = useState<Opening | null>(null);
  const busy = useRef(false);
  const open = useCallback(async (what: Omit<Opening, "error" | "detail">, work: () => Promise<unknown>) => {
    if (busy.current) return;
    busy.current = true;
    setOpening(what);
    try {
      await work();
      setOpening(null);
    } catch (e) {
      setOpening({ ...what, error: String((e as Error)?.message ?? e) });
      throw e;
    } finally {
      busy.current = false;
    }
  }, []);
  const detail = useCallback((d?: string) => setOpening((o) => (o && !o.error ? { ...o, detail: d } : o)), []);
  const clear = useCallback(() => setOpening(null), []);
  return { opening, open, detail, clear };
}

/** Under an entry that opens, past 2 s: what is happening, and Cancel where the app can stop. */
function OpenMore({ opening, className }: { opening: Opening; className: string }) {
  return opening.detail || opening.onCancel ? (
    <div className={className} role="status">
      {opening.detail && <span>{opening.detail}</span>}
      {opening.onCancel && (
        <Key size="sm" kind="quiet" onClick={opening.onCancel}>
          Cancel
        </Key>
      )}
    </div>
  ) : null;
}

const glyphOf = (e: RecentEntry) =>
  e.kind === "hub" ? <HubMark /> : <FileGlyph path={e.path} kind={e.kind === "folder" ? "folder" : "file"} />;

/**
 * The Start page, in the bay while the app has no workspace: what it can open (one primary: Open folder…;
 * a hub-only app's is Open a hub…), the drop hint, and Recent: Folders, Hubs, Files, newest first.
 */
export function Start({
  app,
  noun,
  nouns,
  about,
  hubs,
  hubOnly,
  recent,
  home,
  now = Date.now() / 1000,
  opening,
  onOpenFolder,
  onOpenFile,
  onNew,
  onConnect,
  onNewHub,
  onRecent,
  onDrop,
}: {
  /** The app's name: "Julix". */
  app: string;
  /** "script" (New script) and "scripts" (what the line under the title says it keeps). */
  noun: string;
  nouns: string;
  /** The line under the title, when the default doesn't fit. */
  about?: string;
  /** Malachite is installed: Connect to a hub…, and the Hubs group. */
  hubs: boolean;
  /** Works in hubs only (Malachite): Open a hub… first, New hub…, then Open folder…. */
  hubOnly?: boolean;
  /** The shared recent list, as read (`recentFor` picks what this app shows). */
  recent: readonly RecentEntry[];
  /** The home folder, shown as ~. */
  home?: string;
  /** Seconds since 1970, for "2 h ago". */
  now?: number;
  /** A workspace on its way (`useOpening`): its entry says so, the other keys wait; a failure is said there. */
  opening?: Opening | null;
  onOpenFolder: () => void;
  onOpenFile: () => void;
  onNew: () => void;
  onConnect?: () => void;
  onNewHub?: () => void;
  onRecent: (entry: RecentEntry) => void;
  /** A folder or a file dropped on the page (a Paperboat window gives its path). Without it, no drop hint. */
  onDrop?: (e: DragEvent) => void;
}) {
  const [over, setOver] = useState(false);
  const shown = recentFor({ version: 1, recent: [...recent] }, app.toLowerCase(), {
    hubs: hubs || !!hubOnly,
    folders: !hubOnly,
  });
  const busy = !!opening && !opening.error,
    slow = useAfter(busy, SPIN_AFTER),
    long = useAfter(busy, SAY_AFTER);
  const listed = [...(hubOnly ? shown.hubs : shown.folders), ...(hubOnly ? [] : shown.hubs), ...shown.files].some((e) =>
    isOpening(opening, e),
  );
  const folderKey = (
    <Key
      key="folder"
      kind={hubOnly ? undefined : "primary"}
      icon="folder-opened"
      shortcut="Ctrl Shift O"
      onClick={onOpenFolder}
      disabled={busy}
      title={hubOnly ? "A plain folder asks: make it a hub, or open a hub" : undefined}
    >
      Open folder…
    </Key>
  );
  const group = (title: string, rows: RecentEntry[], side = "") =>
    rows.length > 0 && (
      <div className="start-group">
        <div className="start-glab">
          {title}
          {side && <span>{side}</span>}
        </div>
        {rows.map((e) => {
          const mine = isOpening(opening, e),
            said = mine && opening && (opening.error ?? (slow ? `Opening ${opening.name}…` : ""));
          return [
            <button
              key={`${e.kind}:${e.path}`}
              type="button"
              className={`start-rec${mine ? " opening" : ""}`}
              title={e.path}
              disabled={busy}
              aria-busy={(mine && busy) || undefined}
              onClick={() => onRecent(e)}
            >
              {mine && slow ? <Spinner size={16} /> : glyphOf(e)}
              <span>
                <b>{baseName(e.path)}</b>
                <small
                  className={mine && opening?.error ? "bad" : undefined}
                  role={mine && opening?.error ? "alert" : undefined}
                >
                  {said || tilde(e.path, home)}
                </small>
              </span>
              <em>{when(e.at, now)}</em>
            </button>,
            mine && long && opening && (
              <OpenMore key={`${e.kind}:${e.path}:more`} opening={opening} className="start-more" />
            ),
          ];
        })}
      </div>
    );
  const none = !shown.folders.length && !shown.hubs.length && !shown.files.length;
  return (
    <div
      className={`start-page${over ? " over" : ""}`}
      onDragOver={
        onDrop &&
        ((e) => {
          e.preventDefault();
          setOver(true);
        })
      }
      onDragLeave={onDrop && (() => setOver(false))}
      onDrop={
        onDrop &&
        ((e) => {
          e.preventDefault();
          setOver(false);
          onDrop(e);
        })
      }
    >
      <div>
        <h2>Open something to work on</h2>
        <p>
          {about ??
            (hubOnly
              ? `${app} works in a hub: your notes, runs, models and data, linked, with their history.`
              : `${app} works in a folder${hubs ? " or a hub" : ""}: its ${nouns} and what they make stay together.`)}
        </p>
        <div className="start-acts">
          {hubOnly && onConnect && (
            <Key kind="primary" onClick={onConnect} disabled={busy}>
              <HubMark />
              Open a hub…
            </Key>
          )}
          {hubOnly && onNewHub && (
            <Key icon="add" onClick={onNewHub} disabled={busy}>
              New hub…
            </Key>
          )}
          {folderKey}
          <Key icon="file" shortcut="Ctrl O" onClick={onOpenFile} disabled={busy}>
            Open file…
          </Key>
          <Key icon="new-file" shortcut="Ctrl N" onClick={onNew} disabled={busy}>
            New {noun}
          </Key>
          {!hubOnly && hubs && onConnect && (
            <Key onClick={onConnect} disabled={busy}>
              <HubMark />
              Connect to a hub…
            </Key>
          )}
        </div>
        {opening && !listed && (opening.error || slow) && (
          <div className={`start-opening${opening.error ? " bad" : ""}`} role={opening.error ? "alert" : "status"}>
            {opening.error ? <Icon name="error" size={16} /> : <Spinner size={16} />}
            <span>
              <b>{opening.error ? `Couldn't open ${opening.name}` : `Opening ${opening.name}…`}</b>
              {opening.error && <small>{opening.error}</small>}
            </span>
          </div>
        )}
        {opening && !listed && long && <OpenMore opening={opening} className="start-more" />}
        {onDrop && <div className="start-drop">or drop a folder or a file here</div>}
      </div>
      <div className="start-recent">
        {none ? (
          <p className="start-none">Nothing opened yet: what you open shows here.</p>
        ) : (
          <>
            {group(hubOnly ? "Hubs" : "Folders", hubOnly ? shown.hubs : shown.folders)}
            {!hubOnly && group("Hubs", shown.hubs, "Malachite")}
            {group("Files", shown.files)}
          </>
        )}
      </div>
    </div>
  );
}

/** What the workspace well's menu entries do, for its key's name; an entry not here (Reveal) goes unnamed. */
const DOES: Record<string, string> = {
  "ws.open": "switch",
  "ws.recent": "switch",
  "ws.newHub": "switch",
  "ws.folder": "switch",
  "ws.connect": "connect",
  "ws.close": "close",
  "ws.signOut": "sign out",
};

/** The Launcher's saved remote hubs, in a local window: read as the well shows, and again as its menu opens. */
function useRemoteHubs(inHub: boolean, open: boolean): readonly RemoteHubChoice[] {
  const [hubs, setHubs] = useState<readonly RemoteHubChoice[]>([]);
  useEffect(() => {
    let on = true;
    if (inHub)
      shell()
        ?.remoteHubs?.()
        .then(
          (h) => on && setHubs(h),
          () => {},
        );
    return () => {
      on = false;
    };
  }, [inHub, open]);
  return hubs;
}

/**
 * The bar's workspace well, after the menu bar: a folder (its icon, name, chevron) or a hub (the hub glyph). Its menu
 * opens, switches, connects and closes; closing goes back to Start. No Disconnect: Close hub
 * and Use a local folder instead… replace it. Reveal needs a Paperboat window (`shell()`). With `onFiles` it is
 * two parts: the glyph and chevron are the menu's key, and the name is Files (Ctrl Shift E): the app's Files panel
 * shown and focused, or the HubFiles flyout (paperboat-ui#129). Without it one control opens the menu. The menu holds
 * what the app can do: an entry shows when its handler is there, so a shared hub's page in a browser, which has no other
 * hub and no local folder, gives only `onSignOut` (Reveal is then greyed: the folder is on another computer). In a local
 * window the Switch hub list has the Launcher's saved remote hubs too; in a remote hub's window the Launcher draws the
 * hub's menu itself (`showHubMenu`), with the same entries (`hubMenuItems`). The menu's key is
 * named after what its menu holds.
 */
export function WorkspaceWell({
  workspace,
  home,
  recent,
  hubs = [],
  opening,
  onOpenFolder,
  onConnect,
  onClose,
  onSwitchHub,
  onNewHub,
  onUseFolder,
  onSignOut,
  onLeave,
  onFiles,
  filesOpen,
  barFold,
}: {
  workspace: Workspace;
  /** In a bar out of room (useBarFit), the well gives up its width at this fold (1 first), down to 72 px, before the
   *  kit's icons only. */
  barFold?: number;
  /** The well's name as Files: show (and focus) the workspace's files. The glyph and chevron are then the menu's key. */
  onFiles?: () => void;
  /** The files it shows are open now (a flyout): the name says so. */
  filesOpen?: boolean;
  /** Another workspace on its way (`useOpening`): the well says so and its menu waits; a failure is said here. */
  opening?: Opening | null;
  home?: string;
  /** Open recent's items (`recentMenu`). */
  recent: MenuEntry[];
  /** The hubs Malachite knows (the current one among them, by `workspace.hub`); none without Malachite. */
  hubs?: readonly Hub[];
  onOpenFolder: () => void;
  /** Connect to a hub… (a folder's menu, when hubs exist). */
  onConnect?: () => void;
  /** Close folder, Close hub. */
  onClose?: () => void;
  onSwitchHub?: (id: string) => void;
  onNewHub?: () => void;
  /** Use a local folder instead… (leave out in a hub-only app). */
  onUseFolder?: () => void;
  /** Sign out of shared hub (a shared hub's page). */
  onSignOut?: () => void;
  /** Before the window goes to a remote hub: ask about unsaved work, then `go`. Without it the window goes at once (a
   *  page that holds unsaved work still asks, with beforeunload). */
  onLeave?: (go: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const busy = !!opening && !opening.error,
    slow = useAfter(busy, SPIN_AFTER),
    long = useAfter(busy, SAY_AFTER);
  useEffect(() => {
    if (busy) setOpen(false);
  }, [busy]);
  // the menu stays in the window: in a narrow bar its key can be near the right end
  useLayoutEffect(() => {
    const menu = open ? trigger.current?.parentElement?.querySelector<HTMLElement>(":scope > .ws-menu") : null;
    if (!menu) return;
    const r = menu.getBoundingClientRect(),
      past = Math.min(r.right - (innerWidth - 8), r.left - 8),
      zoom = (menu as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
    if (past > 0) menu.style.left = `${-past / zoom}px`;
  }, [open]);
  const inHub = workspace.kind === "hub";
  const split = !!onFiles; // two parts: the menu's key, and the name as Files
  const hub = inHub ? hubs.find((h) => h.id === workspace.hub) : undefined;
  const st = hub && hubStatus(hub);
  const sh = shell();
  const remote = useRemoteHubs(inHub, open);
  const openRemote = sh?.openRemoteHub?.bind(sh);
  // a remote hub's window: the Launcher draws the hub's menu, so the page is never given the hubs
  const win = inHub ? windowControls() : undefined;
  const drawnOutside = !!win?.showHubMenu;
  const reveal = sh ? () => sh.reveal(workspace.root) : undefined;
  // a folder's menu: open another, or a hub
  const folder: MenuEntry[][] = [
    [
      { id: "ws.open", label: "Open folder…", shortcut: "Ctrl Shift O", run: onOpenFolder },
      { id: "ws.recent", label: "Open recent", sub: recent, run: () => {} },
    ],
    onConnect && hubs.length ? [{ id: "ws.connect", label: "Connect to a hub…", icon: "hub", run: onConnect }] : [],
    [
      ...(reveal
        ? [{ id: "ws.reveal", label: "Reveal in file manager", icon: "link-external" as const, run: reveal }]
        : []),
      ...(onClose ? [{ id: "ws.close", label: "Close folder", run: onClose }] : []),
    ],
  ];
  const items: MenuEntry[] = inHub
    ? hubMenuItems({
        hubs,
        current: workspace.hub,
        onSwitchHub,
        remote,
        onSwitchRemote:
          onSwitchHub && openRemote ? (id) => (onLeave ?? ((go: () => void) => go()))(() => openRemote(id)) : undefined,
        onNewHub,
        onUseFolder,
        // a shared hub's page in a browser: the folder is there, on the computer that shares it
        reveal: reveal ?? (onSignOut ? "on the host" : undefined),
        onClose,
        onSignOut,
      })
    : folder.filter((g) => g.length).flatMap((g, i): MenuEntry[] => (i ? ["-", ...g] : g));
  const where = inHub
    ? hub
      ? hub.sync
        ? `${hubWhere(hub)} · ${hub.sync.text}`
        : hubWhere(hub)
      : tilde(workspace.root, home)
    : tilde(workspace.root, home);
  const glyph = inHub ? <HubMark /> : <FileGlyph path={workspace.root} kind="folder" />;
  const chevron = <Icon name="chevron-down" size={14} className="chev" />;
  // what the menu's key says it is for, from the entries its menu holds: none that do anything, just the workspace
  const does = [
    ...new Set(
      items.flatMap((e) =>
        typeof e === "object" && "id" in e ? (/^(hub|remote):/.test(e.id) ? "switch" : (DOES[e.id] ?? [])) : [],
      ),
    ),
  ];
  const last = does.pop();
  // a menu the Launcher draws holds more than this page knows of
  const menuFor = drawnOutside ? "switch, close or sign out" : does.length ? `${does.join(", ")} or ${last}` : last;
  const menuName = `${inHub ? "Hub" : "Folder"}: ${workspace.name}${menuFor ? ` · ${menuFor}` : ""}`;
  // an opening on its way, or one that failed: the tooltip says it
  const opened = opening?.error
    ? `Couldn't open ${opening.name}: ${opening.error}`
    : busy
      ? `Opening ${opening!.name}…${opening!.detail ? ` · ${opening!.detail}` : ""}`
      : null;
  const name = busy && slow ? `Opening ${opening!.name}…` : workspace.name;
  // said after "Files" in its name: the opening, its failure or the hub's status (the hub's name is in the menu's key)
  const state = opening?.error ? `couldn't open ${opening.name}` : busy ? slow && name : st?.text;
  const toggleMenu = (e: { detail: number }) => {
    if (busy) return;
    if (!drawnOutside) return setOpen((o) => !o);
    const at = trigger.current!.getBoundingClientRect();
    win!.showHubMenu!({ left: at.left, bottom: at.bottom }, e.detail === 0); // detail 0: from the keyboard
  };
  // Escape or a pick with the focus in the menu: it goes back to the menu's key
  const closeMenu = () => {
    if (document.activeElement?.closest(".ws-menu")) trigger.current?.focus();
    setOpen(false);
  };
  const menu = open && (
    <Menu
      label={inHub ? "Hub" : "Folder"}
      items={items}
      onClose={closeMenu}
      triggerRef={trigger}
      className="ws-menu"
      head={
        <>
          {inHub ? <HubMark size={14} /> : <FileGlyph path={workspace.root} kind="folder" />}
          <span>{where}</span>
        </>
      }
    />
  );
  return (
    <span className="ws-well-wrap" data-bar-fold={barFold}>
      {split && (
        <button
          ref={trigger}
          type="button"
          className="ws-menu-key"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={menuName}
          aria-disabled={busy || undefined}
          title={busy ? opened! : menuName}
          onClick={toggleMenu}
        >
          {glyph}
          {chevron}
        </button>
      )}
      {split && menu}
      <button
        ref={split ? undefined : trigger}
        type="button"
        className={`ws-well${st?.bad || opening?.error ? " bad" : ""}`}
        aria-haspopup={split ? undefined : "menu"}
        aria-expanded={split ? filesOpen : open}
        aria-label={split ? (state ? `Files, ${state}` : "Files") : undefined}
        aria-keyshortcuts={split ? ariaShortcut("Ctrl Shift E") : undefined}
        aria-disabled={(!split && busy) || undefined}
        aria-busy={busy || undefined}
        title={split ? (opened ?? `Files (${describe("Ctrl Shift E")})`) : (opened ?? menuName)}
        onClick={split ? onFiles : toggleMenu}
      >
        {busy && slow ? <Spinner size={14} /> : split ? <Icon name="folder" size={14} className="ws-pic" /> : glyph}
        <span className="nm">{name}</span>
        {opening?.error ? (
          <span className="st" role="alert">
            couldn't open {opening.name}
          </span>
        ) : busy ? null : (
          st && (
            <>
              {st.busy && (
                <span className="app-malachite">
                  <Spinner size={12} />
                </span>
              )}
              <span className="st" title={st.text}>
                {st.text}
              </span>
            </>
          )
        )}
        {!split && chevron}
      </button>
      {long && opening?.onCancel && (
        <Key size="sm" kind="quiet" onClick={opening.onCancel}>
          Cancel
        </Key>
      )}
      {!split && menu}
    </span>
  );
}

/**
 * Open file… outside a hub, with Malachite installed: a local file (the system's dialog, or a typed path
 * in a browser) or Connect to a hub…. Without Malachite, the app goes straight to the local file.
 */
export function AskOpen({
  what,
  types,
  hubs,
  onLocal,
  onConnect,
  onClose,
}: {
  /** "a script", "a flow or a station". */
  what: string;
  /** Extensions without the dot. */
  types: readonly string[];
  /** How many hubs Malachite knows. */
  hubs: number;
  onLocal: () => void;
  onConnect: () => void;
  onClose: () => void;
}) {
  const ext = types.map((t) => `.${t}`).join(" · ");
  return (
    <Dialog
      title={`Open ${what}`}
      tags={[ext]}
      className="ws-ask"
      onClose={onClose}
      actions={
        <>
          <span className="ws-hint">Open asks this only outside a hub</span>
          <span className="grow" />
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
        </>
      }
    >
      <div className="hub-picks" onKeyDown={(e) => arrows(e, ".hub-pick:not(:disabled)")}>
        <PickRow
          glyph={<Icon name="folder" size={20} />}
          name="Open a local file…"
          line={shell() ? "Your system's file dialog" : "Type its path"}
          fact={ext}
          onPick={onLocal}
        />
        <PickRow
          glyph={<HubMark size={20} />}
          name="Connect to a hub…"
          line="Work in a hub: open from it, save into it, Malachite keeps the history"
          fact={hubs === 1 ? "1 hub" : `${hubs} hubs`}
          onPick={onConnect}
        />
      </div>
    </Dialog>
  );
}

/** Malachite works in hubs only: a plain folder asks to become one (the safe choice last). */
export function NotAHub({
  name,
  onMake,
  onOpenHub,
  onClose,
}: {
  name: string;
  onMake: () => void;
  onOpenHub: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={`${name} isn't a hub`}
      wait
      onClose={onClose}
      actions={
        <>
          <Key kind="primary" onClick={onMake}>
            Make it a hub
          </Key>
          <Key onClick={onOpenHub}>Open a hub…</Key>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
        </>
      }
    >
      <p>
        Malachite works in hubs. Make this folder a hub (its files stay where they are, and Malachite keeps their
        history), or open one of your hubs.
      </p>
    </Dialog>
  );
}

/** Unsaved changes, before a file closes (or the folder or hub holding it): Save, Don't save, Cancel last. */
export function Unsaved({
  name,
  closing,
  onSave,
  onDiscard,
  onClose,
}: {
  /** The file's name. */
  name: string;
  /** What is closing, when it isn't the file: "the folder", "the hub", "Julix". */
  closing?: string;
  onSave: () => void;
  onDiscard: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={`Save changes to ${name}?`}
      wait
      onClose={onClose}
      actions={
        <>
          <Key kind="primary" onClick={onSave}>
            Save
          </Key>
          <Key onClick={onDiscard}>Don't save</Key>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
        </>
      }
    >
      <p>{closing ? `Closing ${closing} closes ${name}. ` : ""}Your changes are lost if you don't save them.</p>
    </Dialog>
  );
}

/** A path as typed: absolute (/…, ~/…, C:\…). */
export const isAbsolute = (p: string) => /^(\/|~(\/|$)|[A-Za-z]:[\\/])/.test(p.trim());

/**
 * The browser's fallback for Open folder…, Open a local file… and a save (no Paperboat window, so no system dialog
 * and no real paths): the path, typed. The app's server opens it, or writes there (`save`).
 */
export function TypedPath({
  title,
  what = "folder",
  save = false,
  ok = save ? "Save" : "Open",
  help,
  initial = "",
  onOpen,
  onClose,
}: {
  /** "Open folder", "Open a local file", "Save the figure". */
  title: string;
  what?: "folder" | "file";
  /** Where to save a file, not one to open: its words and its key ("Save", or `ok`). */
  save?: boolean;
  /** The primary key's label: "Open", or "Save" when saving ("Create"…). */
  ok?: string;
  /** Its help id (F1). */
  help?: string;
  initial?: string;
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const [path, setPath] = useState(initial);
  const [tried, setTried] = useState(false);
  const whole = isAbsolute(path);
  const go = () => {
    setTried(true);
    if (whole) onOpen(path.trim());
  };
  const thing = save ? "where to save the file" : `the ${what}'s path`;
  return (
    <Dialog
      title={title}
      className="ws-ask"
      help={help}
      onClose={onClose}
      actions={
        <>
          <Key kind="primary" disabled={!path.trim()} onClick={go}>
            {ok}
          </Key>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
        </>
      }
    >
      <p>
        In a browser the page can't open your system's dialog: type {thing}. In a Paperboat window it opens the dialog
        instead.
      </p>
      <label className={`well ws-path${tried && !whole ? " error" : ""}`}>
        <Icon name={what === "folder" && !save ? "folder" : "file"} size={14} />
        <input
          aria-label={save ? "Where to save, a whole path" : `The ${what}'s path`}
          autoFocus
          spellCheck={false}
          placeholder={
            save ? "~/projects/tank-level/…" : what === "folder" ? "~/projects/tank-level" : "~/projects/tank-level/…"
          }
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              go();
            }
          }}
        />
      </label>
      {tried && !whole && <small className="field-error">A whole path: from / or ~ (C:\ on Windows)</small>}
    </Dialog>
  );
}

/** What `usePickSave`'s `pick` asks: the system's save dialog's suggestion, its types and title, and the typed
 *  fallback's start (`typed`: `name` with the home folder as ~ when not given). */
export type PickSave = {
  /** The suggested file: a name, or a whole path. */
  name?: string;
  /** Extensions without the dot (["png", "svg"]). */
  types?: string[];
  title: string;
  /** The home folder: a typed ~ is it, and the typed path starts with it as ~. */
  home?: string;
  /** The typed path to start from (default `name`, with the home folder as ~). */
  typed?: string;
  /** The typed path's key ("Save"). */
  ok?: string;
  /** The typed path's help id (F1). */
  help?: string;
};

/**
 * Where to save a file (paperboat-ui#280): `pick(o)` is the system's save dialog in a Paperboat window
 * (`shell().pickSave`), else the path typed (`TypedPath` in save mode, ~ as the home folder), or null when cancelled.
 * Put `element` in the tree.
 */
export function usePickSave(): { pick: (o: PickSave) => Promise<string | null>; element: ReactNode } {
  const [asking, setAsking] = useState<{ o: PickSave; done: (p: string | null) => void } | null>(null);
  const pick = useCallback((o: PickSave): Promise<string | null> => {
    const sh = shell();
    if (sh) return sh.pickSave(o.name, o.types, o.title);
    return new Promise((done) => setAsking({ o, done }));
  }, []);
  const element = asking && (
    <TypedPath
      save
      title={asking.o.title}
      ok={asking.o.ok}
      help={asking.o.help}
      initial={asking.o.typed ?? (asking.o.name ? tilde(asking.o.name, asking.o.home) : "")}
      onOpen={(p) => {
        setAsking(null);
        asking.done(untilde(p, asking.o.home));
      }}
      onClose={() => {
        setAsking(null);
        asking.done(null);
      }}
    />
  );
  return { pick, element };
}
