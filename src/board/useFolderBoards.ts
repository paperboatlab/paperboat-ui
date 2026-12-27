// A folder's Boards in an app's window (paperboat-ui#378, moved from Julix's App.tsx and BoardView.tsx): which Board is
// on view, the switch to it and back (BoardSwitch), what a drag out of the app's panel does (useBoardDrag.ts) with the
// note it leaves, and what is done to a card: pinned, split, removed, each with its Undo. useBoards.ts keeps the Boards,
// boardPins.ts what their pinned cards keep, and FolderBoard.tsx draws the one on view. The app says what its cards are
// (`cards`), what a pinned one keeps (`keep`) and how its server is reached (`store`).
//
// A card without a pin follows what its app says it follows (Julix: its script's newest figure; Articula: its model's
// newest run); one with `pinned` keeps that run. A drop may make either: a card dropped pinned gets its copy (`keep`)
// as soon as its Board's file has it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { kitToast } from "../feedback/catalogue.ts";
import type { ToastNews } from "../feedback/toastModel.ts";
import type { BoardFile, KeptBoard, KeptCard } from "./boardFile.js";
import { type BoardPins, boardPins } from "./boardPins.ts";
import { type BoardStore, RETRY_MAX_MS } from "./boardStore.ts";
import {
  type BoardCards,
  droppedCard,
  lastUsed,
  type OwnFields,
  putBack,
  takeOff,
  withDropped,
  withPin,
  withSplit,
  withUnsplit,
} from "./folderBoardModel.ts";
import { type DropCell, useBoardDrag } from "./useBoardDrag.ts";
import { useBoards, type Waiting } from "./useBoards.ts";

/** The id of the note a drop leaves: shown again with the next drop's news, it is that one note, replaced. */
const DROP_NOTE = 372_000_001;

/** How long `save` waits: a change that didn't go through is sent again after `RETRY_MAX_MS` at most. */
const SAVE_MS = RETRY_MAX_MS + 2000;

/** What a pinned card keeps: its copy, and the run it is of, as the card's `pinned` names it. `made`: the server has put
 *  the copy beside the Board already. */
export type KeptRun<P> = { run: string; pin: P; made?: boolean };

export type FolderBoardsOptions<C extends KeptCard, D, P> = {
  /** The app's name, for the notes and the browser's own memory ("Julix"). */
  app: string;
  /** The folder or hub open; null: none. */
  root: string | null;
  store: BoardStore<C, P>;
  cards: BoardCards<C, D>;
  /** What card `c` on Board `file` keeps of the run it shows, or (a card dropped pinned) of the run it names; null:
   *  there is nothing to keep. A refusal is said as it is. */
  keep: (c: C, file: string) => Promise<KeptRun<P> | null>;
  show: (t: ToastNews & { id?: number }) => void;
  fail: (e: unknown) => void;
  /** The work shows again: takes the focus itself and answers true, or it goes back to where it was. */
  refocus?: () => boolean;
};

export type FolderBoards<C extends KeptCard, D, P> = ReturnType<typeof useFolderBoards<C, D, P>>;

export function useFolderBoards<C extends KeptCard, D, P>(options: FolderBoardsOptions<C, D, P>) {
  const { app, root, store, cards, show, fail } = options;
  const latest = useRef(options);
  latest.current = options;
  const renamed = useRef((file: string) => file);
  // the change given up last, and why: `save` rejects with one that was given up while it ran
  const gaveUp = useRef<{ why: unknown } | undefined>(undefined);
  const giveUp = useCallback((why: unknown) => {
    gaveUp.current = { why };
  }, []);
  // drawn again as a copy starts or stops waiting to be kept
  const [, stirred] = useState(0);
  // the copies being made now, by their Board's file
  const making = useRef(new Set<{ file: string }>());
  /** Counts a copy of Board `file`'s as not kept until `made` settles. */
  const awaits = useCallback((file: string, made: Promise<unknown>) => {
    const one = { file };
    making.current.add(one);
    stirred((n) => n + 1);
    const done = () => {
      making.current.delete(one);
      stirred((n) => n + 1);
    };
    void made.then(done, done);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each folder's copies are its own
  const pins: BoardPins<P> = useMemo(
    () =>
      boardPins<P>(
        latest.current.store,
        (e) => latest.current.fail(e),
        (file) => renamed.current(file),
        (refused) => {
          if (refused) giveUp(refused);
          stirred((n) => n + 1);
        },
      ),
    [root],
  );
  useEffect(() => () => pins.stop(), [pins]);
  const kept = useBoards<C>({ app, root, store, show, fail, changed: pins.again, lost: giveUp });
  renamed.current = kept.fileOf;
  const [on, setOn] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const shown = (viewing !== null && kept.find(viewing)) || lastUsed(kept.list, kept.last) || kept.draft || undefined;
  const now = useRef({ options, kept, on, viewing, shown });
  now.current = { options, kept, on, viewing, shown };
  // what an Undo on the Board takes back, newest last: the cards removed, each with the file its Board was in then
  const [steps, setSteps] = useState<readonly { file: string; undo: () => void }[]>([]);
  const undo = shown && [...steps].reverse().find((s) => kept.fileOf(s.file) === shown.file)?.undo;

  // biome-ignore lint/correctness/useExhaustiveDependencies: another folder's Boards, from the start
  useEffect(() => {
    setOn(false);
    setViewing(null);
    setSteps([]);
  }, [root]);

  // a card just dropped, or shown from its note: it settles in its place
  const [landed, setLanded] = useState<string | null>(null);
  const land = useCallback((id: string) => {
    setLanded(null);
    requestAnimationFrame(() => setLanded(id));
  }, []);

  /** Board `file` on view (its tab, a new one, the next after a removal); it is the one used last then. */
  const view = useCallback((file: string) => {
    setViewing(file);
    now.current.kept.setLast(file);
  }, []);
  /** The Board shows, in place of the work: `file`'s, else the one on view last. */
  const open = useCallback(
    (file?: string) => {
      const { kept, shown, options } = now.current;
      if (options.root === null) return;
      const b = file ?? (shown ?? kept.open()).file;
      if (kept.list.some((x) => x.file === b)) view(b);
      else setViewing(b);
      setOn(true);
    },
    [view],
  );
  /** Back to the work. */
  const close = useCallback(() => setOn(false), []);
  const toggle = useCallback(() => (now.current.on ? close() : open()), [open, close]);

  /** The copy a card dropped pinned keeps, made once its Board's file has the card. */
  const copied = async (file: string, id: string) => {
    const { kept, options } = now.current;
    const at = kept.fileOf(file);
    const card = () => now.current.kept.find(at)?.board.cards.find((c) => c.id === id);
    const c = card();
    if (!c?.pinned) return;
    try {
      const asked = options.keep(c, at);
      awaits(at, asked);
      const copy = await asked;
      // taken off again meanwhile (Undo): nothing of it stays
      if (!copy) return;
      if (card()) (copy.made ? pins.took : pins.keep)(at, id, c.pinned, copy.pin);
      else if (copy.made) pins.forget(at, id);
    } catch (e) {
      giveUp(e);
      options.fail(e);
    }
  };

  const dropped = (item: D, file: string, cell?: DropCell) => {
    const { kept, options } = now.current;
    const { cards, show } = options;
    const to = kept.find(file);
    if (!to) return;
    const note = (
      id: "kit.msg.board-card-added" | "kit.msg.board-card-there" | "kit.msg.board-cards-there",
      more: Partial<ToastNews>,
    ) =>
      show({
        // its words alone: a drop's note has no Learn more
        title: kitToast(id, { card: cards.drag.name(item), board: to.board.name }).title,
        ...more,
        id: DROP_NOTE,
        state: "done",
      });
    // the Board's file now: renamed since the drop, it is in another
    const goShow = (id: string) => {
      open(now.current.kept.fileOf(file));
      land(id);
    };
    view(file);
    setOn(false);
    // what is on the Board already isn't added again: the note shows where it is
    const there = to.board.cards.find((c) => cards.drag.there?.(c, item));
    if (there) {
      const said = cards.drag.several?.(item) ? "kit.msg.board-cards-there" : "kit.msg.board-card-there";
      return note(said, { actions: [{ label: "Show", run: () => goShow(there.id) }] });
    }
    const fresh = !kept.list.some((b) => b.file === file);
    // the card is made on the Board as it is when the change is made (again, when another page changed it meanwhile)
    let card = droppedCard(to.board, item, cards);
    let copyIsThere = () => {};
    const copy = new Promise<void>((r) => (copyIsThere = r));
    kept.change(
      file,
      (b) => {
        card = droppedCard(b, item, cards);
        if (card.pinned) pins.making(file, card.id, card.pinned, copy);
        return withDropped(b, card, cell);
      },
      () => void copied(file, card.id).then(copyIsThere),
    );
    setLanded(card.id);
    note("kit.msg.board-card-added", {
      detail: card.pinned ? "pinned" : "live",
      actions: [
        { label: "Show", run: () => goShow(card.id) },
        {
          label: "Undo",
          primary: true,
          // only this card comes off; the Board this drop made goes too while nothing else is on it
          run: () => {
            const { kept } = now.current;
            const at = kept.fileOf(file);
            if (fresh && kept.find(at)?.board.cards.every((c) => c.id === card.id)) return kept.remove(at);
            kept.change(at, (b) => takeOff(b, card.id));
            if (card.pinned) pins.forget(at, card.id);
          },
        },
      ],
    });
  };

  const viewedBefore = useRef<string | null>(null);
  const { drag, start, drop, peek, cancel } = useBoardDrag<D>(cards.drag, {
    onStart: () => {
      const { viewing, shown, kept } = now.current;
      viewedBefore.current = viewing;
      setViewing((shown ?? kept.open()).file);
    },
    onSwitch: () => setOn(true),
    onPeek: (file) => setViewing(file ?? now.current.kept.makeSpare().file),
    onDrop: dropped,
    onEnd: (dropped) => {
      if (!dropped) {
        setOn(false);
        setViewing(viewedBefore.current);
      }
      now.current.kept.dropSpare();
    },
  });

  /** A card taken off the Board (its ×, Delete, its ⋯ › Remove): a note to Undo, and `undo` does the same. `name`: as the
   *  Board shows it. */
  const removeCard = useCallback(
    (c: C, name: string) => {
      const { kept, shown, options } = now.current;
      if (!shown) return;
      const { file, board } = shown;
      const copy = pins.of(file, c);
      let index = -1;
      kept.change(file, (b) => {
        index = b.cards.findIndex((x) => x.id === c.id);
        return takeOff(b, c.id);
      });
      if (copy) pins.forget(file, c.id);
      const undo = () => {
        setSteps((s) => s.filter((x) => x !== step));
        if (done) return;
        done = true;
        const { kept } = now.current;
        const at = kept.fileOf(file);
        kept.change(at, (b) => putBack(b, c, index));
        if (copy && c.pinned) pins.keep(at, c.id, c.pinned, copy);
      };
      let done = false;
      const step = { file, undo };
      setSteps((s) => [...s, step]);
      options.show({
        ...kitToast("kit.msg.board-card-removed", { card: name, board: board.name }),
        actions: [{ label: "Undo", primary: true, run: undo }],
      });
    },
    [pins],
  );

  /** The card pinned to the run it shows (its copy kept beside the Board), or unpinned. */
  const pin = useCallback(
    async (c: C) => {
      const { kept, shown, options } = now.current;
      if (!shown) return;
      const { file } = shown;
      if (c.pinned) {
        kept.change(file, (b) => withPin(b, c.id, undefined));
        pins.forget(file, c.id);
        return;
      }
      const asked = options.keep(c, file);
      awaits(file, asked);
      try {
        const copy = await asked;
        if (!copy) return;
        (copy.made ? pins.took : pins.keep)(file, c.id, copy.run, copy.pin);
        now.current.kept.change(file, (b) => withPin(b, c.id, copy.run));
      } catch (e) {
        giveUp(e);
        options.fail(e);
      }
    },
    [pins, awaits, giveUp],
  );

  /** A card split into one for each of `parts`, in its place, the pin carried: `note` says so, with an Undo. */
  const split = useCallback(
    async (c: C, parts: readonly OwnFields<C>[], note: ToastNews) => {
      const { shown, options } = now.current;
      if (!shown) return;
      const { file } = shown;
      let copy: P | null = null;
      try {
        copy = c.pinned ? await pins.load(file, c) : null;
      } catch (e) {
        // without its copy the parts couldn't keep the run: the card stays whole
        return options.fail(e);
      }
      type Split = { before: KeptBoard<C>; after: KeptBoard<C>; made: C[] };
      let was: Split | undefined;
      now.current.kept.change(file, (b) => {
        const { board, cards } = withSplit(b, c.id, parts);
        if (cards.length) was = { before: b, after: board, made: cards };
        return board;
      });
      if (!was) return;
      let undone = false;
      if (copy && c.pinned) {
        const { pinned } = c;
        const parts = was.made.map((m) => pins.keep(file, m.id, pinned, copy as P));
        // the whole card's copy goes once its parts have theirs
        void Promise.all(parts).then((all) => {
          if (!undone && all.every(Boolean)) pins.forget(now.current.kept.fileOf(file), c.id);
        });
      }
      const undo = () => {
        undone = true;
        const { kept } = now.current;
        const { before, after, made } = was as Split;
        const at = kept.fileOf(file);
        kept.change(at, (b) => withUnsplit(b, before, after, c, made));
        if (!copy || !c.pinned) return;
        pins.keep(at, c.id, c.pinned, copy);
        for (const m of made) pins.forget(at, m.id);
      };
      options.show({ ...note, actions: [{ label: "Undo", primary: true, run: undo }] });
    },
    [pins],
  );

  /** The Board on view and its file gone, with a note to Undo; the next one shows. */
  const removeBoard = useCallback(() => {
    const { kept, shown, options } = now.current;
    if (!shown) return;
    const copies = shown.board.cards.flatMap((c) => {
      const pin = pins.of(shown.file, c);
      return pin && c.pinned ? [{ id: c.id, run: c.pinned, pin }] : [];
    });
    kept.remove(shown.file, (gone: BoardFile<C>) => {
      pins.drop(gone.file);
      options.show({
        ...kitToast("kit.msg.board-removed", { board: gone.board.name }),
        actions: [
          {
            label: "Undo",
            primary: true,
            run: () => {
              now.current.kept.restore(gone);
              for (const k of copies) pins.keep(gone.file, k.id, k.run, k.pin);
              view(gone.file);
            },
          },
        ],
      });
    });
    const next = kept.list.find((b) => b.file !== shown.file);
    if (next) view(next.file);
  }, [pins, view]);

  // the focus moves to the Board, and back to where it was in the work (an editor, a panel) when the work shows again
  const focusWas = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const seen = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null;
      // not a run notch's keys: it is in both views, and focus put back in it would hold it open
      if (t?.closest?.(".board-layer-work") && !t.closest(".notch")) focusWas.current = t;
    };
    document.addEventListener("focusin", seen);
    return () => document.removeEventListener("focusin", seen);
  }, []);
  useEffect(() => {
    if (on) {
      document.querySelector<HTMLElement>(".board-layer-board .board-view")?.focus({ preventScroll: true });
      return;
    }
    if (now.current.options.refocus?.()) return;
    const at = document.activeElement;
    const lost = !at || at === document.body || !!at.closest(".board-layer-board, .win > .bar");
    if (lost && focusWas.current?.isConnected) focusWas.current.focus({ preventScroll: true });
  }, [on]);

  const dragging = useMemo(() => drag && { ...drag, drop, peek, cancel }, [drag, drop, peek, cancel]);
  const { resume: resumeBoards } = kept;
  /** The page's folder or hub is open again: what waited is sent, and the Boards are read. */
  const resume = useCallback(() => {
    pins.resume();
    resumeBoards();
  }, [pins, resumeBoards]);
  /** What isn't kept yet: the Boards' own changes, and their pinned cards' copies. */
  const waiting = useCallback((): Waiting[] => {
    const { kept } = now.current;
    // a dropped card's copy is made once the server has its Board: until then the Board itself waits
    const made: Waiting[] = [...making.current].map(({ file }) => ({ name: kept.nameOf(kept.fileOf(file)) }));
    const copies = pins.pending().map(({ file, why }) => ({ name: kept.nameOf(file), why }));
    return [...kept.waiting(), ...made, ...copies];
  }, [pins]);
  /** Whether a change isn't kept yet. */
  const unsent = useCallback(() => waiting().length > 0, [waiting]);
  const names = JSON.stringify([
    ...new Set([...waiting().map((w) => w.name), ...[...kept.unsaved.keys()].map(kept.nameOf)]),
  ]);
  /** The Boards with a change that isn't in a file yet, as the question names them as the window closes. */
  const unsavedNames = useMemo(() => JSON.parse(names) as string[], [names]);
  /** Sends what waits, and resolves once it is kept. Rejects with the reason. */
  const save = useCallback(async () => {
    const before = gaveUp.current;
    resume();
    for (const until = Date.now() + SAVE_MS; unsent() && Date.now() < until; )
      await new Promise((done) => setTimeout(done, 100));
    const left = waiting();
    const given = gaveUp.current === before ? undefined : (gaveUp.current?.why as Error | undefined);
    const why =
      now.current.kept.unsaved.values().next().value ??
      left.find((w) => w.why)?.why ??
      given?.message ??
      (left.length ? "the server hasn't taken every change" : undefined);
    if (why) throw new Error(why);
  }, [resume, unsent, waiting]);
  return useMemo(
    () => ({
      ...kept,
      resume,
      unsent,
      unsavedNames,
      save,
      app,
      /** What the cards are, as the app gave it. */
      cards,
      /** What the pinned cards keep. */
      pins,
      /** The Board shows, in place of the work. */
      on,
      /** The Board on view: the one looked at last, also while the work shows; undefined: there is none yet. */
      shown,
      open,
      close,
      toggle,
      view,
      /** The `dragstart` of a row or a card of the app's panel. */
      startDrag: start,
      /** A drag to the Board in hand, or null. */
      dragging,
      landed,
      removeCard,
      pin,
      split,
      removeBoard,
      /** Takes back the last card removed from the Board on view; undefined: none was (the Edit menu's Undo). */
      undo,
    }),
    [
      kept,
      resume,
      unsent,
      unsavedNames,
      save,
      app,
      cards,
      pins,
      on,
      shown,
      open,
      close,
      toggle,
      view,
      start,
      dragging,
      landed,
      removeCard,
      pin,
      split,
      removeBoard,
      undo,
    ],
  );
}
