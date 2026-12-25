// Ctrl K's rows for the single settings: each opens Settings at itself. The words stand beside each setting in the one
// list of them (settingsSchema.ts); an app adds those of a page it draws itself. Pure.

import type { SearchItem } from "../commands/Search.tsx";
import { SETTINGS, type SettingSpec } from "./settingsSchema.ts";

/** A setting to be found: what `SettingSpec` says of it. */
export type FindableSetting = Pick<SettingSpec, "key" | "page" | "label" | "search">;

/** The rows of the settings on `pages`, those the app's Settings has (a guest's has fewer), under "Settings". `open` takes
 *  what `Settings` does as its `page`: "general#keepMinutes". `own`: the settings of the app's own pages that no schema
 *  holds, their rows drawn with the same key (`SettingRow`'s `setting`). */
export const settingItems = (
  pages: readonly { id: string; label: string }[],
  open: (page: string) => void,
  own: readonly FindableSetting[] = [],
): SearchItem[] =>
  pages.flatMap(({ id, label }) =>
    [...(SETTINGS as readonly FindableSetting[]), ...own].flatMap((s) =>
      s.page !== id || !s.search
        ? []
        : {
            id: `setting:${s.key}`,
            label: s.search.label ?? s.label,
            alias: s.search.alias,
            description: s.search.description,
            group: "Settings",
            icon: "a-settings",
            detail: label,
            run: () => open(`${id}#${s.key}`),
          },
    ),
  );
