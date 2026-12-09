// The reader's contents (the approved mockup malachite-reader-4ed7, sections 1 and 5): the kit's file tree, its rows
// naming notes by their titles in the UI face. The start note first ("Introduction", a Markdown note), then the chapters
// (semibold) with their sections and pages, each chapter folding by its caret; the page shown is tinted (the file
// tree's selection, never a bar beside it). Under a rule, Other pages: the notes in no toctree, in muted ink, left out
// when the app gives none (the hub hides them). Choosing a row goes to its page and opens the chapters it is in.
import { useEffect, useState } from "react";
import { Icon } from "../icons/Icon.tsx";
import { openFor, type ReaderContents as Contents, type ReaderEntry } from "./readerModel.ts";

export function ReaderContents({
  contents,
  current,
  onGo,
  intro = "Introduction",
}: {
  contents: Contents;
  /** The page shown (its id). */
  current: string;
  /** Go to a page. */
  onGo: (id: string) => void;
  /** The start note's row ("About this chapter" for an embed limited to one chapter). */
  intro?: string;
}) {
  const { root, other = [] } = contents;
  const [open, setOpen] = useState(() => openFor(root, current));
  // arriving at a page (from previous and next, a link, search) opens the chapters it is in; those the user opened stay
  useEffect(() => {
    setOpen((o) => {
      const need = [...openFor(root, current)].filter((id) => !o.has(id));
      return need.length ? new Set([...o, ...need]) : o;
    });
  }, [root, current]);
  const flip = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  const row = (e: ReaderEntry, depth: number, cls = "") => {
    const on = e.id === current;
    const kids = e.kids?.length ? e.kids : null;
    const isOpen = !!kids && open.has(e.id);
    return (
      <div key={e.id} role="none">
        <div className={`file-row${on ? " on" : ""}${kids ? " ch" : ""}${cls}`} style={{ paddingLeft: 6 + depth * 14 }}>
          {kids ? (
            <button
              type="button"
              className="caret"
              aria-expanded={isOpen}
              aria-label={`${isOpen ? "Fold" : "Unfold"} ${e.title}`}
              onClick={() => flip(e.id)}
            >
              <Icon name={isOpen ? "chevron-down" : "chevron-right"} />
            </button>
          ) : (
            <span className="caret" />
          )}
          <button
            type="button"
            className="nm"
            aria-current={on ? "page" : undefined}
            onClick={() => {
              if (kids && !isOpen) flip(e.id);
              onGo(e.id);
            }}
          >
            {e.title}
          </button>
          {e.number && <span className="pb-reader-num">{e.number}</span>}
        </div>
        {isOpen && kids.map((k) => row(k, depth + 1))}
      </div>
    );
  };
  return (
    <nav className="files-tree pb-reader-toc" aria-label="Contents">
      <div className={`file-row${root.id === current ? " on" : ""}`} style={{ paddingLeft: 6 }}>
        <span className="caret">
          <Icon name="markdown" />
        </span>
        <button
          type="button"
          className="nm"
          aria-current={root.id === current ? "page" : undefined}
          onClick={() => onGo(root.id)}
        >
          {intro}
        </button>
      </div>
      {(root.kids ?? []).map((k) => row(k, 0))}
      {other.length > 0 && (
        <section className="pb-reader-other" aria-label="Other pages">
          <div className="group-label">Other pages</div>
          {other.map((e) => row(e, 0, " off"))}
        </section>
      )}
    </nav>
  );
}
