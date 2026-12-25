import type { GuidePage } from "./help/guideItems.ts";

export type { GuidePage };
/** One note as a page: its title (the first `#`, else its name), its headings and its first sentence. */
export function guidePage(page: string, text: string): GuidePage;
/** The pages in the docs folder `dir`; none when there is no such folder. */
export function guidePages(dir: string): GuidePage[];
