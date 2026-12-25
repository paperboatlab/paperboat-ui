// What the search box lists for what is typed: its items through the one search (searchEngine.ts), with the letters
// of each label to mark and the word that found it. An item whose id is a kit command's has that command's words,
// however the app made it.

import { withKitWords } from "./commandWords.ts";
import {
  indexRows,
  markedInName,
  searchRows,
  type SearchFound,
  type SearchIndex,
  type SearchRow,
} from "./searchEngine.ts";
import type { Found } from "./panel.ts";
import type { SearchItem } from "./Search.tsx";

type ItemRow = SearchRow & { n: number };
const THIS_APP = 3; // SearchRow's `near`

const rowOf = (it: SearchItem, n: number): ItemRow => {
  const { alias, description } = withKitWords(it);
  return { id: it.id, name: it.label, alias, description, can: !it.disabled, near: it.near ?? THIS_APP, n };
};

/** All that the search reads of the items: while this stays the same, so does their index. */
export const itemWords = (items: readonly SearchItem[]): string =>
  JSON.stringify(items.map((it) => [it.id, it.label, it.alias, it.description, !!it.disabled, it.near]));

export const indexItems = (items: readonly SearchItem[]): SearchIndex<ItemRow> => indexRows(items.map(rowOf));

let kept: { words: string; index: SearchIndex<ItemRow> } | undefined;

/** The index of the items, the one of the last search while what it reads of them (`words`, itemWords) is the same:
 *  opened again, a long list is ready at once. */
export function keptIndex(words: string, items: readonly SearchItem[]): SearchIndex<ItemRow> {
  if (kept?.words !== words) kept = { words, index: indexItems(items) };
  return kept.index;
}

/** The word that found a row, when its label doesn't say it: another word of the row, else one of its sentence. */
export function foundWord({ hits, alias }: Pick<SearchFound, "hits" | "alias">): string | undefined {
  const named = new Set(hits.filter((h) => h.where === "name").map((h) => h.typed));
  const unsaid = hits.filter((h) => !named.has(h.typed));
  if (!unsaid.length) return undefined;
  return alias ?? unsaid.find((h) => h.where === "alias")?.alias ?? unsaid[0].word;
}

/** The items found for `query`, best first; with `only`, those of that heading; `kind`, what is picked; `lately`,
 *  how much each was used, by id. `items` are those of the index, or made again with the same words. */
export function findItems(
  index: SearchIndex<ItemRow>,
  items: readonly SearchItem[],
  query: string,
  {
    limit,
    only,
    kind,
    lately,
  }: { limit?: number; only?: string; kind?: string; lately?: ReadonlyMap<string, number> } = {},
): Found[] {
  const keep = only === undefined ? undefined : (row: ItemRow) => items[row.n].group === only;
  const fits = kind === undefined ? undefined : (row: ItemRow) => !!items[row.n].on?.includes(kind);
  const used = lately && ((row: ItemRow) => lately.get(row.id) ?? 0);
  return searchRows(index, query, { limit, keep, fits, used }).map((found) => ({
    it: items[found.row.n],
    at: markedInName(found.row.name, query, found),
    word: foundWord(found),
    weak: found.step === 7,
  }));
}

/** The letters to mark in the label of a row the box lists without searching for it. */
export function marksIn(label: string, query: string): number[] {
  const [found] = searchRows(indexRows([{ id: "", name: label }]), query);
  return found ? markedInName(label, query, found) : [];
}
