// A help id for a kit dialog the app shows (Settings, Connect to a hub, the trash): the dialog inside takes it as its
// `data-help`, so F1 on it opens its page in the app's docs (helpModel.ts helpIdAt, docs/export.md). And the app's docs
// for the kit's own messages: under a DocsScope, a kit toast's Learn more opens its entry in the app's Messages.
import { createContext, useContext, type ReactNode } from "react";
import { helpUrl, type DocsAt } from "./helpModel.ts";

const HelpId = createContext<string | undefined>(undefined);

/** Gives the dialogs under it their help id. */
export function HelpScope({ id, children }: { id: string; children?: ReactNode }) {
  return <HelpId.Provider value={id}>{children}</HelpId.Provider>;
}

/** The help id a HelpScope gives, or none. */
export const useHelpId = () => useContext(HelpId);

const Docs = createContext<DocsAt | undefined>(undefined);

/** Where the app's docs are (its name and the version they are at, "next" for a build that isn't a release): the
 *  toasts under it link a catalogue message (one with `msg`, as kitToast, failedToast and copiedToast make them) to
 *  its page there. The app wraps its window in one, so the kit's messages lead to the app's docs. */
export function DocsScope({ docs, children }: { docs: DocsAt; children?: ReactNode }) {
  return <Docs.Provider value={docs}>{children}</Docs.Provider>;
}

/** The DocsScope's docs, or none. */
export const useDocs = () => useContext(Docs);

/** A toast's Learn more: its own `help`, else its message's page in the DocsScope's docs, else none. */
export function useLearnMore(note: { help?: string; msg?: string }): string | undefined {
  const docs = useDocs();
  return note.help ?? (note.msg && docs ? helpUrl(docs.app, docs.version, note.msg) : undefined);
}
