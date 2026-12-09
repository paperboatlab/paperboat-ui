// Ranked search for a list (paperboat-ui#171): Articula's component library and quick add, Simplicial's block
// library. Where `fuzzy` (the floating search) finds letters in order and marks them, this finds the query whole:
// best when an item's name is it, then starts with it, then has a word starting with it, then contains it; after
// those, items whose other fields contain it, the earlier field first. Case and the query's outer spaces don't count.

/** A field: text, a list of texts (ports, tags) or nothing. */
type Field = string | readonly string[] | null | undefined;

const WORD = /[\s._\-/:]+/;

/** `items` matching `query`, best first; an empty query keeps them all, in order. `fields(item)`: its name first,
 *  then the rest. Items in the same rank keep their order, or `tie`'s; `limit` cuts the list. */
export function rank<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly Field[],
  { limit, tie }: { limit?: number; tie?: (a: T, b: T) => number } = {},
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items.slice(0, limit);
  const score = (item: T) => {
    const [name, ...rest] = fields(item);
    const n = (typeof name === "string" ? name : (name?.join(" ") ?? "")).toLowerCase();
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(WORD).some((w) => w.startsWith(q))) return 2;
    if (n.includes(q)) return 3;
    const at = rest.findIndex((f) =>
      (typeof f === "string" ? [f] : (f ?? [])).some((t) => t.toLowerCase().includes(q)),
    );
    return at < 0 ? -1 : 4 + at;
  };
  return items
    .map((item, i) => ({ item, i, s: score(item) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || (tie ? tie(a.item, b.item) : 0) || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.item);
}
