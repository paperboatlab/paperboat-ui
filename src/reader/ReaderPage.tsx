// The reader's page frame (the approved mockup malachite-reader-4ed7, sections 1 and 5): a card in the bay. At its top
// the crumbs in mono (the guide's name, the chapters as links, the page in ink) and the "read only" tag; then the note
// the app renders (Malachite's renderer, its own styles), and under it previous and next as two cards (the page's
// neighbours in reading order; an Other page has none); at its foot the note's path and "page 9 of 17", or "not in the
// contents". Nothing on it edits. In the docs window (`plain`) it says neither "read only" nor the page's place.
import type { ReactNode, Ref } from "react";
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
  return (
    <section className="panel pb-reader-page" aria-label={page?.title ?? "Page"} data-focus>
      <div className="pb-reader-crumbs">
        <span className="pb-reader-trail">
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
