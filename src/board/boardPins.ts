// What the pinned cards keep beside their Boards (`<file>/<card id>.json`), as the page holds it, moved from Julix's
// client/board/usePins.ts (paperboat-ui#378): read once per card and run (a card pinned again is read again), kept when
// a card is pinned, carried by a split, put back by an Undo. The page keeps what it has read, so an Undo can give a copy
// back after the card, and its file, went.
// A copy the server didn't give is asked for again: after a failed request by itself (`usePinned`), and, where the
// server said it has none, once it tells of a change (`again`): it may be written since. A copy the server didn't take
// is kept and sent again, as a change to a Board is.
import { useEffect, useMemo, useReducer, useRef } from "react";
import type { KeptCard } from "./boardFile.js";
import { type BoardStore, refusedBy, retryAfter } from "./boardStore.ts";

type Pinned = Pick<KeptCard, "id" | "pinned">;

export type BoardPins<P> = {
  /** A pinned card's copy: undefined while it is read (or for a card that isn't pinned), null when there is none. */
  of: (file: string, c: Pinned) => P | null | undefined;
  /** The same, asked for if it isn't here. Rejects when the request failed; the next call asks again. */
  load: (file: string, c: Pinned) => Promise<P | null>;
  /** Keeps `pin` as card `id`'s copy of `run`: on the page at once, and beside the Board's file. True once it is
   *  there; false: the server refused it, or the card has another copy, or none, by then. */
  keep: (file: string, id: string, run: string, pin: P) => Promise<boolean>;
  /** Takes it as kept, without sending it: the server made it. */
  took: (file: string, id: string, run: string, pin: P) => void;
  /** Card `id`'s copy of `run` is being made (a card dropped pinned): it isn't read until then, nor said to be gone. */
  making: (file: string, id: string, run: string, made: Promise<unknown>) => void;
  /** Card `id`'s copy taken away beside the Board's file. The page still has it, for an Undo. */
  forget: (file: string, id: string) => void;
  /** Board `file` is gone: nothing more of it is sent. */
  drop: (file: string) => void;
  /** The copies the server hasn't taken: each with its Board's file, and why the last try didn't keep it. */
  pending: () => { file: string; why?: string }[];
  /** The server told of a change: what it had none of is asked for again. */
  again: () => void;
  /** The page's folder or hub is open again: what waits is sent now, and `again`. */
  resume: () => void;
  /** The folder is left: nothing more of it is sent. */
  stop: () => void;
  /** Told of every change of the above. */
  watch: (told: () => void) => () => void;
};

/** A copy the server hasn't taken yet. */
type Write<P> = {
  file: string;
  id: string;
  run: string;
  pin: P;
  tries: number;
  wait?: ReturnType<typeof setTimeout>;
  why?: string;
  done: (kept: boolean) => void;
};

export function boardPins<P>(
  store: Pick<BoardStore<KeptCard, P>, "pin" | "keepPin" | "forgetPin" | "away">,
  fail: (e: unknown) => void,
  /** The file a Board is in now: `file`, or where renaming it took it. */
  fileOf: (file: string) => string = (file) => file,
  /** Told when a copy starts or stops waiting to be kept; `refused`: why the server didn't take it. */
  wrote: (refused?: unknown) => void = () => {},
): BoardPins<P> {
  /** What was read or kept, by file, card and run; null: the server has none. */
  const held = new Map<string, P | null>();
  const reading = new Map<string, Promise<P | null>>();
  /** How many changes the server had told of when each of `held` was asked for. */
  const heardAt = new Map<string, number>();
  let heard = 0;
  const writes = new Set<Write<P>>();
  const told = new Set<() => void>();
  const key = (file: string, id: string, run: string) => `${file}\n${id}\n${run}`;
  const tell = () => {
    for (const f of told) f();
  };
  const hold = (k: string, pin: P | null, at = heard) => {
    held.set(k, pin);
    heardAt.set(k, at);
    reading.delete(k);
    tell();
  };
  const read = (k: string, file: string, id: string): Promise<P | null> => {
    const at = heard;
    const asked: Promise<P | null> = store.pin(file, id).then(
      (pin) => {
        // what was kept while it was read is newer
        if (reading.get(k) === asked) hold(k, pin, at);
        return held.get(k) ?? null;
      },
      (e) => {
        if (reading.get(k) !== asked) return held.get(k) ?? null;
        if (refusedBy(store, e)) {
          hold(k, null, at);
          return null;
        }
        reading.delete(k);
        throw e;
      },
    );
    reading.set(k, asked);
    return asked;
  };

  /** The copies waiting for Board `file`, or for its card `id`. */
  const waiting = (file: string, id?: string) => {
    const now = fileOf(file);
    return [...writes].filter((w) => fileOf(w.file) === now && (id === undefined || w.id === id));
  };
  const settle = (w: Write<P>, kept: boolean, refused?: unknown) => {
    clearTimeout(w.wait);
    if (!writes.delete(w)) return;
    w.done(kept);
    wrote(refused);
  };
  const cancel = (file: string, id?: string) => {
    for (const w of waiting(file, id)) settle(w, false);
  };
  const send = (w: Write<P>) => {
    clearTimeout(w.wait);
    const later = () => {
      w.wait = setTimeout(() => send(w), retryAfter(w.tries++));
    };
    // on another folder or hub than the page's, it waits for its own
    if (store.away?.()) return later();
    store.keepPin(fileOf(w.file), w.id, w.pin).then(
      () => settle(w, true),
      (e) => {
        if (!writes.has(w)) return;
        const no = refusedBy(store, e);
        if (no || !w.tries) fail(e);
        if (no) return settle(w, false, e);
        w.why = (e as Error).message;
        later();
      },
    );
  };

  const again = () => {
    heard++;
    if (reading.size || [...held.values()].includes(null)) tell();
  };

  return {
    of: (file, c) => (c.pinned ? held.get(key(file, c.id, c.pinned)) : undefined),
    async load(file, c) {
      if (!c.pinned) return null;
      const k = key(file, c.id, c.pinned);
      const has = held.get(k);
      if (has !== undefined && (has !== null || heardAt.get(k) === heard)) return has;
      // on its way to a Board renamed since: the page has it, the server not yet
      const own = waiting(file, c.id).find((w) => w.run === c.pinned);
      if (own) {
        hold(k, own.pin);
        return own.pin;
      }
      return reading.get(k) ?? read(k, file, c.id);
    },
    keep(file, id, run, pin) {
      cancel(file, id);
      hold(key(file, id, run), pin);
      return new Promise((done) => {
        const w: Write<P> = { file, id, run, pin, tries: 0, done };
        writes.add(w);
        wrote();
        send(w);
      });
    },
    took(file, id, run, pin) {
      cancel(file, id);
      hold(key(file, id, run), pin);
    },
    making(file, id, run, made) {
      const k = key(file, id, run);
      if (held.has(k) || reading.has(k)) return;
      const r = made.then(
        () => held.get(k) ?? null,
        () => null,
      );
      reading.set(k, r);
      void r.then(() => {
        // it wasn't made: what the server has, if anything. A failed request is made again by whoever shows the card
        if (reading.get(k) === r) void read(k, file, id).catch(tell);
      });
    },
    forget(file, id) {
      cancel(file, id);
      store.forgetPin(file, id).catch(fail);
    },
    drop: (file) => cancel(file),
    pending: () => [...writes].map((w) => ({ file: fileOf(w.file), why: w.why })),
    again,
    resume() {
      for (const w of writes) send(w);
      again();
    },
    stop() {
      for (const w of [...writes]) settle(w, false);
    },
    watch(f) {
      told.add(f);
      return () => void told.delete(f);
    },
  };
}

/** The copies of a Board's pinned cards, each read once, and again after a failed request; the part that calls it is
 *  drawn again as they come. */
export function usePinned<P>(pins: BoardPins<P>, file: string, cards: readonly KeptCard[]) {
  const [seen, changed] = useReducer((n: number) => n + 1, 0);
  useEffect(() => pins.watch(changed), [pins]);
  /** The requests that failed in a row. */
  const failed = useRef(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `seen` counts the changes, after which some are asked again
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const ask = () => {
      Promise.all(cards.map((c) => pins.load(file, c))).then(
        () => {
          failed.current = 0;
        },
        () => {
          if (left) return;
          clearTimeout(wait);
          wait = setTimeout(ask, retryAfter(failed.current++));
        },
      );
    };
    ask();
    return () => {
      left = true;
      clearTimeout(wait);
    };
  }, [pins, file, cards, seen]);
  // another function after each change, for a part that is drawn again only for new props
  // biome-ignore lint/correctness/useExhaustiveDependencies: `seen` counts the changes
  return useMemo(() => (c: KeptCard) => pins.of(file, c), [pins, file, seen]);
}
