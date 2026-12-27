// A folder's Boards as the page holds them, moved from Julix's client/board/useBoards.ts (paperboat-ui#378): read from
// the server and again when a Board's file changes on disk, each change shown at once and sent to be kept. The Board
// used last is kept per folder in the browser: a convenience, not part of the folder.
//
// A change is a function of the Board (`change(file, next)`), kept until the server has taken it. Each is sent with the
// revision of the Board it was made on: when another page (or an editor) changed the Board meanwhile, the server
// refuses it with the Board as it is now, and the changes waiting are made again on that one and sent again. A list
// read while none waits takes the server's Boards; one read while changes wait makes them again on its Boards. So two
// pages on one folder never undo each other's changes. A Board another page removed (the server has none, and says so)
// is taken off this page too, with a note, and nothing of it is written again. A change the server can't take now (it
// is out of reach) is kept and sent again; one it refuses is said in a note and taken back. A Board the server can't
// write is said in a note, which says again when it is saved; until then the Board shows it isn't saved (`unsaved`).
// Boards that can't be read are not taken for none: that is said, what shows stays, and they are read again.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { kitToast } from "../feedback/catalogue.ts";
import type { ToastNews } from "../feedback/toastModel.ts";
import { readStored, writeStored } from "../settings/storage.ts";
import { type BoardFile, type BoardProblem, DEFAULT_COLUMNS, type KeptBoard, type KeptCard } from "./boardFile.js";
import { type BoardRefusal, type BoardStore, retryAfter } from "./boardStore.ts";
import { freshFile, freshName, lastUsed } from "./folderBoardModel.ts";

/** A change to a Board, made again on a newer one when the server has moved on. */
export type BoardChange<C extends KeptCard> = (b: KeptBoard<C>) => KeptBoard<C>;
/** A Board as this page and the server hold it. */
type Entry<C extends KeptCard> = {
  /** As the server has it (null: not there yet), and its revision. */
  base: KeptBoard<C> | null;
  rev: string | null;
  /** What the changes apply to while the server has none (a Board new here). */
  start: KeptBoard<C>;
  /** The changes the server hasn't taken yet, oldest first, each with who is told once it has. */
  queue: { make: BoardChange<C>; kept?: () => void }[];
  /** Something to send (a change, or a new Board). */
  dirty: boolean;
  /** A put on its way. */
  flying: boolean;
  /** Refused in a row because the Board moved on. */
  conflicts: number;
  /** Failed in a row (the server out of reach): sent again after a while. */
  tries: number;
  wait?: ReturnType<typeof setTimeout>;
  /** Renames on their way, and the name the last gives. Nothing of the Board is sent meanwhile: it would go to a file
   *  that is no more. */
  renames: number;
  name?: string;
  /** Why the server didn't take it last. */
  why?: string;
  /** Removed here: nothing more is sent. */
  gone?: boolean;
};
const entry = <C extends KeptCard>(
  start: KeptBoard<C>,
  base: KeptBoard<C> | null = null,
  rev: string | null = null,
): Entry<C> => ({ base, rev, start, queue: [], dirty: false, flying: false, conflicts: 0, tries: 0, renames: 0 });
const shownOf = <C extends KeptCard>(e: Entry<C>): KeptBoard<C> => {
  const board = e.queue.reduce((b, c) => c.make(b), e.base ?? e.start);
  return e.name === undefined ? board : { ...board, name: e.name };
};
const same = (a: KeptBoard, b: KeptBoard) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Something of a Board's that isn't kept yet: its name, and why the last try didn't keep it. */
export type Waiting = { name: string; why?: string };

/** Refused this often in a row because the Board moved on, a change is given up. */
const CONFLICTS = 8;

/** A note's id for a Board's file: its write's notes replace one another. */
export const writeNoteId = (file: string) => {
  let h = 7;
  for (const ch of file) h = (h * 31 + (ch.codePointAt(0) ?? 0)) | 0;
  return -1 - Math.abs(h);
};

export type BoardsKept<C extends KeptCard> = ReturnType<typeof useBoards<C>>;

export function useBoards<C extends KeptCard>({
  app,
  root,
  store,
  show,
  fail,
  changed,
  lost,
}: {
  /** The app's name, for the notes and the browser's own memory ("Julix"). */
  app: string;
  /** The folder open; null: none. */
  root: string | null;
  store: Omit<BoardStore<C, unknown>, "pin" | "keepPin" | "forgetPin">;
  show: (t: ToastNews & { id?: number }) => void;
  fail: (e: unknown) => void;
  /** Told of every change the server tells of, beside the Boards being read again. */
  changed?: () => void;
  /** Told of a change that is given up, with why: refused, or lost with its request. */
  lost?: (why: unknown) => void;
}) {
  const [list, setList] = useState<BoardFile<C>[]>([]);
  const [bad, setBad] = useState<BoardProblem[]>([]);
  const [where, setWhere] = useState<{ dir?: string; scratch?: boolean }>({});
  // whether the folder's Boards were read
  const [loaded, setLoaded] = useState(false);
  // a Board not yet in a file: the one the key shows in a folder with none, until something is done with it
  const [draft, setDraft] = useState<BoardFile<C> | null>(null);
  // the empty Board a drag shows over "New board": kept only if something is dropped on it
  const [spare, setSpare] = useState<BoardFile<C> | null>(null);
  const [last, setLastFile] = useState<string | null>(null);
  // the Boards the server can't write now, and why: shown on the Board until it is written
  const [unsaved, setUnsaved] = useState<ReadonlyMap<string, string>>(new Map());
  // a change sent or taken: what waits to be kept is looked at again (`waiting`)
  const [, settled] = useState(0);
  const lastKey = root === null ? null : `${app.toLowerCase()}.board:${root}`;
  useEffect(() => {
    setLastFile((lastKey && readStored(lastKey, (v): v is string => typeof v === "string")) || null);
  }, [lastKey]);
  const now = useRef({ list, bad, draft, spare, last, loaded, app, store, show, fail, changed, lost });
  now.current = { ...now.current, bad, draft, spare, last, loaded, app, store, show, fail, changed, lost };
  // the Boards whose removal is on its way, by name
  const removing = useRef(new Set<Waiting>());
  const entries = useRef(new Map<string, Entry<C>>());
  // each file's requests, one after the other (a removal never overtakes a put, nor a put a removal)
  const chains = useRef(new Map<string, Promise<unknown>>());
  // requests on their way: the list read meanwhile may be older than what shows, so it waits for them
  const sending = useRef(0);
  const stale = useRef(false);
  // the readings that failed in a row, and the next one
  const unread = useRef<{ tries: number; wait?: ReturnType<typeof setTimeout> }>({ tries: 0 });
  const failing = useRef(new Set<string>());
  // the files Boards renamed here went to, by the file they were in: a note's Show or Undo follows its Board
  const moved = useRef(new Map<string, string>());

  const chain = useCallback(<T>(file: string, run: () => Promise<T>): Promise<T> => {
    const p = (chains.current.get(file) ?? Promise.resolve()).then(run, run);
    chains.current.set(
      file,
      p.catch(() => {}),
    );
    return p;
  }, []);

  const lists = useCallback((next: BoardFile<C>[]) => {
    now.current.list = next;
    setList(next);
  }, []);
  /** The list shown with `file`'s Board as `board` (added when it isn't there; `null`: taken out). */
  const display = useCallback(
    (file: string, board: KeptBoard<C> | null) => {
      const { list } = now.current;
      const was = list.find((b) => b.file === file);
      if (board === null) {
        if (was) lists(list.filter((b) => b !== was));
      } else if (!was) lists([...list, { file, board }]);
      else if (!same(was.board, board)) lists(list.map((b) => (b === was ? { file, board } : b)));
    },
    [lists],
  );

  /** A Board's write failed (`error`), or it is written after that (null): said in a note of its own. */
  const writeNews = useCallback((file: string, name: string, error: string | null) => {
    const { app, show } = now.current;
    if (error) {
      failing.current.add(file);
      setUnsaved((u) => (u.get(file) === error ? u : new Map(u).set(file, error)));
      show({ ...kitToast("kit.msg.board-write-failed", { board: name, why: error, app }), id: writeNoteId(file) });
    } else if (failing.current.delete(file)) {
      setUnsaved((u) => new Map([...u].filter(([f]) => f !== file)));
      show({ ...kitToast("kit.msg.board-write-saved", { board: name }), id: writeNoteId(file) });
    }
  }, []);

  /** The Boards read again: at once, or when what is on its way has come back. */
  const reload = useCallback(() => {
    if (root === null) return;
    if (sending.current > 0) {
      stale.current = true;
      return;
    }
    const mine = entries.current;
    const { store } = now.current;
    clearTimeout(unread.current.wait);
    store.list().then(
      (r) => {
        if (entries.current !== mine) return; // another folder's
        clearTimeout(unread.current.wait);
        unread.current.tries = 0;
        if (sending.current > 0) {
          stale.current = true;
          return;
        }
        const seen = new Set<string>();
        const next: BoardFile<C>[] = [];
        for (const { file, board, rev = null } of r.boards) {
          seen.add(file);
          const e = mine.get(file);
          if (e && !e.gone && (e.queue.length || e.dirty)) {
            // changes not yet sent: made again on the Board as it is now
            e.base = board;
            e.rev = rev;
            next.push({ file, board: shownOf(e) });
          } else {
            mine.set(file, entry(board, board, rev));
            next.push({ file, board });
          }
        }
        // a Board new here and not yet taken stays; any other the server no longer has is gone
        for (const [file, e] of mine) {
          if (seen.has(file)) continue;
          if (!e.gone && e.base === null && e.dirty) {
            if (now.current.list.some((b) => b.file === file)) next.push({ file, board: shownOf(e) });
          } else mine.delete(file);
        }
        lists(
          next.map((b) => {
            const was = now.current.list.find((x) => x.file === b.file);
            return was && same(was.board, b.board) ? was : b;
          }),
        );
        setBad(r.bad);
        setWhere({ dir: r.dir, scratch: r.scratch });
        const nameOf = (file: string) => r.boards.find((b) => b.file === file)?.board.name ?? file;
        const cant = new Map((r.failing ?? []).map((f) => [f.file, f.error]));
        for (const [file, error] of cant) if (!failing.current.has(file)) writeNews(file, nameOf(file), error);
        for (const file of [...failing.current]) if (!cant.has(file)) writeNews(file, nameOf(file), null);
        // the Board the key showed before these were read is none of them, and nothing was done with it
        if (next.length && !now.current.loaded) setDraft(null);
        setLoaded(true);
      },
      (err: BoardRefusal<C>) => {
        // on another folder or hub than the page's: read when its own is open again (`resume`)
        if (entries.current !== mine || store.away?.(err)) return;
        const u = unread.current;
        // said once: that the server is out of reach only while nothing was read, as the app says it too
        if (!u.tries && (err.status || !now.current.loaded)) now.current.fail(err);
        clearTimeout(u.wait);
        u.wait = setTimeout(reload, retryAfter(u.tries++));
      },
    );
  }, [root, lists, writeNews]);
  useEffect(() => {
    // a folder's own: nothing of the one before is shown, or sent into this one
    for (const e of entries.current.values()) clearTimeout(e.wait);
    entries.current = new Map();
    failing.current = new Set();
    moved.current = new Map();
    if (now.current.list.length) lists([]);
    setUnsaved(new Map());
    setBad([]);
    setDraft(null);
    setSpare(null);
    setLoaded(false);
    unread.current.tries = 0;
    reload();
    const news = () => {
      now.current.changed?.();
      reload();
    };
    const stop = now.current.store.listen({ changed: news, write: writeNews });
    return () => {
      stop();
      clearTimeout(unread.current.wait);
    };
  }, [reload, writeNews, lists]);

  const setLast = useCallback(
    (file: string) => {
      setLastFile(file);
      if (lastKey) writeStored(lastKey, file);
    },
    [lastKey],
  );

  /** A request on its way: a list read meanwhile waits for it. */
  const sent = useCallback(
    <T>(p: Promise<T>): Promise<T> => {
      sending.current++;
      return p.finally(() => {
        sending.current--;
        if (sending.current === 0 && stale.current) {
          stale.current = false;
          reload();
        }
      });
    },
    [reload],
  );

  /** The file a Board is in now: `file`, or where renaming it here took it. */
  const fileOf = useCallback((file: string): string => {
    const seen = new Set<string>();
    let at = file;
    while (moved.current.has(at) && !seen.has(at)) {
      seen.add(at);
      at = moved.current.get(at) as string;
    }
    return at;
  }, []);

  /** Sends what `file`'s Board has waiting, when nothing of it is on its way. */
  const pump = useCallback(
    (file: string) => {
      const mine = entries.current;
      const e = mine.get(file);
      const { store } = now.current;
      // on another folder or hub than the page's, the changes wait for its own (`resume`)
      if (!e || e.gone || e.flying || e.renames || !e.dirty || e.wait || store.away?.()) return;
      const n = e.queue.length;
      const board = shownOf(e);
      e.flying = true;
      e.dirty = false;
      // a Board the server hasn't got yet is one made here (New board, a drop on it, an Undo)
      const fresh = e.base === null;
      let taken: Entry<C>["queue"] = [];
      sent(chain(file, () => store.put(file, board, e.rev, fresh)))
        .then(
          (r) => {
            e.base = r.board;
            e.rev = r.rev ?? null;
            taken = e.queue.splice(0, n);
            e.conflicts = 0;
            e.tries = 0;
            e.why = undefined;
          },
          (err: BoardRefusal<C>) => {
            const { fail, show } = now.current;
            if (store.away?.(err)) {
              e.dirty = true; // kept, and sent when the page's folder or hub is open again
            } else if (err.conflict && !err.conflict.board) {
              // the Board is gone (another page removed it): taken off here too, said, and nothing written
              e.gone = true;
              clearTimeout(e.wait);
              if (mine.get(file) === e) mine.delete(file);
              if (entries.current !== mine) return;
              display(file, null);
              const gone = kitToast("kit.msg.board-gone", { board: board.name });
              show(gone);
              now.current.lost?.(new Error(gone.title));
            } else if (err.conflict && e.conflicts < CONFLICTS) {
              // the Board moved on: every change waiting made again on it
              e.conflicts++;
              e.base = err.conflict.board;
              e.rev = err.conflict.rev;
              e.dirty = true;
            } else if (err.status && err.status < 500) {
              // refused: said, and taken back
              e.queue.splice(0, n);
              e.conflicts = 0;
              e.why = undefined;
              fail(err);
              now.current.lost?.(err);
            } else {
              // the server out of reach: kept, and sent again in a while
              if (!e.tries) fail(err);
              e.why = err.message;
              e.dirty = true;
              e.wait = setTimeout(
                () => {
                  e.wait = undefined;
                  pump(file);
                },
                retryAfter(e.tries++),
              );
            }
          },
        )
        .finally(() => {
          e.flying = false;
          if (entries.current !== mine) return clearTimeout(e.wait); // another folder is open by now
          if (e.gone) return;
          if (e.base === null && !e.dirty && !e.queue.length) {
            // a new Board the server refused: not there
            mine.delete(file);
            display(file, null);
            return;
          }
          display(file, shownOf(e));
          settled((n) => n + 1);
          for (const c of taken) c.kept?.();
          pump(file);
        });
    },
    [chain, display, sent],
  );

  /** The changes the server hasn't taken: a Board's, its rename, its removal. */
  const waiting = useCallback(
    (): Waiting[] => [
      ...[...entries.current.values()].flatMap((e) =>
        !e.gone && (e.dirty || e.flying || e.renames) ? [{ name: shownOf(e).name, why: e.why }] : [],
      ),
      ...removing.current,
    ],
    [],
  );
  /** The page's folder or hub is open again, or the window is closing: the list read, and what waited sent now. */
  const resume = useCallback(() => {
    reload();
    for (const [file, e] of entries.current) {
      clearTimeout(e.wait);
      e.wait = undefined;
      pump(file);
    }
  }, [reload, pump]);
  /** The name of the Board in `file`, as it shows. */
  const nameOf = useCallback((file: string): string => {
    const e = entries.current.get(file);
    return e ? shownOf(e).name : (now.current.list.find((b) => b.file === file)?.board.name ?? file);
  }, []);

  /** The Board of `file` now: in the list, the one not yet in a file, or the one a drag shows. */
  const find = useCallback((file: string): BoardFile<C> | undefined => {
    const { list, draft, spare } = now.current;
    return list.find((b) => b.file === file) ?? [draft, spare].find((b) => b?.file === file) ?? undefined;
  }, []);

  /** A Board changed: shown at once, kept in its file. `next` may be called more than once, on the Board as it is then;
   *  `kept` once the server has taken the change. */
  const change = useCallback(
    (file: string, next: BoardChange<C>, kept?: () => void) => {
      const was = find(file)?.board;
      if (!was) return;
      const board = next(was);
      if (board === was) return;
      let e = entries.current.get(file);
      if (!e || e.gone) {
        e = entry(was);
        entries.current.set(file, e);
      }
      e.queue.push({ make: next, kept });
      e.dirty = true;
      display(file, board);
      // what is on the Board is kept now, so it is one of the list
      if (now.current.draft?.file === file) setDraft(null);
      if (now.current.spare?.file === file) setSpare(null);
      pump(file);
    },
    [find, display, pump],
  );

  /** A new Board kept in a file of its own at once. */
  const make = useCallback(
    (file: string, board: KeptBoard<C>) => {
      entries.current.set(file, { ...entry(board), dirty: true });
      display(file, board);
      pump(file);
    },
    [display, pump],
  );
  /** A name and a file no Board has, for a new one: `name`, `name (2)`…, or the next "Board n". */
  const free = useCallback((name = ""): { file: string; name: string } => {
    const { list, draft, bad } = now.current;
    const all = draft ? [...list, draft] : list;
    const taken = bad.map((b) => b.file);
    const names = new Set(all.map((b) => b.board.name));
    let free = name.trim() || freshName(all, taken);
    for (let n = 2; names.has(free); n++) free = `${name} (${n})`;
    return { file: freshFile(free, all, taken), name: free };
  }, []);
  const empty = useCallback((): BoardFile<C> => {
    const { file, name } = free();
    return { file, board: { name, columns: DEFAULT_COLUMNS, cards: [] } };
  }, [free]);

  /** A new, empty Board, kept in a file of its own at once; it becomes the one used last. */
  const create = useCallback((): string => {
    const { file, board } = empty();
    make(file, board);
    setDraft(null);
    setLast(file);
    return file;
  }, [empty, make, setLast]);

  /** A Board made from one saved elsewhere (a results file's): kept in a file of its own, its name made free when
   *  taken. */
  const adopt = useCallback(
    (board: KeptBoard<C>): { file: string; name: string } => {
      const made = free(board.name);
      make(made.file, { ...board, name: made.name });
      setLast(made.file);
      return made;
    },
    [free, make, setLast],
  );

  /** The Board renamed, and its file with it (the server says which file it is in now). */
  const rename = useCallback(
    (file: string, name: string) => {
      const { list, draft, bad, store, fail } = now.current;
      const was = list.find((b) => b.file === file);
      const v = name.trim();
      if (!v || v === was?.board.name) return;
      if (!was) {
        if (draft?.file !== file) return;
        // the Board not yet in a file: named, it is kept in the file its name makes
        const made = freshFile(
          v,
          list,
          bad.map((b) => b.file),
        );
        if (made !== file) moved.current.set(file, made);
        make(made, { ...draft.board, name: v });
        setDraft(null);
        setLast(made);
        return;
      }
      const mine = entries.current;
      const e = mine.get(file);
      if (e) {
        e.renames++;
        e.name = v;
      }
      display(file, { ...was.board, name: v });
      const answered = () => {
        if (!e) return;
        e.renames--;
        if (!e.renames) e.name = undefined;
      };
      /** The rename, and where the file went: known before the next request of the Board goes. */
      const ask = async () => {
        const from = fileOf(file);
        const r = await store.rename(from, v);
        if (r.file !== from && entries.current === mine) moved.current.set(from, r.file);
        return { ...r, from };
      };
      sent(chain(file, ask))
        .then(
          ({ from, ...r }) => {
            answered();
            if (entries.current !== mine || e?.gone) return; // removed meanwhile: the removal follows
            // what waits, and what was changed meanwhile, is made again on the Board the server renamed
            const kept = e && mine.get(from) === e ? e : entry(r.board, r.board, r.rev ?? null);
            mine.delete(from);
            mine.set(r.file, kept);
            kept.base = r.board;
            kept.rev = r.rev ?? null;
            clearTimeout(kept.wait);
            kept.wait = undefined;
            lists(now.current.list.map((b) => (b.file === from ? { file: r.file, board: shownOf(kept) } : b)));
            if (now.current.last === from) setLast(r.file);
            pump(r.file);
          },
          (err) => {
            answered();
            fail(err);
            now.current.lost?.(err);
            if (entries.current !== mine || !e || e.gone) return;
            display(fileOf(file), shownOf(e));
            pump(fileOf(file));
          },
        )
        .finally(() => {
          stale.current = false;
          reload();
        });
    },
    [chain, display, fileOf, lists, make, pump, reload, sent, setLast],
  );

  /** The Board and its file gone; `done` is told once they are, with what Undo needs to bring it back. */
  const remove = useCallback(
    (file: string, done?: (was: BoardFile<C>) => void) => {
      const { store, fail } = now.current;
      const was = now.current.list.find((b) => b.file === file);
      if (!was) return;
      const e = entries.current.get(file);
      if (e) {
        e.gone = true;
        clearTimeout(e.wait);
      }
      entries.current.delete(file);
      display(file, null);
      // a Board the server never had is only taken off the page
      if (e && e.base === null && !e.flying) return done?.(was);
      const going = { name: was.board.name };
      removing.current.add(going);
      sent(chain(file, () => store.remove(fileOf(file))))
        .then(
          () => done?.(was),
          (err) => {
            fail(err);
            now.current.lost?.(err);
            reload(); // refused: the Board is still there
          },
        )
        .finally(() => {
          removing.current.delete(going);
          settled((n) => n + 1);
        });
    },
    [chain, display, fileOf, reload, sent],
  );

  /** A Board brought back (Undo of its removal), in its own file again. */
  const restore = useCallback(
    (b: BoardFile<C>) => {
      if (now.current.list.some((x) => x.file === b.file)) return;
      make(b.file, b.board);
      lists([...now.current.list].sort((x, y) => x.file.localeCompare(y.file, undefined, { numeric: true })));
    },
    [make, lists],
  );

  /** The Board the key shows: the one used last; in a folder with none, a new one not yet in a file. */
  const open = useCallback((): BoardFile<C> => {
    const there = lastUsed(now.current.list, now.current.last) ?? now.current.draft;
    if (there) return there;
    const made = empty();
    setDraft(made);
    return made;
  }, [empty]);

  /** The empty Board "New board" shows during a drag (the same one until the drag ends): not in a file until a drop. */
  const makeSpare = useCallback((): BoardFile<C> => {
    const made = now.current.spare ?? empty();
    now.current.spare = made;
    setSpare(made);
    return made;
  }, [empty]);
  /** The drag ended: its spare Board, if nothing was dropped on it, goes. */
  const dropSpare = useCallback(() => setSpare(null), []);

  return useMemo(
    () => ({
      list,
      bad,
      unsaved,
      where,
      loaded,
      draft,
      spare,
      last,
      setLast,
      find,
      change,
      create,
      adopt,
      rename,
      remove,
      restore,
      fileOf,
      open,
      makeSpare,
      dropSpare,
      waiting,
      resume,
      nameOf,
    }),
    [
      list,
      bad,
      unsaved,
      where,
      loaded,
      draft,
      spare,
      last,
      setLast,
      find,
      change,
      create,
      adopt,
      rename,
      remove,
      restore,
      fileOf,
      open,
      makeSpare,
      dropSpare,
      waiting,
      resume,
      nameOf,
    ],
  );
}
