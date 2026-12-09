// On this page (the approved mockup malachite-reader-4ed7, section 1): the page's headings at the reader's right, the
// one being read in ink, the rest muted; a click scrolls the page to it. `useActiveHeading` follows the page's body as
// it scrolls (activeHeading, readerModel.ts).
import { useEffect, useState, type RefObject } from "react";
import { activeHeading } from "./readerModel.ts";

/** A heading of the page: the id of its element in the page body, and its words. */
export interface ReaderHeading {
  id: string;
  text: string;
  /** 2 for a section (the default), 3 for a section in it, set in a step. */
  level?: number;
}

/** The heading being read in the scrolling `body`: its index in `headings`, -1 without any. */
export function useActiveHeading(body: RefObject<HTMLElement | null>, headings: readonly ReaderHeading[]): number {
  const [at, setAt] = useState(headings.length ? 0 : -1);
  useEffect(() => {
    const el = body.current;
    if (!el || !headings.length) {
      setAt(-1);
      return;
    }
    const read = () => {
      const top = el.getBoundingClientRect().top - el.scrollTop;
      const tops = headings.map((h) => {
        const t = el.querySelector(`#${CSS.escape(h.id)}`);
        return t ? t.getBoundingClientRect().top - top : Number.POSITIVE_INFINITY;
      });
      const end = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
      setAt(activeHeading(tops, el.scrollTop, { end }));
    };
    read();
    el.addEventListener("scroll", read, { passive: true });
    return () => el.removeEventListener("scroll", read);
  }, [body, headings]);
  return at;
}

export function OnThisPage({
  headings,
  active,
  onPick,
}: {
  headings: readonly ReaderHeading[];
  /** The heading being read (useActiveHeading). */
  active: number;
  /** A heading chosen: the reader scrolls the page to it. */
  onPick: (id: string) => void;
}) {
  return (
    <nav className="pb-reader-outline" aria-label="On this page">
      {headings.map((h, i) => (
        <button
          type="button"
          key={h.id}
          className={(h.level ?? 2) > 2 ? "sub" : undefined}
          aria-current={i === active ? "location" : undefined}
          onClick={() => onPick(h.id)}
        >
          {h.text}
        </button>
      ))}
    </nav>
  );
}
