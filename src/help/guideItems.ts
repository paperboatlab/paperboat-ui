// Ctrl K's rows for the pages of the app's guide. The app's build reads them from its docs folder (guide-pages.js), so
// they are there with no network and are those of the version that runs. Pure.

import { GUIDE } from "../commands/panel.ts";
import type { SearchItem } from "../commands/Search.tsx";

/** One page of a guide: its path without `.md`, its title, its first sentence and its headings. */
export type GuidePage = { page: string; title: string; says?: string; headings?: readonly string[] };

/** A row for each page, under "Guide", the last heading. */
export const guideItems = (pages: readonly GuidePage[], open: (page: string) => void): SearchItem[] =>
  pages.map((p) => ({
    id: `guide:${p.page}`,
    label: p.title,
    alias: p.headings,
    description: p.says,
    group: GUIDE,
    icon: "book",
    run: () => open(p.page),
  }));
