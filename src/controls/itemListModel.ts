// ItemList's rules, without a browser: the rows shown (folded items and all), what a press chooses, the order a drag
// or Alt ↑ ↓ makes, where the pointer would drop and how far each row then moves aside.

/** What the rules need of an item: its id, and the items folded in it. */
export type ItemNode = { id: string; items?: ItemNode[] };

/** A row as shown: its item, how deep (1: the list's own), the row it is folded in, its place among its siblings, and
 *  the index of the list's own item it belongs to. */
export type ItemShown<T> = { item: T; level: number; parent?: string; at: number; of: number; top: number };

/** The rows in order: each item, then what is folded in it while `open` says so. */
export function shownItems<T extends ItemNode>(items: readonly T[], open: (item: T) => boolean): ItemShown<T>[] {
  const out: ItemShown<T>[] = [];
  const walk = (list: readonly T[], level: number, parent: string | undefined, top: number) =>
    list.forEach((item, at) => {
      const own = level === 1 ? at : top;
      out.push({ item, level, parent, at: at + 1, of: list.length, top: own });
      if (item.items && open(item)) walk(item.items as T[], level + 1, item.id, own);
    });
  walk(items, 1, undefined, 0);
  return out;
}

/** Every id that can be chosen, in the list's order: the items with nothing folded in them, shown or not. */
export const itemIds = (items: readonly ItemNode[]): string[] =>
  items.flatMap((i) => (i.items ? itemIds(i.items) : [i.id]));

export type ItemPress = "one" | "toggle" | "range" | "add";

/** What a click asks for: Ctrl (⌘) adds or takes away one, Shift takes a run, both add a run. */
export const pressOf = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): ItemPress => {
  const mod = e.ctrlKey || e.metaKey;
  return e.shiftKey ? (mod ? "add" : "range") : mod ? "toggle" : "one";
};

/** The ids chosen after a press on `id`, and the id the next Shift press runs from. `shown`: the ids on screen that can
 *  be chosen, in order; `all`: every one (itemIds), the order the result is in. "toggle" adds or takes away one,
 *  "range" takes every shown one from the anchor to `id` ("add": beside what is chosen). `single`: one at most. */
export function pressItem({
  shown,
  all,
  chosen,
  anchor,
  id,
  how,
  single = false,
}: {
  shown: readonly string[];
  all: readonly string[];
  chosen: readonly string[];
  anchor: string | undefined;
  id: string;
  how: ItemPress;
  single?: boolean;
}): { chosen: string[]; anchor: string } {
  const inOrder = (ids: Set<string>) => all.filter((x) => ids.has(x));
  if (single) return { chosen: how === "toggle" && chosen.includes(id) ? [] : [id], anchor: id };
  if (how === "one") return { chosen: [id], anchor: id };
  if (how === "toggle") {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    return { chosen: inOrder(next), anchor: id };
  }
  const from = anchor === undefined ? -1 : shown.indexOf(anchor);
  const to = shown.indexOf(id);
  if (from < 0 || to < 0) return { chosen: [id], anchor: id };
  const run = shown.slice(Math.min(from, to), Math.max(from, to) + 1);
  return { chosen: inOrder(new Set(how === "add" ? [...chosen, ...run] : run)), anchor: anchor! };
}

/** `list` with the items of `ids` put together, in their order, before the item now at `to` (0 to `list.length`): what
 *  an app does with ItemList's `onMove`. */
export function moveItems<T>(
  list: readonly T[],
  ids: readonly string[],
  to: number,
  idOf: (item: T) => string = (item) => (item as { id: string }).id,
): T[] {
  const moved = new Set(ids);
  const goes = list.filter((i) => moved.has(idOf(i)));
  const rest = (a: number, b: number) => list.slice(a, b).filter((i) => !moved.has(idOf(i)));
  return [...rest(0, to), ...goes, ...rest(to, list.length)];
}

/** Whether moving `ids` to `to` changes the order. */
export const moves = (order: readonly string[], ids: readonly string[], to: number): boolean =>
  moveItems(order, ids, to, (x) => x).some((id, i) => id !== order[i]);

/** Where Alt ↑ (`dir` -1) or Alt ↓ puts the items of `ids`: one step past the first or the last of them. */
export function stepTo(order: readonly string[], ids: readonly string[], dir: -1 | 1): number {
  const at = order.flatMap((id, i) => (ids.includes(id) ? [i] : []));
  if (!at.length) return 0;
  return dir < 0 ? Math.max(0, at[0] - 1) : Math.min(order.length, at[at.length - 1] + 2);
}

/** A block of rows that moves as one (an item and what is open in it): where it starts and how tall it is. */
export type Block = { top: number; height: number };

/** Where a drag at `y` would put what it holds: before the block at this index, by the blocks' middles. Null while the
 *  pointer is over the block it took hold of (`held`): a drag that ends where it began moves nothing. */
export function dropAt(blocks: readonly Block[], held: number, y: number): number | null {
  const home = blocks[held];
  if (home && y >= home.top && y <= home.top + home.height) return null;
  return blocks.filter((b) => b.top + b.height / 2 < y).length;
}

/** How far each block is drawn from its place during a drag: the dragged ones (`lifted`, indexes in order) stacked
 *  and following the pointer (`dy` from where `held` was taken, kept inside the list), the others making room before
 *  `to` (null: where they are). */
export function dragShifts(
  blocks: readonly Block[],
  lifted: readonly number[],
  held: number,
  to: number | null,
  dy: number,
  gap: number,
): number[] {
  const up = new Set(lifted);
  const shifts = blocks.map(() => 0);
  if (!blocks.length) return shifts;
  if (to !== null) {
    let y = blocks[0].top;
    const order = blocks.map((_, i) => i);
    const rest = (a: number, b: number) => order.slice(a, b).filter((i) => !up.has(i));
    for (const i of [...rest(0, to), ...lifted, ...rest(to, blocks.length)]) {
      shifts[i] = y - blocks[i].top;
      y += blocks[i].height + gap;
    }
  }
  const before = lifted.slice(0, lifted.indexOf(held)).reduce((sum, i) => sum + blocks[i].height + gap, 0);
  const stack = lifted.reduce((sum, i) => sum + blocks[i].height + gap, -gap);
  const last = blocks[blocks.length - 1];
  const start = Math.min(
    Math.max(blocks[held].top - before + dy, blocks[0].top),
    Math.max(blocks[0].top, last.top + last.height - stack),
  );
  let y = start;
  for (const i of lifted) {
    shifts[i] = y - blocks[i].top;
    y += blocks[i].height + gap;
  }
  return shifts;
}

/** A name's first letters, as a picture shows them: two whole characters, an emoji counted as one. */
export const firstLetters = (text: string): string =>
  [...new Intl.Segmenter().segment(text.trim())]
    .slice(0, 2)
    .map((s) => s.segment)
    .join("");
