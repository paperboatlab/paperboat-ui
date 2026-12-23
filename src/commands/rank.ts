// A library's own find (paperboat-ui#171): Articula's component library and quick add, Simplicial's block library.
// The list through the one search (searchEngine.ts): each item's name, and the rest of its fields as the sentence that
// says what it does.

import { fold, indexRows, searchRows, type SearchFound, type SearchIndex, type SearchRow } from "./searchEngine.ts";

/** A field: text, a list of texts (ports, tags) or nothing. */
type Field = string | readonly string[] | null | undefined;

type ListRow = SearchRow & { i: number };

const text = (field: Field) => (typeof field === "string" ? field : (field?.join(" ") ?? ""));

// the indexes of the last few lists: a key press hands the same items again, often in a new array, and indexing a
// library anew each time would be felt
const KEPT = 4;
const kept = new Map<string, SearchIndex<ListRow>>();

function indexOf(read: readonly (readonly [name: string, rest: string])[]): SearchIndex<ListRow> {
  const words = JSON.stringify(read);
  const index =
    kept.get(words) ?? indexRows(read.map(([name, description], i) => ({ id: `${i}`, name, description, i })));
  kept.delete(words);
  kept.set(words, index); // the last used at the end
  if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return index;
}

/** The rows for `query` among `read`, a list's names and the rest of each item's words: `row.i` says which item.
 *  Rows of one rank go by `tie`, then in the list's order. Every row with all that was typed is there. */
export function findInList(
  read: readonly (readonly [name: string, rest: string])[],
  query: string,
  { limit, tie }: { limit?: number; tie?: (a: number, b: number) => number } = {},
): SearchFound<ListRow>[] {
  const order = (a: ListRow, b: ListRow) => tie?.(a.i, b.i) || a.i - b.i;
  return searchRows(indexOf(read), query, { every: true, limit, tie: order });
}

/** `items` matching `query`, best first; an empty query keeps them all, in order. `fields(item)`: its name first,
 *  then the rest. Items in the same rank keep their order, or `tie`'s; `limit` cuts the list. */
export function rank<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly Field[],
  { limit, tie }: { limit?: number; tie?: (a: T, b: T) => number } = {},
): T[] {
  if (!fold(query)) return items.slice(0, limit);
  const read = items.map((item) => {
    const [name, ...rest] = fields(item);
    return [text(name), rest.map(text).join(" ")] as const;
  });
  const byTie = tie && ((a: number, b: number) => tie(items[a], items[b]));
  return findInList(read, query, { limit, tie: byTie }).map((found) => items[found.row.i]);
}
