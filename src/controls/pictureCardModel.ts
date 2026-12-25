// PictureCard's rules, without a browser: which cards a press picks.
import { pressItem, type ItemPress } from "./itemListModel.ts";

/** The cards picked after a press on `id`, in the group's order, and the card the next Shift press runs from. Only
 *  cards of one group are picked together (`group`: the ids of the pressed card's own, as shown), so a press in
 *  another group lets the others go. A plain press picks that card alone; on the only one picked, it puts it away. */
export function pickCard({
  group,
  picked,
  anchor,
  id,
  how,
}: {
  group: readonly string[];
  picked: readonly string[];
  anchor: string | undefined;
  id: string;
  how: ItemPress;
}): { picked: string[]; anchor: string } {
  if (how === "one" && picked.length === 1 && picked[0] === id) return { picked: [], anchor: id };
  const chosen = picked.filter((p) => group.includes(p));
  const next = pressItem({ shown: group, all: group, chosen, anchor, id, how });
  return { picked: next.chosen, anchor: next.anchor };
}
