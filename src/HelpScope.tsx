// A help id for a kit dialog the app shows (Settings, Connect to a hub, the trash): the dialog inside takes it as its
// `data-help`, so F1 on it opens its page in the app's docs (help.ts helpIdAt, docs/export.md).
import { createContext, useContext, type ReactNode } from "react";

const HelpId = createContext<string | undefined>(undefined);

/** Gives the dialogs under it their help id. */
export function HelpScope({ id, children }: { id: string; children?: ReactNode }) {
  return <HelpId.Provider value={id}>{children}</HelpId.Provider>;
}

/** The help id a HelpScope gives, or none. */
export const useHelpId = () => useContext(HelpId);
