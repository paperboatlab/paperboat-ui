// How the page reaches the server that keeps a folder's Boards (`BoardStore`), and that for a server that knows nothing
// of Boards and only keeps their files as text (`textBoards`: Articula's is no Node program, so it can't run
// boards-server.js). No React.
import { boardFile, type BoardFile, type BoardFiles, type BoardList, type BoardProblem } from "./boardFile.js";
import type { KeptBoard, KeptCard } from "./boardFile.js";

/** A refusal: `status` its HTTP status (none: the server is out of reach); `conflict`: the Board moved on since the
 *  revision the change was made on, and this is how it is now (`board` null: it is gone). */
export type BoardRefusal<C extends KeptCard = KeptCard> = Error & {
  status?: number;
  conflict?: { board: KeptBoard<C> | null; rev: string | null };
};

/** A request the server can't take now is made again after this, then twice as long each time, up to
 *  `RETRY_MAX_MS`. */
const RETRY_MS = 1000;
export const RETRY_MAX_MS = 10_000;
export const retryAfter = (tries: number) => Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** tries);

/** Whether the server has said no to a request, rather than not taken it: out of reach, broken (500), or on another
 *  folder or hub than the page's (`away`). */
export const refusedBy = (store: { away?: (refusal?: unknown) => boolean }, e: unknown): boolean => {
  const { status } = e as { status?: number };
  return status !== undefined && status < 500 && !store.away?.(e);
};

/** The news of a server: a Board's file or what a card of it keeps changed, by anyone; a Board's write failed (`error`
 *  says why) or is written after that (null). */
export type BoardNews = { changed: () => void; write: (file: string, name: string, error: string | null) => void };

/** The server as the page's Boards use it. A call that is refused rejects with a `BoardRefusal`. */
export type BoardStore<C extends KeptCard, P> = {
  list: () => Promise<BoardList<C>>;
  /** Keeps `board` in `file`. `rev`: the revision the change was made on (null: no Board there); refused with
   *  `conflict` when the Board is at another now, or was removed, unless the page makes a new one there (`fresh`). */
  put: (file: string, board: KeptBoard<C>, rev: string | null, fresh: boolean) => Promise<BoardFile<C>>;
  /** Renames the Board and its file, with what its cards keep; answers the file it is in now. */
  rename: (file: string, name: string) => Promise<BoardFile<C>>;
  remove: (file: string) => Promise<unknown>;
  /** What a pinned card keeps, beside its Board's file: read, kept, forgotten. */
  pin: (file: string, id: string) => Promise<P>;
  keepPin: (file: string, id: string, pin: P) => Promise<unknown>;
  forgetPin: (file: string, id: string) => Promise<unknown>;
  /** Hears the server's news until the function it gives back is called. */
  listen: (news: BoardNews) => () => void;
  /** Whether the server has another folder open than this page: changes wait until it is this one's again
   *  (`resume`). With a refusal: whether it was refused for that. Left out: never. */
  away?: (refusal?: unknown) => boolean;
};

/** A text of the Boards' folder, by its file's name without `.toml`. */
export type BoardFileText = { file: string; text: string; rev: string };

/**
 * A server that only keeps texts. It knows no Board, but it must hold to what boards-server.js does:
 * - `file` and `to` are checked before the disk is touched: one name, as `isBoardFile` takes it, never a path; a card's
 *   id is one name too, whatever it holds (`encodeURIComponent`);
 * - no link leads a read or a write out of the folder;
 * - in a shared hub each call is allowed only to a person who may do it: who may only look changes nothing;
 * - a text is written whole, and one that is read-only is refused;
 * - `rev` changes with the text (a hash of it), so a file changed by hand is at another one.
 */
export type BoardTexts = {
  /** Every `.toml` there, and what can't be written now or read at all (`failing`, `bad`), as `BoardList` says it. */
  list: () => Promise<{
    files: BoardFileText[];
    bad?: BoardProblem[];
    failing?: BoardProblem[];
    dir?: string;
    scratch?: boolean;
  }>;
  /** Writes `text` as `file`, when the file is at `rev` (null: there is none, and none was removed there unless `fresh`);
   *  else refuses with a 409 and `conflict`: the text there now (null: none) and its revision. */
  put: (file: string, text: string, rev: string | null, fresh: boolean) => Promise<{ rev: string }>;
  /** Writes `text` as `to` (`-2`, `-3`… when another file has that name) in place of `file`, which is at `rev`, and what
   *  the file's cards keep goes with it; else refuses as `put` does. Answers the name it has now. */
  rename: (file: string, to: string, text: string, rev: string) => Promise<{ file: string; rev: string }>;
  /** Takes the file away, and what its cards keep. */
  remove: (file: string) => Promise<unknown>;
  /** What a pinned card keeps, as JSON in `<file>/<card id>.json`. */
  pin: (file: string, id: string) => Promise<unknown>;
  keepPin: (file: string, id: string, pin: unknown) => Promise<unknown>;
  forgetPin: (file: string, id: string) => Promise<unknown>;
} & Pick<BoardStore<KeptCard, never>, "listen" | "away">;
/** What `BoardTexts` refuses with. */
export type TextRefusal = Error & { status?: number; conflict?: { text: string | null; rev: string | null } };

/** A rename is made again this often when the Board moves on meanwhile. */
const AGAIN = 8;

/** The Boards on a server that keeps texts: read and written here. `readPin`: what a pinned card keeps, checked
 *  (`BoardInvalid` for what is none). */
export function textBoards<C extends KeptCard, P>(
  texts: BoardTexts,
  files: BoardFiles<C>,
  readPin: (v: unknown) => P,
): BoardStore<C, P> {
  /** A text refusal as the Board's: the text there now, read. One that isn't a Board can't take a change: said so. */
  const refused = (e: TextRefusal): BoardRefusal<C> => {
    if (!e.conflict) return e as BoardRefusal<C>;
    const { text, rev } = e.conflict;
    try {
      return Object.assign(new Error(e.message), {
        status: e.status,
        conflict: { board: text === null ? null : files.parseBoard(text), rev },
      });
    } catch (why) {
      return Object.assign(why as Error, { status: 409 });
    }
  };
  return {
    async list() {
      const { files: all, bad = [], ...rest } = await texts.list();
      const boards: BoardFile<C>[] = [];
      const none = [...bad];
      for (const { file, text, rev } of all) {
        try {
          boards.push({ file, board: files.parseBoard(text), rev });
        } catch (e) {
          none.push({ file, error: (e as Error).message });
        }
      }
      const byName = (a: { file: string }, b: { file: string }) =>
        a.file.localeCompare(b.file, undefined, { numeric: true });
      return { ...rest, boards: boards.sort(byName), bad: none.sort(byName) };
    },
    async put(file, value, rev, fresh) {
      const board = files.readBoard(value);
      const kept = await texts.put(file, files.writeBoard(board), rev, fresh).catch((e) => Promise.reject(refused(e)));
      return { file, board, rev: kept.rev };
    },
    async rename(file, name) {
      let now = (await texts.list()).files.find((f) => f.file === file);
      for (let n = 0; now; n++) {
        const board = files.readBoard({ ...files.parseBoard(now.text), name });
        try {
          const to = await texts.rename(file, boardFile(board.name), files.writeBoard(board), now.rev);
          return { file: to.file, board, rev: to.rev };
        } catch (e) {
          const { conflict } = e as TextRefusal;
          if (!conflict || n >= AGAIN) throw refused(e as TextRefusal);
          now = conflict.text === null ? undefined : { file, text: conflict.text, rev: conflict.rev ?? "" };
        }
      }
      throw Object.assign(new Error(`No Board called ${file}`), { status: 404 });
    },
    remove: texts.remove,
    async pin(file, id) {
      const kept = await texts.pin(file, id);
      try {
        return readPin(kept);
      } catch (e) {
        // no copy of a pinned card: the server has answered, so it isn't asked for again as a failed request is
        throw Object.assign(e as Error, { status: 409 });
      }
    },
    keepPin: texts.keepPin,
    forgetPin: texts.forgetPin,
    listen: texts.listen,
    away: texts.away,
  };
}
