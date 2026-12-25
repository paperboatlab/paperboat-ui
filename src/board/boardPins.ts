// What the pinned cards keep beside their Boards (`<file>/<card id>.json`), as the page holds it, moved from Julix's
// client/board/usePins.ts (paperboat-ui#378): read once per card and run (a card pinned again is read again), kept when
// a card is pinned, carried by a split, put back by an Undo. The page keeps what it has read, so an Undo can give a copy
// back after the card, and its file, went.
import { useEffect, useMemo, useReducer } from "react";
import type { KeptCard } from "./boardFile.js";
import type { BoardStore } from "./boardStore.ts";

type Pinned = Pick<KeptCard, "id" | "pinned">;

export type BoardPins<P> = {
  /** A pinned card's copy: undefined while it is read (or for a card that isn't pinned), null when there is none. */
  of: (file: string, c: Pinned) => P | null | undefined;
  /** The same, read if it isn't yet. */
  load: (file: string, c: Pinned) => Promise<P | null>;
  /** Keeps `pin` as card `id`'s copy of `run`: on the page at once, and beside the Board's file. */
  keep: (file: string, id: string, run: string, pin: P) => void;
  /** Takes it as kept, without sending it: the server made it. */
  took: (file: string, id: string, run: string, pin: P) => void;
  /** Card `id`'s copy of `run` is being made (a card dropped pinned): it isn't read until then, nor said to be gone. */
  making: (file: string, id: string, run: string, made: Promise<unknown>) => void;
  /** Card `id`'s copy taken away beside the Board's file. The page still has it, for an Undo. */
  forget: (file: string, id: string) => void;
  /** Told of every change of the above. */
  watch: (told: () => void) => () => void;
};

export function boardPins<P>(
  store: Pick<BoardStore<KeptCard, P>, "pin" | "keepPin" | "forgetPin">,
  fail: (e: unknown) => void,
): BoardPins<P> {
  /** What was read or kept, by file, card and run; null: there is none on disk. */
  const held = new Map<string, P | null>();
  const reading = new Map<string, Promise<P | null>>();
  const told = new Set<() => void>();
  const key = (file: string, id: string, run: string) => `${file}\n${id}\n${run}`;
  const hold = (k: string, pin: P | null) => {
    held.set(k, pin);
    reading.delete(k);
    for (const f of told) f();
  };
  const read = (k: string, file: string, id: string) => {
    const r = store.pin(file, id).catch(() => null);
    reading.set(k, r);
    // what was kept while it was read is newer
    return r.then((pin) => {
      if (reading.get(k) === r) hold(k, pin);
      return held.get(k) ?? null;
    });
  };
  return {
    of: (file, c) => (c.pinned ? held.get(key(file, c.id, c.pinned)) : undefined),
    async load(file, c) {
      if (!c.pinned) return null;
      const k = key(file, c.id, c.pinned);
      if (held.has(k)) return held.get(k) ?? null;
      return reading.get(k) ?? read(k, file, c.id);
    },
    keep(file, id, run, pin) {
      hold(key(file, id, run), pin);
      store.keepPin(file, id, pin).catch(fail);
    },
    took: (file, id, run, pin) => hold(key(file, id, run), pin),
    making(file, id, run, made) {
      const k = key(file, id, run);
      if (held.has(k) || reading.has(k)) return;
      const r = made.then(
        () => held.get(k) ?? null,
        () => null,
      );
      reading.set(k, r);
      void r.then(() => {
        // it wasn't made: what the server has, if anything
        if (reading.get(k) === r) void read(k, file, id);
      });
    },
    forget: (file, id) => void store.forgetPin(file, id).catch(fail),
    watch(f) {
      told.add(f);
      return () => void told.delete(f);
    },
  };
}

/** The copies of a Board's pinned cards, each read once; the part that calls it is drawn again as they come. */
export function usePinned<P>(pins: BoardPins<P>, file: string, cards: readonly KeptCard[]) {
  const [seen, changed] = useReducer((n: number) => n + 1, 0);
  useEffect(() => pins.watch(changed), [pins]);
  useEffect(() => {
    for (const c of cards) void pins.load(file, c);
  }, [pins, file, cards]);
  // another function after each change, for a part that is drawn again only for new props
  // biome-ignore lint/correctness/useExhaustiveDependencies: `seen` counts the changes
  return useMemo(() => (c: KeptCard) => pins.of(file, c), [pins, file, seen]);
}
