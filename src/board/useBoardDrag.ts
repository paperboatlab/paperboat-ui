// Dragging to a Board (julix#224 stage 6, moved from Julix's client/board/useBoardDrag.ts, paperboat-ui#378): a row or a
// card dragged out of an app's panel. Nothing happens while the pointer is still in the panel; once it leaves, the Board
// shows with the drag still in hand. Passing over a Board's tab shows that Board ("New board" an empty one, kept only on
// a drop). A drop on the Board (on its lit cells, or on a tab) adds the card, and the app goes back to its work; Esc, or
// letting go over the strip at the top of the Board or anywhere else, adds nothing and goes back too.
//
// useFolderBoards does the work: this keeps the drag's state and its listeners, and hands back stable functions, so the
// Board view isn't drawn again for them.
import { type DragEvent as ReactDragEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CardSize, KeptCard } from "./boardFile.js";
import type { BoardCards } from "./folderBoardModel.ts";

/** The cell of a Board a card is let go on. */
export type DropCell = { col: number; row: number };
export type BoardDragging<D> = { item: D; size: CardSize };

type Handlers<D> = {
  /** The drag has begun (the Board it will show made ready, still hidden). */
  onStart: () => void;
  /** The pointer has left the panel: the Board shows. */
  onSwitch: () => void;
  /** A Board shown by its tab while dragging; null: "New board". */
  onPeek: (file: string | null) => void;
  /** Let go on Board `file`: at a cell, or (on its tab) in the automatic order. */
  onDrop: (item: D, file: string, at?: DropCell) => void;
  /** The drag is over: `dropped`, or cancelled (Esc, the strip, let go elsewhere). */
  onEnd: (dropped: boolean) => void;
};

export function useBoardDrag<D>(
  app: Pick<BoardCards<KeptCard, D>["drag"], "type" | "name" | "size">,
  handlers: Handlers<D>,
) {
  const [drag, setDrag] = useState<BoardDragging<D> | null>(null);
  const on = useRef({ app, ...handlers });
  on.current = { app, ...handlers };
  const now = useRef<{ item: D; panel: DOMRect | null; switched: boolean; dropped: boolean; over: boolean }>(null);

  /** The drag is over: once, whichever of its ends comes first. */
  const end = useCallback(() => {
    const d = now.current;
    if (!d || d.over) return;
    d.over = true;
    now.current = null;
    setDrag(null);
    on.current.onEnd(d.dropped);
  }, []);

  // a drop of ours anywhere but on the Board's own layer (an editor's text, a panel) is no drop there, however the drag
  // got there (also after Esc or the strip, as the pointer is still down): an editor would type the name into its text,
  // which is saved as it is typed. It holds until the drag itself ends.
  const guard = useRef<(() => void) | null>(null);
  const guarded = useCallback(() => {
    guard.current?.();
    const stray = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes(on.current.app.type)) return;
      if ((e.target as Element | null)?.closest?.(".board-layer-board") && now.current) return;
      e.preventDefault();
      e.stopPropagation();
      end();
    };
    const release = () => {
      document.removeEventListener("drop", stray, true);
      document.removeEventListener("dragend", release, true);
      document.removeEventListener("mousedown", release, true);
      guard.current = null;
    };
    document.addEventListener("drop", stray, true);
    document.addEventListener("dragend", release, true);
    document.addEventListener("mousedown", release, true);
    guard.current = release;
  }, [end]);
  useEffect(() => () => guard.current?.(), []);

  /** The `dragstart` of a row or a card of the panel. */
  const start = useCallback(
    (item: D, e: ReactDragEvent) => {
      guarded();
      const { type, name, size } = on.current.app;
      e.dataTransfer.setData(type, JSON.stringify(item));
      e.dataTransfer.setData("text/plain", name(item));
      e.dataTransfer.effectAllowed = "copy";
      const panel = (e.currentTarget as Element).closest(".panel")?.getBoundingClientRect() ?? null;
      now.current = { item, panel, switched: false, dropped: false, over: false };
      // after the drag has begun: changing the page during dragstart can stop it
      setTimeout(() => {
        if (now.current?.item !== item) return;
        setDrag({ item, size: size(item) });
        on.current.onStart();
      }, 0);
    },
    [guarded],
  );

  useEffect(() => {
    if (!drag) return;
    // where the pointer is: dragenter and drag as well as dragover, as a target that takes a drop itself (an editor's
    // text) can leave dragover unsent while the pointer moves, and then the Board would never show
    const over = (e: DragEvent) => {
      const d = now.current;
      if (!d || d.switched || !d.panel) return;
      if (e.type === "drag" && !e.clientX && !e.clientY) return; // a drag's last event says 0, 0
      const p = d.panel;
      if (e.clientX >= p.left && e.clientX <= p.right && e.clientY >= p.top && e.clientY <= p.bottom) return;
      d.switched = true;
      on.current.onSwitch();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      end();
    };
    // the drag's end: dragend at its row (or card); a drop (after the page's own drop, which bubbles first); the next
    // press, should the row have gone from the page during the drag (a run's new rows) and its dragend with it
    document.addEventListener("dragenter", over, true);
    document.addEventListener("dragover", over, true);
    document.addEventListener("drag", over, true);
    window.addEventListener("keydown", key, true);
    document.addEventListener("dragend", end, true);
    document.addEventListener("drop", end);
    document.addEventListener("mousedown", end, true);
    return () => {
      document.removeEventListener("dragenter", over, true);
      document.removeEventListener("dragover", over, true);
      document.removeEventListener("drag", over, true);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("dragend", end, true);
      document.removeEventListener("drop", end);
      document.removeEventListener("mousedown", end, true);
    };
  }, [drag, end]);

  /** Let go on Board `file` (its cells give `at`; its tab doesn't). */
  const drop = useCallback(
    (file: string, at?: DropCell) => {
      const d = now.current;
      if (!d || d.over) return;
      d.dropped = true;
      on.current.onDrop(d.item, file, at);
      end();
    },
    [end],
  );
  /** A Board's tab passed over (null: "New board"). */
  const peek = useCallback((file: string | null) => {
    if (now.current?.switched) on.current.onPeek(file);
  }, []);

  return useMemo(() => ({ drag, start, drop, peek, cancel: end }), [drag, start, drop, peek, end]);
}
