// The types of boardFile.js (`@paperboatlab/ui/board/file`): the page and an app's server alike.

/** A card's size: 1x1 cells, 2x1, 2x2 and 3x3. */
export type CardSize = "S" | "M" | "L" | "XL";
export declare const CARD_SIZES: readonly CardSize[];
export declare const DEFAULT_COLUMNS: number;
export declare const MAX_COLUMNS: number;

/** What every card of a kept Board has; an app's card adds what it shows (`CardFields`). */
export type KeptCard = {
  id: string;
  size: CardSize;
  /** [column, row] of a kept place; absent: the automatic order. */
  at?: [number, number];
  /** Its own size in cells, [columns, rows], from its corner dragged (each at most the Board's columns); it overrides
   *  `size`, which says the preset it reads as. Absent: `size`'s cells. */
  span?: [number, number];
  /** The run it keeps (when it started, or the run's id); absent: it follows what its app says it follows. */
  pinned?: string;
};
export type KeptBoard<C extends KeptCard = KeptCard> = { name: string; columns: number; cards: C[] };

/** A Board and the file it is kept in (the file's name, without `.toml`). `rev`: the server's revision of it, which a
 *  change sent back names, so two pages never write over each other's changes. */
export type BoardFile<C extends KeptCard = KeptCard> = { file: string; board: KeptBoard<C>; rev?: string };
/** A file in the Boards' folder that isn't a Board: left as it is, and said why. Also a Board that can't be written now
 *  (`BoardList.failing`): the server keeps it and tries again. */
export type BoardProblem = { file: string; error: string };
/** The Boards of a folder. `dir`: where they are kept; `scratch`: in a scratch folder of their own (a read-only
 *  example's), not in the folder opened. */
export type BoardList<C extends KeptCard = KeptCard> = {
  boards: BoardFile<C>[];
  bad: BoardProblem[];
  failing?: BoardProblem[];
  dir?: string;
  scratch?: boolean;
};

/** Why something isn't a Board, or a card's kept copy; the words say where. */
export declare class BoardInvalid extends Error {}

/** Reads the fields of a table. One that isn't there is undefined unless it is `required`; one that can't be what is
 *  asked for is a `BoardInvalid` that says where it is. */
export type FieldReader = {
  text: { (key: string, required: true): string; (key: string): string | undefined };
  whole: (key: string, min: number, max?: number) => number | undefined;
  oneOf: <T extends string>(key: string, of: readonly T[]) => T | undefined;
  /** The value as it is, for the app to check (a list), and its refusal: "card 2: runs must be a list". */
  value: (key: string) => unknown;
  fail: (why: string) => never;
};
export declare function fieldsOf(table: Record<string, unknown>, where: string): FieldReader;

/** The fields an app's card has beyond every card's own. */
export type CardFields<C extends KeptCard> = {
  /** Their names, in the order a card's table has them (after `id`, before `size`). Each holds text, a number, true or
   *  false, or a list of them; one that is undefined is left out. */
  keys: readonly Exclude<keyof C & string, keyof KeptCard>[];
  /** Them, read from a card's table. A field it doesn't read is left out of the card. */
  read: (f: FieldReader) => Omit<C, keyof KeptCard>;
};
export type BoardFiles<C extends KeptCard> = {
  /** `v` as a Board (what is not a Board's is left out), or a `BoardInvalid` saying why it is none. */
  readBoard: (v: unknown) => KeptBoard<C>;
  /** A file's text as a Board; a `TomlError` when it isn't TOML. */
  parseBoard: (text: string) => KeptBoard<C>;
  /** A Board as the text of its file: the same Board is the same text. */
  writeBoard: (board: KeptBoard<C>) => string;
};
/** How an app's Boards are read and written, from its cards' fields. */
export declare function boardFiles<C extends KeptCard>(card: CardFields<C>): BoardFiles<C>;

/** The file's name (without `.toml`) a Board's name makes: "Compare damping" is `compare-damping`. */
export declare function boardFile(name: string): string;
/** Whether `file` can be the name of a Board's file: one name, no path, not hidden, nothing a file system mangles. A
 *  server refuses any other before it touches the disk. */
export declare function isBoardFile(file: string): boolean;

/** A file that isn't TOML, with the line it stopped at. */
export declare class TomlError extends Error {}
/** What TOML 1.0 has, dates as the text they are. */
export declare function parseToml(text: string): Record<string, unknown>;
