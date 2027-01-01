// The one file workflow's parts (mockup agent-docs/rebrand/apps/files): the Start page, the bar's
// workspace well and its menu, and the dialogs (Open asks, not a hub, unsaved changes, a typed path).
// They only draw and report: the app's server opens, saves and switches the workspace.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ariaShortcut, describe } from "../commands/commands.ts";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Key } from "../controls/Key.tsx";
import { Menu, type MenuEntry } from "../menus/Menu.tsx";
import { SAY_AFTER, SPIN_AFTER, Spinner, useAfter } from "../icons/Spinner.tsx";
import { FileIcon } from "../icons/FileIcon.tsx";
import { arrows, HubMark, PickRow } from "../hub/Hub.tsx";
import { hubStatus, hubWhere, isOpening, type Hub, type Opening } from "../hub/hubModel.ts";
import { HubWindow, type HubData } from "../hub/HubWindow.tsx";
import type { HubPeopleState } from "../hub/useHubPeople.ts";
import { hubsWindow, windowControls } from "../layout/WindowKeys.tsx";
import { sharedHubBase } from "./hubView.ts";
import { pageZoom } from "../theme/scale.ts";
import {
  baseName,
  recentFor,
  shell,
  tilde,
  untilde,
  when,
  type RecentEntry,
  type Workspace,
} from "./workspaceModel.ts";
import { composing } from "../controls/composing.ts";

/**
 * The open of a workspace, for `Start` and `WorkspaceWell` (`opening`): `open(what, work)` shows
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
  e.kind === "hub" ? (
    <HubMark />
  ) : (
    <FileIcon name={e.path} kind={e.kind === "folder" ? "folder" : "file"} className="ws-glyph" />
  );

function shownRecent(app: string, recent: readonly RecentEntry[], hubs: boolean, hubOnly?: boolean) {
  const shown = recentFor({ version: 1, recent: [...recent] }, app.toLowerCase(), {
    hubs: hubs || !!hubOnly,
    folders: !hubOnly,
  });
  const isListed = (opening: Opening | null | undefined) =>
    [...(hubOnly ? shown.hubs : shown.folders), ...(hubOnly ? [] : shown.hubs), ...shown.files].some((e) =>
      isOpening(opening, e),
    );
  return { shown, isListed };
}

type StartRowProps = {
  icon: ReactNode;
  name: ReactNode;
  detail: ReactNode;
  title?: string;
  end?: ReactNode;
  disabled?: boolean;
  onClick: () => void;
};

function Row({
  icon,
  name,
  detail,
  title,
  end,
  disabled,
  opening,
  busy,
  bad,
  onClick,
}: StartRowProps & { opening?: boolean; busy?: boolean; bad?: boolean }) {
  return (
    <button
      type="button"
      className={`start-rec${opening ? " opening" : ""}`}
      title={title}
      disabled={disabled}
      aria-busy={busy || undefined}
      onClick={onClick}
    >
      {icon}
      <span>
        <b>{name}</b>
        <small className={bad ? "bad" : undefined} role={bad ? "alert" : undefined}>
          {detail}
        </small>
      </span>
      {end !== undefined && <em>{end}</em>}
    </button>
  );
}

/** One row on a Start page: a recent entry, or an app's own row (such as a station's flows). */
export function StartRow(props: StartRowProps) {
  return <Row {...props} />;
}

/**
 * "Opening…", "Couldn't open…" and Cancel for something being opened that is not in the recent list.
 * The spinner comes after 0.3 s and Cancel after 2 s, as on `Start`.
 */
export function StartOpening({
  app,
  hubs,
  hubOnly,
  recent,
  opening,
}: {
  /** The app's name: "Julix". */
  app: string;
  /** Malachite is installed: the Hubs group is shown. */
  hubs: boolean;
  /** Works in hubs only (Malachite): folders are left out. */
  hubOnly?: boolean;
  /** The shared recent list, as read (`recentFor` picks what this app shows). */
  recent: readonly RecentEntry[];
  /** A workspace on its way (`useOpening`). */
  opening?: Opening | null;
}) {
  const { isListed } = shownRecent(app, recent, hubs, hubOnly);
  const busy = !!opening && !opening.error;
  const slow = useAfter(busy, SPIN_AFTER);
  const long = useAfter(busy, SAY_AFTER);
  if (!opening || isListed(opening)) return null;
  return (
    <>
      {(opening.error || slow) && (
        <div className={`start-opening${opening.error ? " bad" : ""}`} role={opening.error ? "alert" : "status"}>
          {opening.error ? <Icon name="error" /> : <Spinner size={16} />}
          <span>
            <b>{opening.error ? `Couldn't open ${opening.name}` : `Opening ${opening.name}…`}</b>
            {opening.error && <small>{opening.error}</small>}
          </span>
        </div>
      )}
      {long && <OpenMore opening={opening} className="start-more" />}
    </>
  );
}

/**
 * The Recent groups (Folders, Hubs, Files) with headings and lists, or "Nothing opened yet…".
 * An entry being opened shows its spinner after 0.3 s and detail/Cancel under the row after 2 s.
 */
export function StartRecent({
  app,
  hubs,
  hubOnly,
  recent,
  home,
  now = Date.now() / 1000,
  opening,
  onRecent,
}: {
  /** The app's name: "Julix". */
  app: string;
  /** Malachite is installed: the Hubs group is shown. */
  hubs: boolean;
  /** Works in hubs only (Malachite): only hubs and files are shown. */
  hubOnly?: boolean;
  /** The shared recent list, as read (`recentFor` picks what this app shows). */
  recent: readonly RecentEntry[];
  /** The home folder, shown as ~. */
  home?: string;
  /** Seconds since 1970, for "2 h ago". */
  now?: number;
  /** A workspace on its way (`useOpening`): its entry says so, the other rows wait; a failure is said there. */
  opening?: Opening | null;
  onRecent: (entry: RecentEntry) => void;
}) {
  const { shown } = shownRecent(app, recent, hubs, hubOnly);
  const busy = !!opening && !opening.error;
  const slow = useAfter(busy, SPIN_AFTER);
  const long = useAfter(busy, SAY_AFTER);
  const group = (title: string, rows: RecentEntry[]) =>
    rows.length > 0 && (
      <div className="start-group">
        <h3 className="start-glab">{title}</h3>
        <ul className="start-list" aria-label={title}>
          {rows.map((e) => {
            const mine = isOpening(opening, e);
            const said = mine && opening && (opening.error ?? (slow ? `Opening ${opening.name}…` : ""));
            return (
              <li key={`${e.kind}:${e.path}`}>
                <Row
                  icon={mine && slow ? <Spinner size={16} /> : glyphOf(e)}
                  name={baseName(e.path)}
                  detail={said || tilde(e.path, home)}
                  title={e.path}
                  end={when(e.at, now)}
                  disabled={busy}
                  opening={mine}
                  busy={mine && busy}
                  bad={!!(mine && opening?.error)}
                  onClick={() => onRecent(e)}
                />
                {mine && long && opening && <OpenMore opening={opening} className="start-more" />}
              </li>
            );
          })}
        </ul>
      </div>
    );
  const none = !shown.folders.length && !shown.hubs.length && !shown.files.length;
  return none ? (
    <p className="start-none">Nothing opened yet: what you open shows here.</p>
  ) : (
    <>
      {group(hubOnly ? "Hubs" : "Folders", hubOnly ? shown.hubs : shown.folders)}
      {!hubOnly && group("Hubs", shown.hubs)}
      {group("Files", shown.files)}
    </>
  );
}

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
  drops = "a folder or a file",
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
  /** What the drop hint names, for an app that takes less: "a .mo file". */
  drops?: string;
}) {
  const [over, setOver] = useState(false);
  const busy = !!opening && !opening.error;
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
        <StartOpening app={app} hubs={hubs} hubOnly={hubOnly} recent={recent} opening={opening} />
        {onDrop && <div className="start-drop">or drop {drops} here</div>}
      </div>
      <div className="start-recent">
        <StartRecent
          app={app}
          hubs={hubs}
          hubOnly={hubOnly}
          recent={recent}
          home={home}
          now={now}
          opening={opening}
          onRecent={onRecent}
        />
      </div>
    </div>
  );
}

/** What a folder's menu entries do, for its key's name; an entry not here (Reveal) goes unnamed. */
const DOES: Record<string, string> = {
  "ws.open": "switch",
  "ws.recent": "switch",
  "ws.connect": "connect",
  "ws.close": "close",
};

/** The app's unsaved question, for the Launcher to ask before it takes this window to another hub. */
function useLeaveQuestion(onLeave: ((go: () => void) => void) | undefined) {
  const latest = useRef(onLeave);
  latest.current = onLeave;
  const asks = !!onLeave;
  useEffect(() => {
    if (asks) return windowControls()?.onLeave?.((go) => latest.current!(go));
  }, [asks]);
}

/** The app's Close hub, for the Launcher's Hubs window to choose. */
function useCloseHubChoice(onClose: (() => void) | undefined) {
  const latest = useRef(onClose);
  latest.current = onClose;
  const closes = !!onClose;
  useEffect(() => {
    if (closes) return windowControls()?.onCloseHub?.(() => latest.current!());
  }, [closes]);
}

/**
 * The bar's workspace well, after the menu bar: a folder (its icon, name, chevron) or a hub (the hub glyph). A folder's
 * key opens a menu; a hub's opens the Hubs window, the Launcher's in a Paperboat window (`showHubs`, which switches,
 * closes and signs out) and else the page's own of this hub only (HubWindow). Closing goes back to Start. With
 * `onFiles` it is two parts: the glyph is the key, and the name is Files (Ctrl Shift E): the app's Files panel shown
 * and focused, or the HubFiles flyout (paperboat-ui#129). Without it one control does the opening. The window and the
 * menu hold what the app can do: an entry or a key shows when its handler is there. The key is named after what it
 * leads to.
 */
export function WorkspaceWell({
  workspace,
  home,
  recent,
  hubs = [],
  opening,
  onOpenFolder,
  onClose,
  onSignOut,
  hubData,
  people,
  onLeave,
  onFiles,
  filesOpen,
  barFold,
}: {
  workspace: Workspace;
  /** In a bar out of room (useBarFit), the well gives up its width at this fold (1 first), down to 72 px, before the
   *  kit's icons only. */
  barFold?: number;
  /** The well's name as Files: show (and focus) the workspace's files. The glyph is then the key. */
  onFiles?: () => void;
  /** The files it shows are open now (a flyout): the name says so. */
  filesOpen?: boolean;
  /** Another workspace on its way (`useOpening`): the well says so and its key waits; a failure is said here. */
  opening?: Opening | null;
  home?: string;
  /** Open recent's items (`recentMenu`). */
  recent: MenuEntry[];
  /** The hubs the app knows, the current one among them (by `workspace.hub`): where it is and how it stands. */
  hubs?: readonly Hub[];
  onOpenFolder: () => void;
  /** Close folder, Close hub. */
  onClose?: () => void;
  /** Sign out of shared hub (a shared hub's page). */
  onSignOut?: () => void;
  /** What the hub holds, for the page's own hub window (a shared hub's page: its `overview` route). */
  hubData?: () => Promise<HubData>;
  /** The People of a hub on a server (`useHubPeople`), for the page's own hub window. */
  people?: HubPeopleState;
  /** Before the Launcher takes this window to another hub: ask about unsaved work, then `go`. Without it the window
   *  goes at once (a page that holds unsaved work still asks, with beforeunload). */
  onLeave?: (go: () => void) => void;
}) {
  const [open, setOpen] = useState(false); // a folder's menu
  const [shown, setShown] = useState(false); // the page's own hub window
  const trigger = useRef<HTMLButtonElement>(null);
  const busy = !!opening && !opening.error,
    slow = useAfter(busy, SPIN_AFTER),
    long = useAfter(busy, SAY_AFTER);
  useEffect(() => {
    if (busy) {
      setOpen(false);
      setShown(false);
    }
  }, [busy]);
  // `go` may leave the page at once. It runs once the page has drawn what was answered: a warning of unsaved work
  // that is no longer wanted (useUnsavedFiles) is off by then, so the browser doesn't ask "Leave site?" as well
  const [going, setGoing] = useState<{ go: () => void }>();
  useEffect(() => {
    going?.go();
  }, [going]);
  const askLeave = onLeave && ((go: () => void) => onLeave(() => setGoing({ go })));
  useLeaveQuestion(askLeave);
  useCloseHubChoice(workspace.kind === "hub" ? onClose : undefined);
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
  const split = !!onFiles; // two parts: the key, and the name as Files
  const hub = inHub ? hubs.find((h) => h.id === workspace.hub) : undefined;
  const st = hub && hubStatus(hub);
  const sh = shell();
  const showHubs = hubsWindow(workspace.root);
  const reveal = sh ? () => sh.reveal(workspace.root) : undefined;
  // a folder's menu: open another, or a hub
  const folder: MenuEntry[][] = [
    [
      { id: "ws.open", label: "Open folder…", shortcut: "Ctrl Shift O", run: onOpenFolder },
      { id: "ws.recent", label: "Open recent", sub: recent, run: () => {} },
    ],
    showHubs ? [{ id: "ws.connect", label: "Connect to a hub…", icon: "hub", run: showHubs }] : [],
    [
      ...(reveal
        ? [{ id: "ws.reveal", label: "Reveal in file manager", icon: "link-external" as const, run: reveal }]
        : []),
      ...(onClose ? [{ id: "ws.close", label: "Close folder", run: onClose }] : []),
    ],
  ];
  const items: MenuEntry[] = inHub
    ? []
    : folder.filter((g) => g.length).flatMap((g, i): MenuEntry[] => (i ? ["-", ...g] : g));
  const where = hub
    ? hub.sync
      ? `${hubWhere(hub)} · ${hub.sync.text}`
      : hubWhere(hub)
    : inHub && onSignOut
      ? "shared hub" // the page's root is the hub's name
      : tilde(workspace.root, home);
  const glyph = inHub ? <HubMark /> : <FileIcon name={workspace.root} kind="folder" className="ws-glyph" />;
  const chevron = !inHub && <Icon name="chevron-down" className="chev" />;
  // what the key says it leads to; the Launcher's window always lists the hubs and can close this one
  const does = inHub
    ? [showHubs ? "switch" : "", showHubs || onClose ? "close" : "", onSignOut ? "sign out" : ""].filter(Boolean)
    : [...new Set(items.flatMap((e) => (typeof e === "object" && "id" in e ? (DOES[e.id] ?? []) : [])))];
  const last = does.pop();
  const leadsTo = does.length ? `${does.join(", ")} or ${last}` : last;
  const menuName = `${inHub ? "Hub" : "Folder"}: ${workspace.name}${leadsTo ? ` · ${leadsTo}` : ""}`;
  // an opening on its way, or one that failed: the tooltip says it
  const opened = opening?.error
    ? `Couldn't open ${opening.name}: ${opening.error}`
    : busy
      ? `Opening ${opening!.name}…${opening!.detail ? ` · ${opening!.detail}` : ""}`
      : null;
  const name = busy && slow ? `Opening ${opening!.name}…` : workspace.name;
  // said after "Files" in its name: the opening, its failure or the hub's status (the hub's name is in the key's)
  const state = opening?.error ? `couldn't open ${opening.name}` : busy ? slow && name : st?.text;
  const press = () => {
    if (busy) return;
    if (!inHub) setOpen((o) => !o);
    else if (showHubs) showHubs();
    else setShown(true);
  };
  const pops = inHub ? "dialog" : "menu";
  const expanded = inHub ? shown : open;
  // Escape or a pick with the focus in the menu: it goes back to the menu's key
  const closeMenu = () => {
    if (document.activeElement?.closest(".ws-menu")) trigger.current?.focus();
    setOpen(false);
  };
  const menu = open && (
    <Menu
      label="Folder"
      items={items}
      onClose={closeMenu}
      triggerRef={trigger}
      className="ws-menu"
      head={
        <>
          <FileIcon name={workspace.root} kind="folder" className="ws-glyph" />
          <span>{where}</span>
        </>
      }
    />
  );
  // from an app's page in a browser to the hub's own, at the hub's address (a Paperboat window has the Launcher for it)
  const openPage = () => {
    const address = sharedHubBase(window.location.pathname);
    if (!address) return;
    const go = () => window.location.assign(address);
    return () => (askLeave ? askLeave(go) : go());
  };
  // the window closes for what was asked of it
  const then = (run: (() => void) | undefined) =>
    run &&
    (() => {
      setShown(false);
      run();
    });
  return (
    <span className="ws-well-wrap" data-bar-fold={barFold}>
      {split && (
        <button
          ref={trigger}
          type="button"
          className="ws-menu-key"
          aria-haspopup={pops}
          aria-expanded={expanded}
          aria-label={menuName}
          aria-disabled={busy || undefined}
          title={busy ? opened! : menuName}
          onClick={press}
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
        aria-haspopup={split ? undefined : pops}
        aria-expanded={split ? filesOpen : expanded}
        aria-label={split ? (state ? `Files, ${state}` : "Files") : undefined}
        aria-keyshortcuts={split ? ariaShortcut("Ctrl Shift E") : undefined}
        aria-disabled={(!split && busy) || undefined}
        aria-busy={busy || undefined}
        title={split ? (opened ?? `Files (${describe("Ctrl Shift E")})`) : (opened ?? menuName)}
        onClick={split ? onFiles : press}
      >
        {busy && slow ? <Spinner size={14} /> : split ? <Icon name="folder" className="ws-pic" /> : glyph}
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
      {shown &&
        // over the page, not inside the bar it is asked from
        createPortal(
          <HubWindow
            name={workspace.name}
            where={where}
            load={hubData}
            people={people}
            onOpenPage={then(openPage())}
            onCloseHub={then(onClose)}
            onSignOut={then(onSignOut)}
            onClose={() => setShown(false)}
          />,
          document.body,
        )}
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
      type="question"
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
          glyph={<Icon name="folder" />}
          name="Open a local file…"
          line={shell() ? "Your system's file dialog" : "Type its path"}
          fact={ext}
          onPick={onLocal}
        />
        <PickRow
          glyph={<HubMark />}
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
      type="question"
      title={`${name} isn't a hub`}
      wait
      onClose={onClose}
      actions={
        <>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
          <Key onClick={onOpenHub}>Open a hub…</Key>
          <Key kind="primary" onClick={onMake}>
            Make it a hub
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
      type="question"
      title={`Save changes to ${name}?`}
      wait
      onClose={onClose}
      actions={
        <>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
          <Key onClick={onDiscard}>Don't save</Key>
          <Key kind="primary" onClick={onSave}>
            Save
          </Key>
        </>
      }
    >
      <p>{closing ? `Closing ${closing} closes ${name}. ` : ""}Your changes are lost if you don't save them.</p>
    </Dialog>
  );
}

/** A file with unsaved changes that also changed outside the window: which stays. Nothing is written until it is
 *  answered. What each key does with the two is the app's own sentence (`children`). */
export function ChangedOnDisk({
  name,
  help,
  refused,
  drawn,
  onLoad,
  onKeep,
  onNotNow,
  children,
}: {
  /** The file's name. */
  name: string;
  /** Its help id (F1). */
  help?: string;
  /** Why Keep mine, pressed before, wrote nothing. */
  refused?: string;
  /** The unsaved work is a drawing: what stays after a refusal was drawn, not typed. */
  drawn?: boolean;
  onLoad: () => void;
  onKeep: () => void;
  /** Not now or Esc: neither is saved, and the app asks again later. */
  onNotNow: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      type="question"
      help={help}
      title={`${name} changed on disk`}
      wait
      onClose={onNotNow}
      actions={
        <>
          {/* focused: it opens as someone types, and Enter or Space must lose nothing */}
          <Key shortcut="Esc" autoFocus onClick={onNotNow}>
            Not now
          </Key>
          <Key onClick={onLoad}>Load from disk</Key>
          <Key onClick={onKeep}>Keep mine</Key>
        </>
      }
    >
      <p>{children}</p>
      {refused && (
        <p role="alert">
          Yours isn't saved: {refused}. What you {drawn ? "drew" : "typed"} is still here.
        </p>
      )}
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
      type="form"
      title={title}
      className="ws-ask"
      help={help}
      onClose={onClose}
      actions={
        <>
          <Key shortcut="Esc" onClick={onClose}>
            Cancel
          </Key>
          <Key kind="primary" disabled={!path.trim()} onClick={go}>
            {ok}
          </Key>
        </>
      }
    >
      <p>
        In a browser the page can't open your system's dialog: type {thing}. In a Paperboat window it opens the dialog
        instead.
      </p>
      <label className={`well ws-path${tried && !whole ? " error" : ""}`}>
        <Icon name={what === "folder" && !save ? "folder" : "file"} />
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
            if (e.key === "Enter" && !composing(e)) {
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
