// The reader's page frame (the approved mockup malachite-reader-4ed7, sections 1 and 5): a card in the bay. At its top
// the crumbs in mono (the guide's name, the chapters as links, the page in ink) and the "read only" tag; then the note
// the app renders (Malachite's renderer, its own styles), and under it previous and next as two cards (the page's
// neighbours in reading order; an Other page has none); at its foot the note's path and "page 9 of 17", or "not in the
// contents". Nothing on it edits. In the docs window (`plain`) it says neither "read only" nor the page's place.
// Where the path is longer than its line (a phone), its first parts go, with "…" in their place.
import { type ReactNode, type Ref, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { Icon } from "../icons/Icon.tsx";
import { pageWords, type ReaderEntry } from "./readerModel.ts";

/** Previous and next: the pages before and after this one in reading order, each a card with its title. */
export function PrevNext({ prev, next, onGo }: { prev?: ReaderEntry; next?: ReaderEntry; onGo: (id: string) => void }) {
  if (!prev && !next) return null;
  return (
    <nav className="pb-reader-pn" aria-label="Previous and next">
      {prev && (
        <button type="button" className="pv" onClick={() => onGo(prev.id)}>
          <small>
            <Icon name="arrow-right" />
            Previous
          </small>
          <b>{prev.title}</b>
        </button>
      )}
      {next && (
        <button type="button" className="nx" onClick={() => onGo(next.id)}>
          <small>
            Next
            <Icon name="arrow-right" />
          </small>
          <b>{next.title}</b>
        </button>
      )}
    </nav>
  );
}

/** The path, fitted to its line: the chapters leave one by one from the first, "…" in their place (reader.css's
 *  [data-cut]), so the page's name stays whole while it fits; only then is it cut itself, at its end. */
function useFittedTrail() {
  const ref = useRef<HTMLSpanElement>(null);
  const fit = useCallback(() => {
    const trail = ref.current;
    if (!trail) return;
    const chapters = trail.querySelectorAll<HTMLElement>(":scope > span"); // all but the page, which is a <b>
    delete trail.dataset.cut;
    for (const c of chapters) c.hidden = false;
    for (let i = 0; i < chapters.length && trail.scrollWidth > trail.clientWidth; i++) {
      trail.dataset.cut = "";
      chapters[i]!.hidden = true;
    }
  }, []);
  useLayoutEffect(fit); // another page, another path; the tag that comes or goes
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && fit()); // again in the fonts it draws with
    const sized = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(fit);
    if (ref.current) sized?.observe(ref.current);
    return () => {
      live = false;
      sized?.disconnect();
    };
  }, [fit]);
  return ref;
}

export function ReaderPage({
  crumbs,
  path,
  at,
  count,
  prev,
  next,
  onGo,
  bodyRef,
  foot = true,
  plain = false,
  version,
  children,
}: {
  /** The guide's name, the chapters, the page (placeOf's `crumbs`): all but the last are links. */
  crumbs: readonly ReaderEntry[];
  /** The note's path in the hub, in the foot. */
  path?: string;
  /** The page's place in reading order (from 0; -1 for an Other page) and the count. */
  at: number;
  count: number;
  prev?: ReaderEntry;
  next?: ReaderEntry;
  onGo: (id: string) => void;
  /** The scrolling body (On this page follows it). */
  bodyRef?: Ref<HTMLDivElement>;
  /** false: no foot (a page shown alone). */
  foot?: boolean;
  /** In the docs window: no "read only" tag, and the foot says the path and the version alone. */
  plain?: boolean;
  /** The version read, before the place in the foot ("0.4.0 · page 13 of 24"): the docs site's. */
  version?: string;
  /** The note, as the app renders it. */
  children?: ReactNode;
}) {
  const page = crumbs[crumbs.length - 1];
  const trail = useFittedTrail();
  return (
    <section className="panel pb-reader-page" aria-label={page?.title ?? "Page"} data-focus>
      <div className="pb-reader-crumbs">
        <span className="pb-reader-trail" ref={trail}>
          {crumbs.map((c, i) =>
            i === crumbs.length - 1 ? (
              <b key={c.id} aria-current="page">
                {c.title}
              </b>
            ) : (
              <span key={c.id}>
                <button type="button" onClick={() => onGo(c.id)}>
                  {c.title}
                </button>
                {" / "}
              </span>
            ),
          )}
        </span>
        {!plain && (
          <span className="tag">
            <Icon name="lock" />
            read only
          </span>
        )}
      </div>
      <div className="pb-reader-body" ref={bodyRef} tabIndex={-1}>
        <article className="pb-reader-doc">{children}</article>
        <PrevNext prev={prev} next={next} onGo={onGo} />
      </div>
      {foot && (
        <div className="pb-reader-foot">
          <span>{path}</span>
          <span>{plain ? version : `${version ? `${version} · ` : ""}${pageWords(at, count)}`}</span>
        </div>
      )}
    </section>
  );
}
