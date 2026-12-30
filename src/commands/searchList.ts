// What the search box lists for what is typed: its items through the one search (searchEngine.ts), with the letters
// of each label to mark and the word that found it. An item whose id is a kit command's has that command's words,
// however the app made it.

import { withKitWords } from "./commandWords.ts";
import {
  indexingRows,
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

/** An index of items that is made, or being made: a long one takes hundreds of milliseconds, so it is made in slices,
 *  and the page takes keys and draws between them. */
export type IndexJob = {
  readonly words: string;
  /** The index, once it is made. */
  readonly made: SearchIndex<ItemRow> | undefined;
  /** Makes what is left of it now. */
  finish: () => SearchIndex<ItemRow>;
  /** Makes it in slices; `done` is called once it is made, never before this returns. Returns the stop. */
  behind: (done: () => void) => () => void;
};

const SLICE_MS = 8; // half a frame: a key waits no longer than that

// the rows are made in steps too: ten thousand of them are some milliseconds
function* indexingItems(items: readonly SearchItem[]) {
  const rows: ItemRow[] = [];
  for (const [n, item] of items.entries()) {
    if (n && n % 500 === 0) yield;
    rows.push(rowOf(item, n));
  }
  return yield* indexingRows(rows);
}

function indexing(words: string, items: readonly SearchItem[]): IndexJob {
  const steps = indexingItems(items);
  let made: SearchIndex<ItemRow> | undefined;
  const work = (ms: number) => {
    const end = performance.now() + ms;
    while (!made) {
      const step = steps.next();
      if (step.done) made = step.value;
      else if (performance.now() >= end) return;
    }
  };
  work(SLICE_MS); // a short list is made at once
  return {
    words,
    get made() {
      return made;
    },
    finish() {
      work(Infinity);
      return made!;
    },
    behind(done) {
      let timer = setTimeout(function slice() {
        work(SLICE_MS);
        if (made) done();
        else timer = setTimeout(slice);
      });
      return () => clearTimeout(timer);
    },
  };
}

let last: IndexJob | undefined; // the last search's
let ahead: IndexJob | undefined; // of what `indexAhead` was last given

/** The index of the items, the one there is while what it reads of them (`words`, itemWords) is the same: of the last
 *  search, or made ahead. Opened again, a long list is ready at once. */
export function indexJob(words: string, items: readonly SearchItem[]): IndexJob {
  if (ahead?.words === words) return ahead;
  if (last?.words !== words) last = indexing(words, items);
  return last;
}

/** Indexes a search's items as they come, behind the page, so that a long list is ready when the search opens: give it
 *  the items the search will get, each time they change. Returns the stop. */
export function indexAhead(items: readonly SearchItem[]): () => void {
  const words = itemWords(items);
  if (ahead?.words !== words) ahead = last?.words === words ? last : indexing(words, items);
  return ahead.behind(() => {});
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
