// What the search box lists for what is typed: its items through the one search (searchEngine.ts), with the letters
// of each label to mark. An item whose id is a kit command's has that command's words, however the app made it.

import { withKitWords } from "./commandWords.ts";
import { indexRows, markedInName, searchRows, type SearchIndex, type SearchRow } from "./searchEngine.ts";
import type { SearchItem } from "./Search.tsx";

type ItemRow = SearchRow & { n: number };

const rowOf = (it: SearchItem, n: number): ItemRow => {
  const { alias, description } = withKitWords(it);
  return { id: it.id, name: it.label, alias, description, can: !it.disabled, n };
};

/** All that the search reads of the items: while this stays the same, so does their index. */
export const itemWords = (items: readonly SearchItem[]): string =>
  JSON.stringify(items.map((it) => [it.id, it.label, it.alias, it.description, !!it.disabled]));

export const indexItems = (items: readonly SearchItem[]): SearchIndex<ItemRow> => indexRows(items.map(rowOf));

/** The items found for `query`, best first. `items` are those of the index, or made again with the same words. */
export function findItems(
  index: SearchIndex<ItemRow>,
  items: readonly SearchItem[],
  query: string,
  limit?: number,
): { it: SearchItem; at: number[] }[] {
  return searchRows(index, query, { limit }).map((found) => ({
    it: items[found.row.n],
    at: markedInName(found.row.name, query, found),
  }));
}

/** The letters to mark in the label of a row the box lists without searching for it. */
export function marksIn(label: string, query: string): number[] {
  const [found] = searchRows(indexRows([{ id: "", name: label }]), query);
  return found ? markedInName(label, query, found) : [];
}
