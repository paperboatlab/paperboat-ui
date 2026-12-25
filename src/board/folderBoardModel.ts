// A folder's Board as its file keeps it (boardFile.js: a list of cards, each with its own place) and as the kit's Board
// takes it (Board.tsx: the cards by id and a layout). Moved from Julix's client/board/model.ts (paperboat-ui#378). Pure:
// test/folderBoardModel.test.ts runs it without a browser.
//
// Where a card sits is kept in its own [[card]] table (`size`, `at`, `span`), so the Board's layout is made from the
// cards (`keptLayout`) and an arrangement it hands back is written into them again (`withLayout`), resolved to the
// places the Board shows: a file never holds two cards on one cell. What a card shows is the app's, and so are its name
// and what a drag makes of it (`BoardCards`).
import { type BoardFile, boardFile, type CardSize, type KeptBoard, type KeptCard } from "./boardFile.js";
import {
  arrange,
  type BoardCard,
  type BoardLayout,
  CELLS,
  layoutOf as recorded,
  placeCard,
  type Size,
} from "./layout.ts";

/** An app card's own fields, beside those every card has. */
export type OwnFields<C extends KeptCard> = Omit<C, keyof KeptCard>;

/** What an app says of its cards. `D`: what is dragged out of its panel to a Board. */
export type BoardCards<C extends KeptCard, D> = {
  /** What a card is called ("Figure 1", "Run 3"). Several may share a name: a card is told by its id. */
  name: (c: C) => string;
  /** Where it comes from, said after the names of cards that share one ("Figure 1 · a.jl"): a script, a model. Of a
   *  path, its last name shows. */
  from?: (c: C) => string | undefined;
  drag: {
    /** The drag's own type in its `dataTransfer` ("application/x-julix-card"): a Board takes only a drag that has it. */
    type: string;
    /** What is dragged, as its card will be called. */
    name: (d: D) => string;
    /** Whether that is several things ("Runs 1, 2"), for the Board's note to say "are". Left out: one. */
    several?: (d: D) => boolean;
    /** The size its card takes. */
    size: (d: D) => CardSize;
    /** Its card: the app's own fields, and `pinned` when it keeps a run from the start (`keep` then gives its copy). */
    card: (d: D) => OwnFields<C> & Pick<KeptCard, "pinned">;
    /** Whether card `c` shows it already: a drop then says where that card is and adds none. Left out: a drop always
     *  adds a card. */
    there?: (c: C, d: D) => boolean;
  };
};

/** A kept card's S, M, L and XL as the Board names them. */
export const KIT_SIZE: Record<CardSize, Size> = { S: "compact", M: "normal", L: "large", XL: "xlarge" };
const SIZE_OF: Record<Size, CardSize> = { compact: "S", normal: "M", large: "L", xlarge: "XL" };

const lastName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** Each card's name as the Board shows it. Those that share one and come from different places say which ("Figure 1 ·
 *  a.jl"), and what is still the same is numbered, counting from the end of the file, so the card first dropped keeps
 *  the plain name and the next ones (a drop goes first in the file) never rename the cards there. */
export function shownNames<C extends KeptCard>(
  b: KeptBoard<C>,
  app: Pick<BoardCards<C, never>, "name" | "from">,
): Map<string, string> {
  const names = new Map(b.cards.map((c) => [c.id, app.name(c)]));
  const shared = () => {
    const by = new Map<string, C[]>();
    for (const c of b.cards) {
      const name = names.get(c.id) as string;
      by.set(name, [...(by.get(name) ?? []), c]);
    }
    return [...by].filter(([, cards]) => cards.length > 1);
  };
  for (const [name, cards] of shared()) {
    const from = cards.map((c) => app.from?.(c));
    if (new Set(from).size < 2) continue;
    cards.forEach((c, i) => {
      if (from[i]) names.set(c.id, `${name} · ${lastName(from[i])}`);
    });
  }
  for (const [name, cards] of shared())
    cards.reverse().forEach((c, i) => {
      if (i) names.set(c.id, `${name} (${i + 1})`);
    });
  return names;
}

/** The Board's cards, by id: each in the order the file lists it, named (`shownNames`), every one resizable. */
export function kitCards<C extends KeptCard>(
  b: KeptBoard<C>,
  app: Pick<BoardCards<C, never>, "name" | "from">,
): Record<string, BoardCard & { card: C }> {
  const names = shownNames(b, app);
  return Object.fromEntries(
    b.cards.map((c, order) => [
      c.id,
      { card: c, name: names.get(c.id), size: KIT_SIZE[c.size], order, resizable: true },
    ]),
  );
}

/** The layout the Board takes: each card's size, kept place and own span; undefined when no card has a place or a span
 *  of its own (the automatic order), so Reset layout is off. */
export function keptLayout(b: KeptBoard): BoardLayout | undefined {
  if (!b.cards.some((c) => c.at || c.span)) return undefined;
  return {
    columns: b.columns,
    instruments: b.cards.map((c) => ({
      block: c.id,
      size: KIT_SIZE[c.size],
      ...(c.at ? { at: c.at } : {}),
      ...(c.span ? { span: c.span } : {}),
    })),
  };
}

/** Where each card shows in `layout`, on the Board's own columns: every card with its cell, the automatic order's too. */
const placesIn = (b: KeptBoard, layout: BoardLayout | undefined): NonNullable<BoardLayout["instruments"]> => {
  const cards = Object.fromEntries(
    b.cards.map((c, order) => [c.id, { size: KIT_SIZE[c.size], order, resizable: true }]),
  );
  return recorded(arrange(cards, layout, b.columns)).instruments ?? [];
};

/** The Board with an arrangement written into its cards. The Board hands back a layout whose card listed first takes its
 *  cell and the others make room, so it is laid out here first and each card keeps the place it has there. `undefined`
 *  (Reset layout): every card back in the automatic order at its size. A layout's tabs and decorations are left out: a
 *  kept Board is one page, and its tabs are the folder's Boards. */
export function withLayout<C extends KeptCard>(b: KeptBoard<C>, next: BoardLayout | undefined): KeptBoard<C> {
  const by = new Map(
    next &&
      placesIn(b, { ...next, tabs: undefined, decorations: undefined, columns: b.columns }).map((i) => [i.block, i]),
  );
  return {
    ...b,
    cards: b.cards.map((c) => {
      const i = by.get(c.id);
      if (next && !i) return c;
      const { at: _at, span: _span, ...rest } = c;
      return {
        ...rest,
        size: i?.size ? SIZE_OF[i.size] : c.size,
        ...(i?.at ? { at: i.at } : {}),
        ...(i?.span ? { span: i.span } : {}),
      } as C;
    }),
  };
}

/** One card's place as the Board names it: its size, its cell and its own span. */
type Place = { block: string; size?: Size; at?: [number, number]; span?: [number, number] };
const placeOf = ({ block, size, at, span }: Place): Place => ({
  block,
  ...(size ? { size } : {}),
  ...(at ? { at } : {}),
  ...(span ? { span } : {}),
});

/** The Board with one card at `place`, the others where they show, making room for it as a move does. A Board without
 *  that card is left as it is. */
function withPlace<C extends KeptCard>(b: KeptBoard<C>, place: Place): KeptBoard<C> {
  if (!b.cards.some((c) => c.id === place.block)) return b;
  const rest = placesIn(b, keptLayout(b)).filter((i) => i.block !== place.block);
  return withLayout(b, { columns: b.columns, instruments: [place, ...rest] });
}

/** What an arrangement handed back changes, as a change of a Board: only the card it moved or resized (listed first),
 *  made on whatever the Board is when it is kept, so a change another page made to another card meanwhile stays. Nothing
 *  when that card is where it was (the layout only lost a card that was removed); every card back in the automatic
 *  order on Reset layout (`undefined`). `b`: the Board the arrangement was made on. */
export function layoutChange<C extends KeptCard>(
  b: KeptBoard<C>,
  next: BoardLayout | undefined,
): (b: KeptBoard<C>) => KeptBoard<C> {
  if (!next) return (x) => withLayout(x, undefined);
  const lead = next.instruments?.[0];
  const was = lead && placesIn(b, keptLayout(b)).find((i) => i.block === lead.block);
  if (!was) return (x) => x;
  const place = placeOf(lead);
  if (JSON.stringify(placeOf(was)) === JSON.stringify(place)) return (x) => x;
  return (x) => withPlace(x, place);
}

/** The Board without a card. */
export const takeOff = <C extends KeptCard>(b: KeptBoard<C>, id: string): KeptBoard<C> => ({
  ...b,
  cards: b.cards.filter((c) => c.id !== id),
});

/** The Board with `card` back at `index` (Undo of a removal), unless it is there already. */
export function putBack<C extends KeptCard>(b: KeptBoard<C>, card: C, index: number): KeptBoard<C> {
  if (b.cards.some((c) => c.id === card.id)) return b;
  const cards = [...b.cards];
  cards.splice(Math.min(Math.max(0, index), cards.length), 0, card);
  return { ...b, cards };
}

/** A new Board's name: "Board 1", or the first number no Board has and whose file no Board and no other file there
 *  (`taken`: one that isn't a Board, left as it is) has. */
export function freshName(boards: readonly BoardFile[], taken: readonly string[] = []): string {
  const names = new Set(boards.map((b) => b.board.name));
  const files = new Set([...boards.map((b) => b.file), ...taken]);
  let n = boards.length + 1;
  while (names.has(`Board ${n}`) || files.has(boardFile(`Board ${n}`))) n++;
  return `Board ${n}`;
}

/** The file a new Board's name makes, `-2`, `-3`… when another Board or a file that isn't one (`taken`) has it (as a
 *  rename does). */
export function freshFile(name: string, boards: readonly BoardFile[], taken: readonly string[] = []): string {
  const files = new Set([...boards.map((b) => b.file), ...taken]);
  const base = boardFile(name);
  let file = base;
  for (let n = 2; files.has(file); n++) file = `${base}-${n}`;
  return file;
}

/** The Board the Board key opens: the one used last (kept per folder in the browser), else the first. */
export function lastUsed<B extends BoardFile>(boards: readonly B[], last: string | null | undefined): B | undefined {
  return boards.find((b) => b.file === last) ?? boards[0];
}

/** A card id no card of the Board has: c1, c2, … */
export function freshId(b: KeptBoard): string {
  const taken = new Set(b.cards.map((c) => c.id));
  let n = b.cards.length + 1;
  while (taken.has(`c${n}`)) n++;
  return `c${n}`;
}

/** The card a drop of `d` makes on Board `b`. */
export const droppedCard = <C extends KeptCard, D>(b: KeptBoard<C>, d: D, app: BoardCards<C, D>): C =>
  ({ id: freshId(b), ...app.drag.card(d), size: app.drag.size(d) }) as unknown as C;

/** The Board with a dropped card: first in its file; at the cell it was let go on (the others making room, every place
 *  resolved as `withLayout` does), or in the automatic order when no cell is given (a drop on the Board's tab) or the
 *  Board was empty. */
export function withDropped<C extends KeptCard>(
  b: KeptBoard<C>,
  card: C,
  at?: { col: number; row: number },
): KeptBoard<C> {
  const next = { ...b, cards: [card, ...b.cards] };
  if (!at || !b.cards.length) return next;
  return withLayout(next, placeCard(keptLayout(next), card.id, at, "", KIT_SIZE[card.size]));
}

/** The Board laid out again with the cards `ids` first, so that they take their cells and the others make room. */
function first<C extends KeptCard>(b: KeptBoard<C>, ids: ReadonlySet<string>): KeptBoard<C> {
  const all = keptLayout(b)?.instruments ?? [];
  return withLayout(b, {
    columns: b.columns,
    instruments: [...all.filter((i) => ids.has(i.block)), ...all.filter((i) => !ids.has(i.block))],
  });
}

/** Card `id` split into one card for each of `parts` (a figure into its plots), in its place: where it was in the file,
 *  one after the other, each its size (a part needs the room the whole had to be read) and with its pin. When the card
 *  had a kept place, the first part takes it and the next ones go beside it while they fit in the columns, then on the
 *  rows below, the other cards making room. `cards` are the new ones, in order. Unchanged when there is no such card, or
 *  fewer than two parts. */
export function withSplit<C extends KeptCard>(
  b: KeptBoard<C>,
  id: string,
  parts: readonly OwnFields<C>[],
): { board: KeptBoard<C>; cards: C[] } {
  const index = b.cards.findIndex((c) => c.id === id);
  const whole = b.cards[index];
  if (!whole || parts.length < 2) return { board: b, cards: [] };
  const { at, span, size, pinned } = whole;
  const [w, h] = span ?? CELLS[KIT_SIZE[size]];
  const across = at ? Math.max(1, Math.floor((b.columns - at[0]) / w)) : 1;
  const made: C[] = [];
  parts.forEach((own, k) => {
    made.push({
      id: freshId({ ...b, cards: [...b.cards, ...made] }),
      ...own,
      size,
      ...(span ? { span } : {}),
      ...(at ? { at: [at[0] + (k % across) * w, at[1] + Math.floor(k / across) * h] } : {}),
      ...(pinned ? { pinned } : {}),
    } as unknown as C);
  });
  const cards = [...b.cards];
  cards.splice(index, 1, ...made);
  const next = { ...b, cards };
  return { board: at ? first(next, new Set(made.map((c) => c.id))) : next, cards: made };
}

/** Undo of a split: the Board as it was before (`before`) when nothing else changed since (`after`); else the cards it
 *  made taken away and the whole one put back where it was in the file (in its kept place, the others making room). */
export function withUnsplit<C extends KeptCard>(
  b: KeptBoard<C>,
  before: KeptBoard<C>,
  after: KeptBoard<C>,
  whole: C,
  made: readonly C[],
): KeptBoard<C> {
  if (JSON.stringify(b) === JSON.stringify(after)) return before;
  const ids = new Set(made.map((c) => c.id));
  const index = before.cards.findIndex((c) => c.id === whole.id);
  const without = { ...b, cards: b.cards.filter((c) => !ids.has(c.id)) };
  const back = putBack(without, whole, index);
  return whole.at && back !== without ? first(back, new Set([whole.id])) : back;
}

/** Card `id` pinned to `run` (its copy kept beside the Board), or following what its app says it follows again (`run`
 *  undefined). */
export function withPin<C extends KeptCard>(b: KeptBoard<C>, id: string, run: string | undefined): KeptBoard<C> {
  return {
    ...b,
    cards: b.cards.map((c) => {
      if (c.id !== id) return c;
      const { pinned: _was, ...rest } = c;
      return (run ? { ...rest, pinned: run } : rest) as C;
    }),
  };
}
