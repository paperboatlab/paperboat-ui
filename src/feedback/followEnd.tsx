// A box of lines that grows at its end (the Console, Julix's REPL, the Launcher's Console): it follows while it is at
// its end; scrolled up it stays where the reader is and says that there is more below (paperboat-ui#1030).
import { type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Key } from "../controls/Key.tsx";

const atItsEnd = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight < 8;

/**
 * For the box that scrolls, `ref` and `onScroll`; after it, `more` (the key to what is below, only while there is some),
 * both inside an element of class `pb-follow`, which fills its place as the box would.
 *
 * `changes` names what adds lines, as an effect's list of dependencies does. It follows from the first of them: a box
 * opens at its end, and stays there when the window gets lower or higher. `toEnd` goes there from wherever the reader
 * is: for what they typed themselves.
 */
export function useFollowEnd<T extends HTMLElement = HTMLDivElement>(
  changes: readonly unknown[],
): { ref: RefObject<T | null>; onScroll: () => void; toEnd: () => void; more: ReactNode } {
  const box = useRef<T>(null);
  const follows = useRef(true);
  const [below, setBelow] = useState(false);

  const toEnd = useCallback(() => {
    follows.current = true;
    setBelow(false);
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, []);
  const onScroll = useCallback(() => {
    if (!box.current) return;
    follows.current = atItsEnd(box.current);
    if (follows.current) setBelow(false);
  }, []);

  /** To the end, if it follows, or if there is nothing below any more (a log emptied, a window made higher, neither of
   *  which scrolls). A box that is not drawn has no end to be at. */
  const keep = useCallback(() => {
    const b = box.current;
    const kept = follows.current || (!!b?.clientHeight && atItsEnd(b));
    if (kept) toEnd();
    return kept;
  }, [toEnd]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the caller names what adds lines
  useLayoutEffect(() => {
    if (!keep()) setBelow(true);
  }, changes);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(keep);
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [keep]);

  const more = below ? (
    <Key size="sm" className="pb-more-below" onClick={toEnd}>
      More below ↓
    </Key>
  ) : null;
  return { ref: box, onScroll, toEnd, more };
}
