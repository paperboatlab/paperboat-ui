// The reader's contents (the approved mockup malachite-reader-4ed7, sections 1 and 5): the kit's file tree, its rows
// naming notes by their titles in the UI face. The start note first ("Introduction", a Markdown note), then the chapters
// (semibold) with their sections and pages, each chapter folding by its caret; the page shown is tinted (the file
// tree's selection, never a bar beside it). Under a rule, Other pages: the notes in no toctree, in muted ink, left out
// when the app gives none (the hub hides them). An entry with a `group` starts a group: its caption over its row, no link,
// no stop of the arrow keys, named for a screen reader (paperboat-ui#417). Choosing a row goes to its page and opens the
// chapters it is in.
import { useEffect, useId, useState, type ReactNode } from "react";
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
  const prefix = useId();
  /** Entries as rows, the ones from an entry with a `group` to the next such entry as a labelled group. */
  const rows = (list: readonly ReaderEntry[], depth: number, cls = ""): ReactNode[] => {
    const out: ReactNode[] = [];
    let at = 0;
    while (at < list.length) {
      const first = list[at];
      let end = at + 1;
      if (first.group) while (end < list.length && !list[end].group) end++;
      else {
        out.push(row(first, depth, cls));
        at = end;
        continue;
      }
      const id = `${prefix}-${depth}-${at}`;
      out.push(
        <div key={`group-${first.id}`} role="group" aria-labelledby={id} className="pb-reader-group">
          <div id={id} className="group-label pb-reader-caption" style={{ paddingLeft: 6 + depth * 14 }}>
            {first.group}
          </div>
          {list.slice(at, end).map((e) => row(e, depth, cls))}
        </div>,
      );
      at = end;
    }
    return out;
  };
  const row = (e: ReaderEntry, depth: number, cls = ""): ReactNode => {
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
        {isOpen && rows(kids, depth + 1)}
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
      {rows(root.kids ?? [], 0)}
      {other.length > 0 && (
        <section className="pb-reader-other" aria-label="Other pages">
          <div className="group-label">Other pages</div>
          {rows(other, 0, " off")}
        </section>
      )}
    </nav>
  );
}
