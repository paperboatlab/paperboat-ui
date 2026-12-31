// The one hook an app that isn't made to show text takes for a click on a file (with FilePreview.tsx's window): its own
// file opens in the app, another app's shows in the window or goes to that app, as `fileClick` and the setting say.
// It also holds the window's keys and focus: the list that opened it keeps the focus and swaps what it shows.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "../dialogs/dismiss.tsx";
import { useFocusBack } from "../dialogs/focusBack.ts";
import { dialogOpen } from "../dialogs/modal.ts";
import { editorOf } from "../editor/useEditorSettings.ts";
import { useTickets } from "../hooks/useTickets.ts";
import type { PbrClient } from "../pbr/client.ts";
import { openInApp } from "../workspace/MorphView.tsx";
import { fileClick, isPbr, type AppEntry, type ClickMode, type OpenMode } from "../workspace/morph.ts";
import type { ReadFile } from "./FileBody.tsx";
import { FilePreview, onMainView, type Previewed } from "./FilePreview.tsx";
import { kindWords, opensHere } from "./filePreviewModel.ts";
import { composing } from "../controls/composing.ts";

export type FilePreviewOptions = {
  /** `paperboat app list`, all of it: `installed` says which are here, this app's own `opens` what it keeps. */
  apps: readonly AppEntry[];
  /** This app's manifest name. */
  self: string;
  /** The settings every app shares (and the editor's, for the text's look). */
  settings: { otherFiles?: ClickMode; open?: OpenMode; [key: string]: unknown };
  /** Open a file this app opens itself. */
  here: (path: string) => void;
  /** The other app's page for a file (`paperboat app open <app> <workspace> --no-open`, `?open=<file>`). */
  openIn: (app: string, path: string) => Promise<{ url: string }>;
  /** A file of the workspace, read by the app's server. */
  read: ReadFile;
  /** Settle unsaved work before the window leaves for another app; false stays. */
  before?: () => Promise<boolean>;
  /** A `.pbr`'s `origin.app`, from its manifest (`(await pbrHead(urlOf(path)))?.app`). */
  originOf?: (path: string) => Promise<string | undefined>;
  /** How a `.pbr` is read (`pbrClient`), for an app with no view of its own for one: a results file that no other app
   *  takes shows in the window, drawn (ResultsFile.tsx). */
  results?: PbrClient;
  /** The other app didn't open. */
  failed?: (error: unknown, path: string) => void;
};

const STOPS = 'button:not(:disabled), a[href], [tabindex="0"], .cm-content';

export function useFilePreview(options: FilePreviewOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [file, setFile] = useState<Previewed | null>(null);
  const box = useRef<HTMLElement>(null);
  /** What had the focus when a file was asked for: it goes back there. */
  const opener = useRef<HTMLElement | null>(null);
  /** Who wrote the results file whose row took the focus: the press that focused the row clicks it next, and takes this
   *  answer rather than read the file's manifest again. */
  const asked = useRef<{ path: string; origin: Promise<string | undefined> } | null>(null);
  /** A ticket for each file opened and each close: what who wrote a results file says late opens nothing after. */
  const take = useTickets();

  /** Closes the window; a focus that was in it (or nowhere) goes back where it was. After a press on the main view,
   *  so does a focus the press left nowhere. */
  const close = useCallback(
    (why?: "outside" | "escape") => {
      take();
      const back = opener.current;
      const at = document.activeElement;
      if (!at || at === document.body || box.current?.contains(at)) back?.focus();
      if (why === "outside")
        requestAnimationFrame(() => {
          if (document.activeElement === document.body && back?.isConnected) back.focus();
        });
      setFile(null);
    },
    [take],
  );

  const goTo = useCallback((app: AppEntry, path: string) => {
    const { settings, openIn, before, failed } = latest.current;
    void openInApp({ app: app.name, label: app.label, file: path.split(/[\\/]/).pop() }, () => openIn(app.name, path), {
      mode: settings.open,
      before,
      path,
    }).catch((e) => failed?.(e, path));
  }, []);

  const decide = useCallback(
    (path: string, explicit?: boolean, origin?: string): boolean => {
      const { apps, self, settings, here, results } = latest.current;
      const to = fileClick(path, { apps, self, click: settings.otherFiles ?? "preview", explicit, origin });
      const drawn = !!results && isPbr(path);
      if (to.go === "here" && (to.app || to.words || drawn || !opensHere(path, apps, self))) {
        const at = document.activeElement as HTMLElement | null;
        if (!box.current) opener.current = null;
        if (at && at !== document.body && !box.current?.contains(at)) opener.current = at;
        setFile({ path, app: to.app, words: to.words });
        return true;
      }
      close();
      if (to.go === "app") goTo(to.app, path);
      else here(path);
      return false;
    },
    [close, goTo],
  );

  /** A click on a file (`how`: what Switch app… hands on). True: it shows in the window, so a file list stays open. */
  const open = useCallback(
    (path: string, how?: { explicit?: boolean }): boolean => {
      const { originOf, results } = latest.current;
      const focused = asked.current;
      asked.current = null;
      const last = take();
      if (!isPbr(path) || !originOf) return decide(path, how?.explicit);
      const written = focused?.path === path ? focused.origin : originOf(path).catch(() => undefined);
      void written.then((origin) => last() && decide(path, how?.explicit, origin));
      return !!results && !how?.explicit; // who wrote it isn't known yet: the window is where it most often shows
    },
    [decide, take],
  );

  const shown = file !== null;
  useDismiss(box, close, { enabled: shown, over: true, counts: onMainView });
  useFocusBack(shown); // the row it was asked for from may be gone by then

  // asked for from a list, the list keeps the focus; from anywhere else, the window takes it
  useEffect(() => {
    if (shown && !opener.current?.closest('[role="tree"]')) box.current?.focus();
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    // the arrows going through the list: each file that would show here does, without a press
    const onFocus = (e: FocusEvent) => {
      const row = (e.target as Element).closest?.<HTMLElement>('[role="treeitem"][data-path]');
      const tree = opener.current?.closest('[role="tree"]');
      if (!row || row.hasAttribute("aria-expanded") || !tree || row.closest('[role="tree"]') !== tree) return;
      const path = row.dataset.path!;
      const show = (origin?: string) => {
        const { apps, self, settings, results } = latest.current;
        const to = fileClick(path, { apps, self, click: settings.otherFiles ?? "preview", origin });
        const drawn = !!results && isPbr(path);
        if (to.go === "app" || (!to.app && !to.words && !drawn && opensHere(path, apps, self))) return;
        opener.current = row;
        setFile({ path, app: to.app, words: to.words });
      };
      const { originOf, results } = latest.current;
      const last = take();
      if (!results || !originOf || !isPbr(path)) return show();
      const written = originOf(path).catch(() => undefined);
      asked.current = { path, origin: written };
      // the arrows may have gone on, and the window may have been closed
      void written.then((origin) => last() && document.activeElement === row && show(origin));
    };
    // Tab from the list goes into the window, round its keys and back
    const onTab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || composing(e) || e.ctrlKey || e.metaKey || e.altKey || dialogOpen()) return;
      const win = box.current;
      const at = document.activeElement as HTMLElement | null;
      if (!win) return;
      const stops = [...win.querySelectorAll<HTMLElement>(STOPS)];
      let to: HTMLElement | null | undefined;
      if (win.contains(at)) {
        const i = stops.indexOf(at!);
        const next = i < 0 ? (e.shiftKey ? -1 : 0) : i + (e.shiftKey ? -1 : 1);
        to = stops[next] ?? opener.current;
        // nowhere to go back to: round the window's own
        if (!to?.isConnected) to = stops[(next + stops.length) % stops.length];
      } else if (at && at === opener.current && !e.shiftKey) to = stops[0];
      if (!to?.isConnected) return;
      e.preventDefault();
      e.stopPropagation();
      to.focus();
    };
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onTab, true);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onTab, true);
    };
  }, [shown, take]);

  const { read, settings } = options;
  const view =
    typeof document === "undefined"
      ? null
      : createPortal(
          <>
            {/* there before a file is: a screen reader says what the window shows while the focus stays in the list */}
            <div className="pb-preview-said" role="status">
              {file && `Preview: ${file.path.split(/[\\/]/).pop()}, ${kindWords(file.path)}, read only`}
            </div>
            {file && (
              <FilePreview
                file={file}
                read={read}
                editor={editorOf(settings)}
                results={options.results}
                apps={options.apps}
                boxRef={box}
                onClose={() => close()}
                onOpenIn={(app) => {
                  close();
                  goTo(app, file.path);
                }}
              />
            )}
          </>,
          document.body,
        );

  return { open, close: () => close(), path: file?.path ?? null, window: view };
}
