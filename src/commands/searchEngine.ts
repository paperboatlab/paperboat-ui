// The one search: an index over rows, the rows for what is typed, and their order. Pure: no import from the page, and
// it names no app, package or runtime; each brings its own rows.
//
// Each typed word is looked for as the same word, a beginning, the same stem and a shared word (sharedWords.ts); one
// that reaches no name and no other word this way is looked for with one slip too. A row then ranks by the first of
// seven steps it fits:
//   1 its name is what was typed       5 another word starts with it, or it is the initials of the name's words
//   2 another word is what was typed   6 all words are in its name and other words together
//   3 its name starts with it          7 enough of it is there, a rare word weighing more than a common one
//   4 all words are in its name
// Accents and case don't count.

import { SHARED_WORDS } from "./sharedWords.ts";

/** One thing that can be found. */
export type SearchRow = {
  /** A name that never changes; it also settles the order of two rows that are otherwise alike. */
  id: string;
  /** What a person reads. */
  name: string;
  /** Other words people use for it: the first 8 count, each to 24 letters, so that no row can take over. A result
   *  says the whole of the one it was found by. */
  alias?: readonly string[];
  /** One sentence that says what it does. */
  description?: string;
  /** False: it can't run now. It stays where it fits, after those of its rank that can. */
  can?: boolean;
  /** Higher: nearer (3 this app, 2 this hub, 1 installed, 0 not installed). */
  near?: number;
};

export type SearchStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** A typed word found in a row: the row's word, how it was found and where it stands. */
export type SearchHit = {
  typed: string;
  word: string;
  /** "initials": what was typed is the first letters of `word`, several words of the name in a row. */
  how: "same" | "starts" | "stem" | "shared" | "slip" | "initials";
  where: "name" | "alias" | "description";
  /** The other word it stands in, when `where` is "alias". */
  alias?: string;
};

export type SearchFound<R extends SearchRow = SearchRow> = {
  row: R;
  step: SearchStep;
  /** How much of what was typed is in the row, 0 to 1, in steps of 0.05. */
  score: number;
  /** Every typed word was found somewhere in the row. */
  whole: boolean;
  hits: SearchHit[];
  /** The other word that is what was typed (step 2) or starts with it (step 5). */
  alias?: string;
};

type How = Exclude<SearchHit["how"], "initials">;
type Where = SearchHit["where"];

// how good a word of a row is for a typed word, and how much the place it stands in counts
const HOW: Record<How, number> = { same: 1, starts: 0.95, stem: 0.85, shared: 0.65, slip: 0.6 };
const WHERE: Record<Where, number> = { name: 1, alias: 0.95, description: 0.55 };
const PLACES: readonly Where[] = ["name", "alias", "description"];
const ALIASES = 8;
const ALIAS_LENGTH = 24;

const SMALL = new Set(
  "a an the my me to of in on at by for with from and or is it its this that how do does i so as be".split(" "),
);

/** Text as the search compares it: no case, no accents, no ellipsis, one space between words. */
export const fold = (text: string): string =>
  text
    .replace(/…|\.{3}/g, "") // before NFKD, which spells "…" as three dots
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "") // the accents of Latin, Greek and Cyrillic; other scripts' marks are letters' own
    .replace(/ς/g, "σ")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();

// A word: letters with their marks, digits, and the signs another word may be made of (+, <=). In a script written
// without spaces each sign is a word, so any part of a name is found.
const UNSPACED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}";
const WORD = new RegExp(`[${UNSPACED}]|(?:(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}+*#%<>=^])+`, "gu");
const split = (folded: string): string[] => folded.match(WORD) ?? [];
const FIRST_WORD = new RegExp(WORD.source, "u"); // where only it is wanted, of ten thousand names at one letter

// where a name written in one piece has words of its own: VariableResistor, XMLParser, data2024
const HUMPS = /(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Lu})(?=\p{Lu}\p{Ll})|(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/u;

/** A word of a name and the letters of the name it is. `piece`: not a word that has words of its own. */
type NameWord = { text: string; start: number; end: number; piece: boolean };

/** A name's words: a word in one piece, then its own words. */
function nameWords(name: string): NameWord[] {
  const out: NameWord[] = [];
  const add = (letters: string, start: number, piece: boolean) => {
    for (const text of split(fold(letters))) out.push({ text, start, end: start + letters.length, piece });
  };
  for (const m of name.matchAll(WORD)) {
    const parts = m[0].split(HUMPS);
    add(m[0], m.index, parts.length < 2);
    if (parts.length < 2) continue;
    let at = m.index;
    for (const part of parts) {
      add(part, at, true);
      at += part.length;
    }
  }
  return out;
}

// what may be initials: one word of two to five letters or digits
const INITIALS = /^[\p{L}\p{N}]{2,5}$/u;

/** The words of a name that `letters` are the first letters of: in a row from the first word on, a small word taken or
 *  left out. Undefined when they are not. */
function initialled(words: readonly NameWord[], letters: readonly string[], w = 0, k = 0): NameWord[] | undefined {
  if (k === letters.length) return [];
  const word = words[w];
  if (!word) return undefined;
  if (word.text.startsWith(letters[k])) {
    const rest = initialled(words, letters, w + 1, k + 1);
    if (rest) return [word, ...rest];
  }
  return SMALL.has(word.text) ? initialled(words, letters, w + 1, k) : undefined;
}

/** The words of a text without the small ones that stand alone: "a" of "a.psf" or "flange_a" is a word. */
const meantWords = (folded: string): string[] =>
  folded.split(" ").flatMap((chunk) => {
    const w = split(chunk);
    return w.length === 1 && SMALL.has(w[0]) ? [] : w;
  });

/** The words of what was typed; all of them small: kept. */
function typedWords(q: string): string[] {
  const meant = meantWords(q);
  return [...new Set(meant.length ? meant : split(q))];
}

const KIN = new Map<string, string[]>();
for (const group of SHARED_WORDS)
  for (const w of group) KIN.set(w, [...(KIN.get(w) ?? []), ...group.filter((other) => other !== w)]);

/** How many letters two words share from the start. */
const common = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

/** One letter wrong, missing, extra, or two swapped, from four letters on; the first letter right. */
function slip(a: string, b: string): boolean {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  const i = common(a, b);
  const rest = (x: number, y: number) => a.slice(i + x) === b.slice(i + y);
  return i > 0 && (rest(1, 1) || rest(0, 1) || rest(1, 0) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(2, 2)));
}

type Posting = { row: number; name: boolean; alias: number; description: boolean };
type Phrase = { text: string; row: number };
type Entry<R> = {
  index: number;
  row: R;
  name: string;
  alias: { text: string; folded: string }[];
  /** The name's words, as initials are taken from them. */
  pieces: NameWord[];
};

/** The words of all rows, so that a key press need not read them all. */
export type SearchIndex<R extends SearchRow = SearchRow> = {
  entries: Entry<R>[];
  terms: string[];
  postings: Map<string, Posting[]>;
  names: Phrase[];
  aliases: Phrase[];
  /** By a letter, the rows whose initials may begin with it. */
  initials: Map<string, number[]>;
};

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const itself = (term: string) => term;
const textOf = (p: Phrase) => p.text;

/** The items of a sorted list that start with `prefix`. */
function starting<T>(list: readonly T[], prefix: string, text: (item: T) => string): T[] {
  let from = 0;
  let to = list.length;
  while (from < to) {
    const mid = (from + to) >> 1;
    if (text(list[mid]) < prefix) from = mid + 1;
    else to = mid;
  }
  while (to < list.length && text(list[to]).startsWith(prefix)) to++;
  return list.slice(from, to);
}

const STEP_ROWS = 32; // about a millisecond of them

/** `indexRows` in steps, for a long list: it yields every few rows, so that a page can take a key and draw between two
 *  of them. */
export function* indexingRows<R extends SearchRow>(rows: readonly R[]): Generator<void, SearchIndex<R>> {
  const postings = new Map<string, Posting[]>();
  const names: Phrase[] = [];
  const aliases: Phrase[] = [];
  const initials = new Map<string, number[]>();
  const entries: Entry<R>[] = [];
  for (const [i, row] of rows.entries()) {
    if (i && i % STEP_ROWS === 0) yield;
    const mine = new Map<string, Posting>();
    const at = (term: string) => {
      let p = mine.get(term);
      if (!p) mine.set(term, (p = { row: i, name: false, alias: -1, description: false }));
      return p;
    };
    const name = fold(row.name);
    names.push({ text: name, row: i });
    const words = nameWords(row.name);
    for (const w of words) at(w.text).name = true;
    const pieces = words.filter((w) => w.piece);
    // the first word's letter, and the next one's too while the words before are small ones, which may be left out
    const letters = new Set<string>();
    for (const w of pieces) {
      letters.add(String.fromCodePoint(w.text.codePointAt(0)!));
      if (!SMALL.has(w.text)) break;
    }
    for (const letter of letters) {
      const list = initials.get(letter);
      if (list) list.push(i);
      else initials.set(letter, [i]);
    }
    const alias = (row.alias ?? []).slice(0, ALIASES).map((a) => {
      const counts = [...a].slice(0, ALIAS_LENGTH).join("");
      return { text: a.trim(), folded: fold(counts) }; // found by these letters, shown whole
    });
    alias.forEach((a, k) => {
      if (!a.folded) return;
      aliases.push({ text: a.folded, row: i });
      for (const w of split(a.folded)) {
        const p = at(w);
        if (p.alias < 0) p.alias = k;
      }
    });
    for (const w of meantWords(fold(row.description ?? ""))) at(w).description = true;
    for (const [term, p] of mine) {
      const list = postings.get(term);
      if (list) list.push(p);
      else postings.set(term, [p]);
    }
    entries.push({ index: i, row, name, alias, pieces });
  }
  // each of the sorts is a step of its own: over ten thousand rows one takes a few milliseconds
  const byText = (a: Phrase, b: Phrase) => compare(a.text, b.text);
  yield;
  const terms = [...postings.keys()].sort();
  yield;
  names.sort(byText);
  yield;
  aliases.sort(byText);
  return { entries, terms, postings, names, aliases, initials };
}

export function indexRows<R extends SearchRow>(rows: readonly R[]): SearchIndex<R> {
  const steps = indexingRows(rows);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

type Place = { word: string; how: How; alias?: number };
type Reached = Partial<Record<Where, Place>>;

/** The rows one typed word reaches, with the best way it reached each place. `alone`: the query is this one letter. */
function reach(ix: SearchIndex, w: string, last: boolean, alone: boolean): Map<number, Reached> {
  const got = new Map<number, Reached>();
  const put = (row: number, where: Where, word: string, how: How, alias?: number) => {
    let r = got.get(row);
    if (!r) got.set(row, (r = {}));
    const had = r[where];
    if (!had || HOW[how] > HOW[had.how]) r[where] = { word, how, alias };
  };
  const take = (term: string, how: How, sentences = true) => {
    for (const p of ix.postings.get(term) ?? []) {
      if (p.name) put(p.row, "name", term, how);
      if (p.alias >= 0) put(p.row, "alias", term, how, p.alias);
      if (sentences && p.description) put(p.row, "description", term, how);
    }
  };
  const begins = (prefix: string) => starting(ix.terms, prefix, itself);
  if (w.length === 1) {
    // one letter typed alone finds the word it is and the names it starts, and reads no sentence; after other words it
    // may also be the start of the next one
    take(w, "same", !alone);
    if (alone)
      for (const n of starting(ix.names, w, textOf)) put(n.row, "name", n.text.match(FIRST_WORD)?.[0] ?? w, "starts");
    else if (last) for (const term of begins(w)) take(term, term === w ? "same" : "starts", false);
    return got;
  }
  for (const term of begins(w)) take(term, term === w ? "same" : "starts");
  if (w.length >= 5)
    for (const term of begins(w.slice(0, 5)))
      if (!term.startsWith(w) && common(term, w) / Math.max(term.length, w.length) >= 0.65) take(term, "stem");
  // the typed word in the plural: "gains" for Gain
  for (const one of [w.replace(/s$/, ""), w.replace(/es$/, "")])
    if (one !== w && one.length >= 3 && ix.postings.has(one)) take(one, "stem");
  for (const k of KIN.get(w) ?? [])
    for (const term of begins(k))
      if (term === k || (k.length >= 4 && term.length - k.length <= 3)) take(term, "shared");
  // one slip, when no name and no other word is reached: a sentence that holds the odd word hides no row's name
  if (w.length >= 4 && ![...got.values()].some((r) => r.name || r.alias))
    for (const term of begins(w[0]))
      if (slip(w, term) || (w.length > 4 && term.length > w.length + 1 && slip(w, term.slice(0, w.length))))
        take(term, "slip");
  return got;
}

/** Two ids that are paths, in their tree's order: what stands in a folder or package itself before what stands in one
 *  inside it (`Joints.Revolute` before `Joints.Constraints.Revolute`); else the alphabet. */
const byPath = (a: string, b: string) => {
  const [one, two] = [a.split(/[./]/), b.split(/[./]/)];
  const at = one.findIndex((part, i) => part !== two[i]);
  const deeper = (path: string[]) => Number(path.length - 1 > at);
  return deeper(one) - deeper(two) || compare(a, b);
};

/** What the order asks of a row at each search, so that the index stays while the pick and the uses change: whether it
 *  is made for what is picked, and how much it was used lately. */
type Now<R> = { fits?: (row: R) => boolean; used?: (row: R) => number };

/** Among rows of one rank: what can run, what is made for what is picked, the nearer, the more used, the shorter name,
 *  the alphabet, the id. Whatever was loaded first, the same order. */
const order = <R extends SearchRow>(a: Entry<R>, b: Entry<R>, { fits, used }: Now<R>) =>
  Number(a.row.can === false) - Number(b.row.can === false) ||
  (fits ? Number(fits(b.row)) - Number(fits(a.row)) : 0) ||
  (b.row.near ?? 0) - (a.row.near ?? 0) ||
  (used ? used(b.row) - used(a.row) : 0) ||
  a.row.name.length - b.row.name.length ||
  compare(a.name, b.name) ||
  byPath(a.row.id, b.row.id);

/**
 * The rows for what is typed, best first; nothing typed gives none. Rows that only have enough of it (step 7) are few:
 * two beside better ones, and only with half of it or more; eight when there is nothing better.
 *
 * `every`: a list being filtered keeps each row that has every typed word, however weak. `tie` orders rows of one rank
 * in place of the usual order. `keep`: only the rows it says, as if the others were not there. `fits`
 * and `used`: see `Now`.
 */
export function searchRows<R extends SearchRow>(
  ix: SearchIndex<R>,
  query: string,
  {
    limit,
    every,
    tie,
    keep,
    fits,
    used,
  }: Now<R> & {
    limit?: number;
    every?: boolean;
    tie?: (a: R, b: R) => number;
    keep?: (row: R) => boolean;
  } = {},
): SearchFound<R>[] {
  const q = fold(query);
  if (!q) return [];
  const typed = typedWords(q);
  const reached = typed.map((w, i) => reach(ix, w, i === typed.length - 1, q.length === 1));
  // a rare word says more than a common one
  const weight = reached.map((r) => Math.log(1 + ix.entries.length / Math.max(1, r.size)));
  const total = weight.reduce((a, b) => a + b, 0) || 1;
  const rows = new Set<number>();
  for (const r of reached) for (const row of r.keys()) rows.add(row);
  // a name or another word typed or begun is found even when its words aren't ("+", "to w")
  for (const n of starting(ix.names, q, textOf)) rows.add(n.row);
  for (const a of starting(ix.aliases, q, textOf)) if (q.length > 1 || a.text === q) rows.add(a.row);
  // and one whose initials are typed: the letters as typed, no slip and no shared word
  const byInitials = new Map<number, NameWord[]>();
  if (INITIALS.test(q)) {
    const letters = [...q];
    for (const i of ix.initials.get(letters[0]) ?? []) {
      const words = initialled(ix.entries[i].pieces, letters);
      if (!words) continue;
      byInitials.set(i, words);
      rows.add(i);
    }
  }

  // every row reached is ranked; only those returned are written out
  type Ranked = {
    at: Entry<R>;
    step: SearchStep;
    score: number;
    whole: boolean;
    other?: string;
    initials?: NameWord[];
  };
  const ranked: Ranked[] = [];
  const best = (p: Reached) => {
    let v = 0;
    for (const where of PLACES) v = Math.max(v, p[where] ? HOW[p[where].how] * WHERE[where] : 0);
    return v;
  };
  for (const i of rows) {
    const at = ix.entries[i];
    if (keep && !keep(at.row)) continue;
    const { name, alias } = at;
    const per = reached.map((r) => r.get(i));
    let s = 0;
    per.forEach((p, k) => {
      if (p) s += weight[k] * best(p);
    });
    s /= total;
    const all = (...places: Where[]) =>
      typed.length > 0 && per.every((p) => p && places.some((w) => p[w] && HOW[p[w].how] >= HOW.stem));
    const same = alias.find((a) => a.folded === q);
    const begun = alias.find((a) => a.folded.startsWith(q));
    const step: SearchStep | 0 =
      name === q
        ? 1
        : same
          ? 2
          : name.startsWith(q)
            ? 3
            : all("name")
              ? 4
              : begun || byInitials.has(i)
                ? 5
                : all("name", "alias")
                  ? 6
                  : s >= 0.3
                    ? 7
                    : 0;
    if (!step) continue;
    const initials = step === 5 ? byInitials.get(i) : undefined; // all that was typed, so all of it is there
    ranked.push({
      at,
      step,
      score: initials ? 1 : Math.round(s * 20) / 20,
      whole: !!initials || (typed.length > 0 && per.every(Boolean)),
      other: step === 2 ? same?.text : step === 5 ? begun?.text : undefined,
      initials,
    });
  }
  ranked.sort(
    (a, b) =>
      a.step - b.step ||
      (a.step >= 6 ? b.score - a.score : 0) ||
      (tie ? tie(a.at.row, b.at.row) : order(a.at, b.at, { fits, used })),
  );
  const sure = ranked.some((r) => r.step < 7);
  let weak = sure ? 2 : 8;
  return ranked
    .filter((r) => r.step < 7 || (every && r.whole) || ((!sure || r.score >= 0.5) && weak-- > 0))
    .slice(0, limit)
    .map(({ at, step, score, whole, other, initials }) => {
      const hits: SearchHit[] = [];
      if (initials)
        hits.push({ typed: q, word: initials.map((w) => w.text).join(" "), how: "initials", where: "name" });
      typed.forEach((word, k) => {
        const p = reached[k].get(at.index);
        for (const where of PLACES) {
          const x = p?.[where];
          if (!x) continue;
          const phrase = x.alias === undefined ? {} : { alias: at.alias[x.alias].text };
          hits.push({ typed: word, word: x.word, how: x.how, where, ...phrase });
        }
      });
      return { row: at.row, step, score, whole, hits, ...(other === undefined ? {} : { alias: other }) };
    });
}

/** The letters of `name` to mark for a result: what was typed where the name starts with it, else the initials typed,
 *  and each word of the name that was found: the letters typed where the word begins with them, the whole word
 *  otherwise. */
export function markedInName(name: string, query: string, { hits }: Pick<SearchFound, "hits">): number[] {
  const q = fold(query);
  const marked = new Set<number>();
  // the letters from `start` until they read as `letters` of the folded text
  const mark = (start: number, end: number, letters: number) => {
    for (let i = start; i < end; i++) {
      marked.add(i);
      if (fold(name.slice(start, i + 1)).length >= letters) break;
    }
  };
  if (q && fold(name).startsWith(q)) mark(0, name.length, q.length);
  else {
    const words = nameWords(name);
    for (const h of hits) {
      if (h.where !== "name") continue;
      if (h.how === "initials") {
        const letters = [...h.typed];
        const pieces = words.filter((x) => x.piece);
        for (const [k, w] of (initialled(pieces, letters) ?? []).entries()) mark(w.start, w.end, letters[k].length);
        continue;
      }
      const w = words.find((x) => x.text === h.word);
      if (w) mark(w.start, w.end, h.how === "same" || h.how === "starts" ? h.typed.length : Infinity);
    }
  }
  return [...marked].sort((a, b) => a - b);
}
