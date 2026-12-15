// What the Files head shows and what goes in its ⋯ menu (paperboat-ui#381), the same in every app. An app declares its
// actions as data; the kit decides which get a key in the head (the two that make something: New file and New folder)
// and which go in ⋯ (Filter, Collapse all, then the app's own: undo, Trash, Order, the hub's). A filter that is on is
// shown by a mark on ⋯ and a chip under the head. No React here: FilesHead.tsx draws it.
import type { IconName } from "../icons/iconSet.ts";
import { describe } from "../commands/keys.ts";
import type { MenuEntry, MenuItem } from "../menus/Menu.tsx";

/** The actions that get a key in the head, in this order; every other action goes in ⋯. */
export const FILES_SHOWN = ["new-file", "new-folder"] as const;
export type FilesShown = (typeof FILES_SHOWN)[number];

/** The icon of each shown action, unless the app gives its own. */
const SHOWN_ICON: Record<FilesShown, IconName> = { "new-file": "new-file", "new-folder": "new-folder" };

/** A filter on the tree (Malachite's Important files only): `on` while it hides rows, `toggle` flips it. */
export type FilesFilter = { label: string; on: boolean; toggle: () => void };

/** One key in the head. */
export type HeadKey = { id: FilesShown; icon: IconName; name: string; title: string; item: MenuItem };

export type FilesHeadModel = {
  keys: HeadKey[];
  more: MenuEntry[];
  /** ⋯ carries a mark: a filter is on. */
  marked: boolean;
};

const isItem = (e: MenuEntry): e is MenuItem => typeof e === "object" && "id" in e;
const shownId = (e: MenuEntry): e is MenuItem & { id: FilesShown } =>
  isItem(e) && (FILES_SHOWN as readonly string[]).includes(e.id);

/** A shown action's name, with its key in brackets: "New file (Ctrl N)". */
export const keyTitle = (item: Pick<MenuItem, "label" | "shortcut">) =>
  item.shortcut ? `${item.label} (${describe(item.shortcut)})` : item.label;

/** A menu without a separator first, last or twice in a row, and without a group name over nothing. */
export function tidy(entries: MenuEntry[]): MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const e of entries) {
    if (e === "-" && (out.length === 0 || out[out.length - 1] === "-")) continue;
    out.push(e);
  }
  while (out[out.length - 1] === "-") out.pop();
  return out;
}

/**
 * Sorts an app's declared actions into the head's keys and its ⋯ menu. `filter` and `collapseAll` are the kit's own
 * items, first in ⋯ (Filter, then Collapse all); the app's other actions follow in the order it declared them.
 */
export function filesHead(
  actions: readonly MenuEntry[] = [],
  {
    filter,
    collapseAll,
    collapseLabel = "Collapse all",
  }: { filter?: FilesFilter; collapseAll?: () => void; collapseLabel?: string } = {},
): FilesHeadModel {
  const keys = FILES_SHOWN.flatMap((id) => {
    const item = actions.find((e): e is MenuItem => shownId(e) && e.id === id);
    return item
      ? [{ id, icon: item.icon ?? SHOWN_ICON[id], name: item.label, title: keyTitle(item), item } satisfies HeadKey]
      : [];
  });
  const own: MenuEntry[] = [];
  if (filter) own.push({ id: "filter", label: filter.label, icon: "filter", checked: filter.on, run: filter.toggle });
  if (collapseAll) own.push({ id: "collapse-all", label: collapseLabel, icon: "collapse-all", run: collapseAll });
  const rest = actions.filter((e) => !shownId(e));
  // the kit's items, then a line, then the app's own
  const more = tidy([...own, ...(own.length && rest.length ? (["-"] as const) : []), ...rest]);
  return { keys, more, marked: !!filter?.on };
}
