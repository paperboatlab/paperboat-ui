// Ctrl K's rows from Paperboat's list, for a page: the list and what follows it (usePaperboatList), its rows (listItems)
// and the window that installs what isn't installed (useInstallOffer). An app says only what it does itself.
import type { ReactNode } from "react";
import { useInstallOffer } from "../offers/InstallOffer.tsx";
import { type ListItemsOptions, listItems, type ListRow } from "./listItems.ts";
import type { SearchItem } from "./Search.tsx";
import { usePaperboatList } from "./usePaperboatList.ts";

export type PaperboatRowsOptions = Omit<ListItemsOptions, "install"> &
  Parameters<typeof useInstallOffer>[0] & {
    /** The list as the app's server gives it (`paperboat list --json`), or the share to a guest; it may fail. */
    read: Parameters<typeof usePaperboatList>[0];
    /** The server's events, as `useEngineNotices` takes them. */
    listen: Parameters<typeof usePaperboatList>[1];
    /** The search is open: there are no rows without. */
    searching: boolean;
  };

export function usePaperboatRows({ read, listen, searching, plan, install, show, ...o }: PaperboatRowsOptions): {
  items: SearchItem[];
  /** The install's window, while one is asked for: the app draws it. */
  offer: ReactNode;
  /** The list itself. */
  rows: ListRow[];
} {
  const { rows, ask } = usePaperboatList(read, listen, searching);
  const offer = useInstallOffer({
    plan,
    install: async (...what) => {
      await install(...what);
      ask(); // also where no paperboatd runs, which would say it
    },
    show,
  });
  return { items: searching ? listItems(rows, { ...o, install: offer.ask }) : [], offer: offer.element, rows };
}
