// An app's way into its docs (docs/export.md), from what the app declares: its name, its help ids (panels, pages and
// dialogs, in window order) and its message catalogue. What every app does with them is here, once: the ids by name
// (`HELP.files`), the docs' version it opens, F1 (helpAtFocus), the toasts of its messages with Learn more, and a
// message its server said. The app's own module is data and one call:
//
//   export const { HELP, docsAt, toast, failed, f1Key } = appDocs({ app: "articula", version: __DOCS__, ids: INTERFACE, messages: MESSAGES, keep });
//
// With `reader` (where the app's docs export is, Malachite reader's site export), F1 opens the docs panel
// (reader/DocsPanel.tsx) at the page of the id with the focus, and `panel` is its state for DocsPanel and the Docs key.
import { keyWords } from "../commands/keys.ts";
import { docsPanel, type DocsReader, pageUrl } from "./docsPanelModel.ts";
import { HELP_DOCS, helpAtFocus, helpUrl, type DocsAt, type HelpEntry } from "./helpModel.ts";
import { messageToast, type MessageParams, type MessageSpec } from "../feedback/catalogue.ts";
import { catalogue, type Said } from "../messages-server.js";
import { withDetails } from "../feedback/details.ts";
import type { ToastNews } from "../feedback/toastModel.ts";

type Name<A extends string, T extends string> = T extends `${A}.${string}.${infer N}` ? N : never;

export function appDocs<
  const A extends string,
  const I extends readonly HelpEntry[],
  const M extends readonly MessageSpec[],
>(o: {
  /** The app's name in the docs' URLs (its manifest name). */
  app: A;
  /** The docs' version it opens: a release's own version, else (empty or none) "next"; `setVersion` changes it. */
  version?: string;
  /** Its panels, pages and dialogs (help-ids.json). */
  ids: I;
  /** Its message catalogue (messages.json). */
  messages: M;
  /** Where F1 stays the app's own (a script's text): helpAtFocus's `keep`. */
  keep?: (el: Element) => boolean;
  /** Where its docs export is (`/docs/`, its own server's copy of its docs hub's site export): F1 opens the docs panel.
   *  Left out, F1 opens the docs' page on paperboatlab.org in the browser, as before. */
  reader?: DocsReader;
}) {
  type Id = M[number]["id"];
  let version = o.version || "next";
  // the file keeps "Ctrl", which the docs show; a Mac's toast says ⌘
  const { spec, say } = catalogue(
    o.messages.map((m) => ({
      ...m,
      title: keyWords(m.title),
      ...(m.detail !== undefined ? { detail: keyWords(m.detail) } : {}),
    })),
  );
  const docsAt = (): DocsAt => ({ app: o.app, version });
  const panel = o.reader ? docsPanel(o.reader) : undefined;
  /** A catalogue message as a toast, its words filled in and Learn more on its page. */
  const toast = (id: Id, params: MessageParams = {}): ToastNews => messageToast(spec(id), params, docsAt());
  /** F1 (helpAtFocus): the docs' page of the panel, page or dialog with the focus; else `fallback` (the app's Help).
   *  With `reader`: the docs panel at the id's page, and with no id the panel shown or hidden. */
  const f1 = (fallback: () => void = () => void window.open(home(), "_blank", "noopener")) =>
    helpAtFocus(docsAt(), fallback, o.keep, panel);
  /** The app's docs, their first page, at this version. */
  const home = () => `${HELP_DOCS}${o.app}/${version}/`;
  return {
    /** The ids by their last part: `HELP.files` is "<app>.panel.files". */
    HELP: Object.fromEntries(o.ids.map((e) => [e.id.split(".")[2], e.id])) as {
      [E in I[number] as Name<A, E["id"]>]: E["id"];
    },
    /** The app's docs at this version: what F1, Learn more and the DocsScope around the window use. */
    docsAt,
    /** The version the app learned at run time (Julix: its server's `docs`). */
    setVersion: (v: string | undefined) => {
      version = v || "next";
    },
    /** The docs' page of a help id, at this version. */
    docsUrl: (id: string) => helpUrl(o.app, version, id),
    home,
    /** Opens the app's docs (Help › Docs), in the browser. */
    openDocs: () => void window.open(home(), "_blank", "noopener"),
    /** Opens one page of them (`guides/run/run-code`, a `GuidePage`'s), where F1 opens its pages: the docs panel with
     *  `reader`, else the browser. */
    openPage: (page: string) =>
      panel ? panel.show({ page }) : void window.open(pageUrl(home(), { page }, false), "_blank", "noopener"),
    spec,
    say,
    toast,
    /** A message said elsewhere (the server filled in its words), as a toast with Learn more. */
    news: (s: Said): ToastNews => {
      const m = spec(s.id);
      return {
        ...(m ? messageToast(m, {}, docsAt()) : {}),
        title: s.title,
        ...(s.detail !== undefined ? { detail: s.detail } : {}),
      };
    },
    /** A message the server sent by its id with its words; an id the catalogue lacks (an older or newer server) is the
     *  words alone, as a failure. */
    heard: (id: string, words: string): ToastNews => {
      const m = spec(id);
      return m ? { ...messageToast(m, {}, docsAt()), title: words } : { title: words, state: "failed" };
    },
    /** A failure as a toast of a catalogue message (`{error}`: its words, the first line of several, with Details for
     *  all); Learn more is the server's message when the error carries one (its `help`, and its `msg`), else this one's. */
    failed: (id: Id, e: unknown, params: MessageParams = {}): ToastNews => {
      const err = e as (Error & { help?: string; msg?: string }) | undefined;
      return {
        ...withDetails(err?.message ?? String(e), (error) => toast(id, { ...params, error })),
        ...(err?.help ? { help: err.help, ...(err.msg ? { msg: err.msg } : {}) } : {}),
      };
    },
    f1,
    /** The docs panel's state, for DocsPanel and DocsKey (@paperboatlab/ui/reader); undefined without `reader`. */
    panel,
    /** F1 as a window's keydown listener (F1 alone; Help… from a menu or Ctrl K is the app's Help). */
    f1Key: (fallback?: () => void) => (e: KeyboardEvent) => {
      if (e.key !== "F1" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      f1(fallback);
    },
  };
}
