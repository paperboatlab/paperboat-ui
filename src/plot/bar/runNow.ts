// The row and the bar draw again only when what they show changes, not at each render of their plot. A list's item
// picked from them runs what the plot says now: the function drawn with it may hold settings from before.
import type { MenuEntry, MenuItem } from "../../menus/Menu.tsx";

const isItem = (e: MenuEntry): e is MenuItem => typeof e === "object" && "id" in e;

/** `items` as drawn, each running the item of its id that `now` gives at that moment. */
export const runNow = (items: readonly MenuEntry[], now: () => readonly MenuEntry[] | undefined): MenuEntry[] =>
  items.map((e) =>
    isItem(e)
      ? {
          ...e,
          run: () =>
            now()
              ?.filter(isItem)
              .find((i) => i.id === e.id)
              ?.run(),
        }
      : e,
  );
